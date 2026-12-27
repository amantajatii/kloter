import { StrKey } from "@stellar/stellar-sdk";
export const categories = [
  "Transport",
  "Accommodation",
  "Meals",
  "Guidance",
  "Health",
  "Protection",
  "Documents",
];
export const statuses = [
  "Collecting deposits",
  "Trip confirmed",
  "Departed",
  "Refunding",
];
export type Budget = { category: number; vendor: string; cap_per_seat: bigint };
export type Config = {
  name: string;
  operator: string;
  token: string;
  price: bigint;
  min_seats: number;
  max_seats: number;
  budget: Budget[];
  operator_fee: bigint;
  join_deadline: bigint;
  objection_period: bigint;
  settle_deadline: bigint;
};
export type Line = {
  category: number;
  vendor: string;
  cap_total: bigint;
  paid: bigint;
  pending: bigint;
};
export type Summary = {
  status: number;
  seats: number;
  fully_paid: number;
  pool: bigint;
  unseated: bigint;
  paid_out: bigint;
  attestations: number;
  payment_count: number;
  lines: Line[];
};
export type Payment = {
  id: number;
  category: number;
  vendor: string;
  amount: bigint;
  evidence_hash: Uint8Array;
  execute_after: bigint;
  objections: number;
  status: number;
};
export type Person = {
  deposited: bigint;
  seated: boolean;
  attested: boolean;
  refunded: boolean;
};
export const now = () => BigInt(Math.floor(Date.now() / 1000));
const units: [string, bigint][] = [
  ["day", 86400n],
  ["hour", 3600n],
  ["minute", 60n],
  ["second", 1n],
];
/** Largest unit plus the next one, for example "2 days 3 hours". */
export function duration(seconds: bigint) {
  let rest = seconds;
  const parts = units.flatMap(([name, size]) => {
    const n = rest / size;
    rest %= size;
    return n > 0n ? [`${n} ${name}${n === 1n ? "" : "s"}`] : [];
  });
  return parts.slice(0, 2).join(" ") || "0 seconds";
}
export const when = (seconds: bigint) =>
  new Date(Number(seconds) * 1000).toLocaleString("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
  });
export const remaining = (l: Line) => l.cap_total - l.paid - l.pending;
export const sum = (b: Budget[]) => b.reduce((a, l) => a + l.cap_per_seat, 0n);
export function parse(input: string, d: number) {
  const [whole, f = ""] = input.split(".");
  if (!/^\d+(\.\d+)?$/.test(input) || f.length > d || input.length > 100)
    return null;
  const n = BigInt(whole + f.padEnd(d, "0"));
  return n < 2n ** 127n ? n : null;
}
export function money(n: bigint, d: number) {
  const unit = 10n ** BigInt(d);
  const f = (n % unit).toString().padStart(d, "0").replace(/0+$/, "");
  return (n / unit).toLocaleString("en-US") + (f ? "." + f : "");
}
export function breakdown(s: Summary) {
  const paid = s.lines.reduce((a, l) => a + l.paid, 0n);
  const pending = s.lines.reduce((a, l) => a + l.pending, 0n);
  return {
    total: s.pool + s.paid_out,
    paid,
    pending,
    held: s.pool - pending,
    released: s.paid_out - paid,
  };
}
/** One plain sentence on where the group stands and what happens next. */
export function outlook(c: Config, s: Summary, t: bigint) {
  if (s.status === 2)
    return "Most pilgrims confirmed they departed. The operator has been paid.";
  if (s.status === 3)
    return "Spending has stopped. Pilgrims can take back what is left.";
  if (s.status === 0)
    return t < c.join_deadline
      ? `Pilgrims can join until ${when(c.join_deadline)}. If the operator has not confirmed the trip by then, everyone gets their money back.`
      : "The joining deadline passed without a confirmed trip. Everyone can take their money back.";
  return t < c.settle_deadline
    ? `If most pilgrims have not confirmed departure by ${when(c.settle_deadline)}, the money left is shared back.`
    : "The departure deadline has passed. Anyone can start refunds.";
}
export const majority = (seats: number) => Math.floor(seats / 2) + 1;
export function actions(
  c: Config,
  s: Summary,
  address: string,
  p: Person | undefined,
  t: bigint,
  pay?: Payment,
  voted = false,
) {
  const operator = address === c.operator,
    open = s.status === 0 && t < c.join_deadline,
    active = s.status === 1 && t < c.settle_deadline;
  const pending = pay?.status === 0 && s.status === 1;
  return {
    deposit: open && p && p.deposited < c.price && s.fully_paid < c.max_seats,
    withdraw: p && !p.seated && p.deposited > 0n,
    confirm: operator && open && s.fully_paid >= c.min_seats,
    attest: active && p?.seated && !p.attested,
    claim: s.status === 3 && p?.seated && !p.refunded,
    trigger:
      !!address && ((s.status === 0 && !open) || (s.status === 1 && !active)),
    propose:
      operator &&
      active &&
      t + c.objection_period < c.settle_deadline &&
      s.lines.some((l) => remaining(l) > 0n),
    cancel: operator && pending,
    object: pending && p?.seated && !voted && t < pay.execute_after,
    execute: !!address && pending && active && t >= pay.execute_after,
  };
}
export const validAddress = (v: string) =>
  StrKey.isValidEd25519PublicKey(v) || StrKey.isValidContract(v);
export type Field =
  | "name"
  | "token"
  | "price"
  | "fee"
  | "seats"
  | "budget"
  | "total"
  | "join"
  | "objection"
  | "settle";
/** Mirrors the contract's rules, keyed by the form field that breaks them. */
export function validate(c: Config, t: bigint) {
  const errors: Partial<Record<Field, string>> = {};
  const seatsValid =
    Number.isInteger(c.min_seats) &&
    Number.isInteger(c.max_seats) &&
    c.min_seats >= 1 &&
    c.max_seats >= c.min_seats &&
    c.max_seats <= 500;
  if (!c.name.trim()) errors.name = "Give the group a name.";
  else if (new TextEncoder().encode(c.name).length > 64)
    errors.name = "Use a shorter name.";
  if (!StrKey.isValidContract(c.token))
    errors.token = "Enter a token contract address. It starts with C.";
  if (c.price <= 0n) errors.price = "Enter a price above zero.";
  else if (seatsValid && c.price * BigInt(c.max_seats) >= 2n ** 127n)
    errors.price = "This price is too large.";
  if (c.operator_fee < 0n) errors.fee = "Enter zero or more.";
  if (!seatsValid)
    errors.seats = "Use whole numbers from 1 to 500, with the minimum first.";
  if (
    c.budget.length < 1 ||
    c.budget.length > 7 ||
    new Set(c.budget.map((b) => b.category)).size !== c.budget.length
  )
    errors.budget = "Use each cost category once.";
  else if (c.budget.some((b) => b.cap_per_seat <= 0n))
    errors.budget = "Every cost needs an amount above zero.";
  else if (c.budget.some((b) => !validAddress(b.vendor)))
    errors.budget = "Every cost needs a valid vendor address.";
  else if (c.budget.some((b) => b.vendor === c.operator))
    errors.budget = "A vendor cannot be your own account.";
  if (sum(c.budget) + c.operator_fee !== c.price)
    errors.total = "The costs and your fee must add up to the price.";
  if (c.join_deadline <= t) errors.join = "Choose a time in the future.";
  if (c.objection_period <= 0n) errors.objection = "Enter at least 1.";
  if (c.join_deadline + c.objection_period >= c.settle_deadline)
    errors.settle =
      "Leave more time after joining closes than pilgrims have to object.";
  return errors;
}
