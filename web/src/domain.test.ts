import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextStep } from "./NextStep";
import { describe, it, expect } from "vitest";
import { contract, Networks, scValToNative } from "@stellar/stellar-sdk";
import {
  actions,
  claimAmount,
  now,
  breakdown,
  duration,
  majority,
  paymentMessage,
  canJoin,
  partial,
  tokenLabel,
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
import { explain, wrongNetwork } from "./errors";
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
  departs_at: 30n,
  objection_period: 30n,
  budget: [{ category: 0, vendor: factory, cap_per_seat: 500n }],
};
const s: Summary = {
  status: 1,
  seats: 3,
  fully_paid: 3,
  pool: 2500n,
  operator_paid: 0n,
  refunded: 0n,
  objections: 0,
  claims_left: 0,
  share: 0n,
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
const p = {
  objects: false,
  seated: true,
  attested: false,
  refunded: false,
  deposited: 1000n,
};
const pay: Payment = {
  id: 0,
  status: 0,
  category: 0,
  execute_after: 40n,
  amount: 200n,
  vendor: factory,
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
      operator: 0n,
      refunded: 0n,
    }));
  it("accounts for fees and refunds separately", () => {
    const result = breakdown({
      ...s,
      status: 2,
      pool: 400n,
      operator_paid: 300n,
      refunded: 800n,
      lines: [{ ...s.lines[0], pending: 0n, paid: 1500n }],
    });
    expect(result).toEqual({
      total: 3000n,
      paid: 1500n,
      pending: 0n,
      held: 400n,
      operator: 300n,
      refunded: 800n,
    });
  });
  it("returns the final remainder in either settlement state", () => {
    for (const status of [2, 3]) {
      const settled = { ...s, status, claims_left: 3, share: 833n };
      const dust = { ...settled, pool: 1n, share: 0n };
      expect(actions(c, dust, "x", p, 90n).claim).toBe(true);
      expect(claimAmount(dust)).toBe(0n);
      expect(claimAmount({ ...dust, claims_left: 1 })).toBe(1n);
      expect(claimAmount(settled)).toBe(833n);
      expect(claimAmount({ ...settled, pool: 834n, claims_left: 1 })).toBe(
        834n,
      );
      expect(actions(c, { ...settled, pool: 0n }, "x", p, 90n).claim).toBe(
        false,
      );
      expect(actions(c, settled, "x", p, 90n).claim).toBe(true);
    }
  });
  it("limits settlement and allows early practice dates", () => {
    expect(
      validate({ ...c, departs_at: 12n, settle_deadline: 63072010n }, 10n),
    ).toEqual({});
    expect(
      validate({ ...c, settle_deadline: 63072011n }, 10n).settle,
    ).toBeTruthy();
    expect(validate({ ...c, departs_at: 60n }, 10n).depart).toBeTruthy();
    expect(
      validate({ ...c, objection_period: 29n }, 10n).objection,
    ).toBeTruthy();
  });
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
  it("changes payment guidance at both boundaries", () => {
    expect(paymentMessage(pay, 60n, 39n)).toContain("pay this in");
    expect(paymentMessage(pay, 60n, 40n)).toContain("paid now");
    expect(paymentMessage(pay, 60n, 60n)).toContain("no longer");
  });
  it("counts seats separately from partial deposits", () => {
    const open = { ...s, status: 0, unseated: 3500n };
    expect(partial(c, open)).toBe(500n);
    expect(canJoin(c, open, 10n)).toBe(false);
    expect(canJoin(c, { ...open, fully_paid: 1 }, 20n)).toBe(false);
  });
  it("bounds and isolates untrusted symbols", () => {
    expect(tokenLabel("XLM")).not.toContain("XLM");
    expect(tokenLabel("xLm")).not.toContain("xLm");
    expect(tokenLabel("A".repeat(100) + "\u202e")).toBe(
      "\u2068AAAAAAAAAAAA\u2069",
    );
  });
  it("needs more than half the seats for a decision", () => {
    expect([1, 2, 3, 4, 5].map(majority)).toEqual([1, 2, 2, 3, 3]);
  });
  it("restricts operator and pilgrim actions", () => {
    expect(actions(c, s, c.operator, p, 30n, pay)).toMatchObject({
      propose: false,
      cancel: true,
      object: true,
      execute: false,
      withdraw: false,
      attest: true,
    });
    expect(actions(c, s, "other", p, 40n, pay)).toMatchObject({
      propose: false,
      cancel: false,
      object: true,
      execute: true,
    });
    expect(actions(c, s, "other", { ...p, objects: true }, 30n)).toMatchObject({
      object: false,
      withdrawObjection: true,
    });
    expect(actions(c, s, "other", p, 29n)).toMatchObject({
      attest: false,
      object: true,
    });
    expect(actions(c, s, c.operator, p, 29n).propose).toBe(true);
    expect(actions(c, s, "other", p, 60n, pay)).toMatchObject({
      trigger: true,
      execute: false,
      attest: false,
    });
  });
  it("allows withdrawal of partial deposits after locking and prevents repeat claims", () => {
    const refund = { ...s, status: 3, claims_left: 3, share: 833n };
    expect(
      actions(c, refund, "other", { ...p, seated: false, deposited: 1n }, 90n)
        .withdraw,
    ).toBe(true);
    expect(actions(c, refund, "other", p, 90n).claim).toBe(true);
    expect(
      actions(c, refund, "other", { ...p, refunded: true }, 90n).claim,
    ).toBe(false);
  });
  it("names the network the wallet is on", () => {
    expect(explain(wrongNetwork(Networks.PUBLIC))).toContain("Main Net");
    expect(explain(wrongNetwork("custom"))).toContain("another network");
  });
  it("maps all known contract errors and wallet refusal", () => {
    for (const code of [
      ...Array.from({ length: 42 }, (_, i) => i + 1),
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
  expect(duration(3601n)).toBe("1 hour");
  expect(duration(0n)).toBe("0 seconds");
  expect(duration(61n)).toBe("1 minute 1 second");
  expect(duration(2n * 86400n + 3n * 3600n + 59n)).toBe("2 days 3 hours");
});
describe("new group draft", () => {
  it("starts with an example that is ready to create", () => {
    const draft = exampleDraft();
    const config = toConfig(draft, contract.NULL_ACCOUNT, 7);
    expect(unassigned(config)).toBe(0n);
    const seeded = draft.costs.every((cost) => cost.vendor);
    expect(firstProblem(validate(config, now()), draft)).toBe(seeded ? -1 : 3);
    const empty = {
      ...draft,
      costs: draft.costs.map((cost) => ({ ...cost, vendor: "" })),
    };
    expect(
      firstProblem(validate(toConfig(empty, c.operator, 7), now()), empty),
    ).toBe(3);
  });
  it("sends the visitor to the step that holds the problem", () => {
    const draft = exampleDraft();
    const at = (change: object) => {
      const next = { ...draft, ...change };
      return firstProblem(
        validate(toConfig(next, contract.NULL_ACCOUNT, 7), now()),
        next,
      );
    };
    expect(at({ name: "" })).toBe(0);
    expect(at({ max: "2.5" })).toBe(0);
    expect(
      toConfig({ ...draft, token: factory + " " }, c.operator, 7).token,
    ).toBe(factory);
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
    expect(splitEvenly(-1n, 2)).toEqual([]);
    expect(splitEvenly(1n, 2)).toEqual([]);
  });
});

describe("pilgrim guidance", () => {
  const render = (status: number, time: bigint, deposited: bigint) => {
    const person = { ...p, seated: false, deposited };
    const v = {
      id: factory,
      c,
      s: { ...s, status, seats: 0, fully_paid: 1 },
      wallet: "pilgrim",
      person,
      payments: [],

      symbol: tokenLabel("XLM"),
      d: 0,
    };
    return renderToStaticMarkup(
      createElement(NextStep, {
        v,
        time,
        account: v.wallet,
        busy: false,
        revision: 0,
        run: async () => false,
        signIn: () => {},
      }),
    );
  };
  it("shows the token address beside an unverified deposit", () => {
    const html = render(0, 10n, 0n);
    expect(html).toContain("Unverified token");
    expect(html).toContain(factory);
    expect(html).not.toContain("Deposit 1,000 XLM");
  });
  it("offers withdrawal instead of waiting for confirmation after expiry", () => {
    for (const status of [0, 3]) {
      const html = render(status, 20n, c.price);
      expect(html).toContain("Take my deposit back");
      expect(html).not.toContain("Wait for the operator");
    }
  });
});
