import { describe, it, expect } from "vitest";
import { contract, scValToNative } from "@stellar/stellar-sdk";
import {
  actions,
  breakdown,
  duration,
  majority,
  outlook,
  money,
  parse,
  validate,
  type Config,
  type Summary,
  type Payment,
} from "./domain";
import {
  exampleDraft,
  firstProblem,
  splitEvenly,
  toConfig,
  toggleCost,
  unassigned,
} from "./draft";
import { explain } from "./errors";
import { encode, factory } from "./chain";
const c: Config = {
  name: "Group",
  token: factory,
  operator: contract.NULL_ACCOUNT,
  price: 1000n,
  operator_fee: 500n,
  min_seats: 2,
  max_seats: 3,
  join_deadline: 20n,
  settle_deadline: 60n,
  objection_period: 10n,
  budget: [{ category: 0, vendor: factory, cap_per_seat: 500n }],
};
const s: Summary = {
  status: 1,
  seats: 3,
  fully_paid: 3,
  pool: 2500n,
  paid_out: 500n,
  unseated: 400n,
  attestations: 0,
  payment_count: 1,
  lines: [
    {
      category: 0,
      vendor: factory,
      cap_total: 1500n,
      paid: 500n,
      pending: 200n,
    },
  ],
};
const p = { seated: true, attested: false, refunded: false, deposited: 1000n };
const pay: Payment = {
  id: 0,
  status: 0,
  category: 0,
  execute_after: 40n,
  amount: 200n,
  vendor: factory,
  objections: 0,
  evidence_hash: new Uint8Array(32),
};
describe("ledger", () => {
  it("keeps large fractional amounts exact", () => {
    expect(parse("9007199254740993.0000001", 7)).toBe(90071992547409930000001n);
    expect(money(90071992547409930000001n, 7)).toBe(
      "9,007,199,254,740,993.0000001",
    );
    expect(money(1500n, 0)).toBe("1,500");
  });
  it("rejects rounding, invalid formats and overflow", () => {
    for (const x of ["1.001", "-1", "1e3", "", (2n ** 127n).toString()])
      expect(parse(x, 2)).toBeNull();
  });
  it("excludes unseated deposits and reserves pending amounts", () =>
    expect(breakdown(s)).toEqual({
      total: 3000n,
      held: 2300n,
      paid: 500n,
      pending: 200n,
      released: 0n,
    }));
  it("separates vendor spending from releases", () =>
    expect(
      breakdown({
        ...s,
        pool: 0n,
        paid_out: 3000n,
        lines: [{ ...s.lines[0], pending: 0n, paid: 1500n }],
      }).released,
    ).toBe(1500n));
  it("round trips contract fields", () =>
    expect(scValToNative(encode(c))).toEqual(c));
  it("validates caps, seats, times and vendors", () => {
    expect(validate(c, 10n)).toEqual({});
    for (const change of [
      { operator_fee: 1n },
      { min_seats: 4 },
      { join_deadline: 10n },
      { objection_period: 40n },
      { budget: c.budget.concat(c.budget) },
      { operator: factory },
      { name: "é".repeat(33) },
    ])
      expect(validate({ ...c, ...change }, 10n)).not.toEqual({});
  });
  it("says what happens next in each state", () => {
    expect(outlook(c, { ...s, status: 0 }, 10n)).toContain("join until");
    expect(outlook(c, { ...s, status: 0 }, 20n)).toContain("take their money");
    expect(outlook(c, s, 30n)).toContain("shared back");
    expect(outlook(c, s, 60n)).toContain("Anyone can start refunds");
    expect(outlook(c, { ...s, status: 3 }, 60n)).toContain("stopped");
  });
  it("needs more than half the seats for a decision", () => {
    expect([1, 2, 3, 4, 5].map(majority)).toEqual([1, 2, 2, 3, 3]);
  });
  it("restricts operator and pilgrim actions", () => {
    expect(actions(c, s, c.operator, p, 30n, pay)).toMatchObject({
      propose: true,
      cancel: true,
      object: true,
      execute: false,
      withdraw: false,
      attest: true,
    });
    expect(actions(c, s, "other", p, 40n, pay)).toMatchObject({
      propose: false,
      cancel: false,
      object: false,
      execute: true,
    });
    expect(actions(c, s, "other", p, 30n, pay, true).object).toBe(false);
    expect(actions(c, s, "other", p, 60n, pay)).toMatchObject({
      trigger: true,
      execute: false,
      attest: false,
    });
  });
  it("allows withdrawal of partial deposits after locking and prevents repeat claims", () => {
    const refund = { ...s, status: 3 };
    expect(
      actions(c, refund, "other", { ...p, seated: false, deposited: 1n }, 90n)
        .withdraw,
    ).toBe(true);
    expect(actions(c, refund, "other", p, 90n).claim).toBe(true);
    expect(
      actions(c, refund, "other", { ...p, refunded: true }, 90n).claim,
    ).toBe(false);
  });
  it("maps all known contract errors and wallet refusal", () => {
    for (const code of [
      ...Array.from({ length: 39 }, (_, i) => i + 1),
      101,
      102,
      103,
    ])
      expect(explain(Error("Error(Contract, #" + code + ")"))).not.toContain(
        "contract refused",
      );
    expect(explain(Error("User rejected"))).toContain("rejected");
  });
});
it("shows durations in the two largest units", () => {
  expect(duration(0n)).toBe("0 seconds");
  expect(duration(61n)).toBe("1 minute 1 second");
  expect(duration(2n * 86400n + 3n * 3600n + 59n)).toBe("2 days 3 hours");
});
describe("new group draft", () => {
  it("starts with an example that is ready to create", () => {
    const draft = {
      ...exampleDraft(),
      costs: [{ category: 0, vendor: factory, cap: "90" }],
    };
    const config = toConfig(draft, contract.NULL_ACCOUNT, 7);
    expect(unassigned(config)).toBe(0n);
    expect(firstProblem(validate(config, 10n), draft)).toBe(-1);
  });
  it("sends the visitor to the step that holds the problem", () => {
    const draft = exampleDraft();
    const at = (change: object) => {
      const next = { ...draft, ...change };
      return firstProblem(
        validate(toConfig(next, contract.NULL_ACCOUNT, 7), 10n),
        next,
      );
    };
    expect(at({ name: "" })).toBe(0);
    expect(at({ join: "" })).toBe(1);
    expect(at({ costs: [] })).toBe(2);
    expect(at({ price: "oops" })).toBe(3);
  });
  it("adds and removes costs in category order", () => {
    const costs = toggleCost(exampleDraft().costs, 3);
    expect(costs.map((x) => x.category)).toEqual([0, 1, 3]);
    expect(toggleCost(costs, 1).map((x) => x.category)).toEqual([0, 3]);
  });
  it("splits an amount without losing the remainder", () => {
    expect(splitEvenly(10n, 3)).toEqual([4n, 3n, 3n]);
    expect(splitEvenly(10n, 0)).toEqual([]);
  });
});
