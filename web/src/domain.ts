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
  departs_at: bigint;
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
  operator_paid: bigint;
  refunded: bigint;
  objections: number;
  share: bigint;
  claims_left: number;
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
  status: number;
};
export type Person = {
  deposited: bigint;
  seated: boolean;
  objects: boolean;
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
  let rest = seconds >= 3600n ? seconds - (seconds % 60n) : seconds;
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
    total: s.pool + paid + s.operator_paid + s.refunded,
    paid,
    pending,
    held: s.pool - pending,
    operator: s.operator_paid,
    refunded: s.refunded,
  };
}
export function tokenLabel(raw: string) {
  const label = raw.replace(/[^a-zA-Z0-9._-]/g, "").slice(0, 12);
  return (
    "\u2068" +
    (label && label.toUpperCase() !== "XLM" ? label : "Custom token") +
    "\u2069"
  );
}
export const canJoin = (c: Config, s: Summary, t: bigint) =>
  s.status === 0 && t < c.join_deadline && s.fully_paid < c.max_seats;
export const partial = (c: Config, s: Summary) =>
  s.unseated - c.price * BigInt(s.fully_paid);
export function paymentMessage(p: Payment, settle: bigint, t: bigint) {
  if (t >= settle)
    return "The deadline passed. This payment can no longer be made.";
  return t < p.execute_after
    ? "Anyone can pay this in " +
        duration(p.execute_after - t) +
        " unless a majority objects to further spending."
    : "This can be paid now unless a majority objects to further spending.";
}
export const majority = (seats: number) => Math.floor(seats / 2) + 1;
export function claimAmount(s: Summary) {
  if (
    (s.status !== 2 && s.status !== 3) ||
    s.claims_left === 0 ||
    s.pool === 0n
  )
    return null;
  return s.claims_left === 1 ? s.pool : s.share;
}
export function actions(
  c: Config,
  s: Summary,
  address: string,
  p: Person | undefined,
  t: bigint,
  pay?: Payment,
) {
  const operator = address === c.operator,
    open = s.status === 0 && t < c.join_deadline,
    active = s.status === 1 && t < c.settle_deadline;
  const pending = pay?.status === 0 && s.status === 1;
  return {
    deposit: canJoin(c, s, t) && p && p.deposited < c.price,
    withdraw: p && !p.seated && p.deposited > 0n,
    confirm: operator && open && s.fully_paid >= c.min_seats,
    attest: active && t >= c.departs_at && p?.seated && !p.attested,
    claim: !!p?.seated && !p.refunded && claimAmount(s) !== null,
    trigger:
      !!address && ((s.status === 0 && !open) || (s.status === 1 && !active)),
    propose:
      operator &&
      active &&
      t + c.objection_period < c.settle_deadline &&
      s.lines.some((l) => remaining(l) > 0n),
    cancel: operator && pending,
    object: s.status === 1 && p?.seated && !p.objects,
    withdrawObjection: s.status === 1 && p?.seated && p.objects,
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
  | "depart"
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
  if (c.departs_at <= 0n || c.departs_at >= c.settle_deadline)
    errors.depart = "Choose a departure before the confirmation deadline.";
  if (c.objection_period < 30n)
    errors.objection = "Allow at least 30 seconds for objections.";
  if (c.join_deadline + c.objection_period >= c.settle_deadline)
    errors.settle =
      "Leave more time after joining closes than pilgrims have to object.";
  if (c.settle_deadline > t + 730n * 86400n)
    errors.settle = "Choose a deadline within two years.";
  return errors;
}
