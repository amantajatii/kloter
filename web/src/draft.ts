import { samples, testXlm } from "./chain";
import {
  categories,
  parse,
  sum,
  when,
  type Config,
  type Field,
} from "./domain";

export type Cost = { category: number; vendor: string; cap: string };
export type Draft = {
  name: string;
  token: string;
  price: string;
  fee: string;
  min: string;
  max: string;
  join: string;
  depart: string;
  settle: string;
  period: string;
  unit: string;
  costs: Cost[];
};

const DAY_MS = 86_400_000;

/** A date-time value for an input, in the visitor's own time zone. */
export function daysAhead(days: number): string {
  const date = new Date(Date.now() + days * DAY_MS);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
}

/** One seat is enough, so a single visitor can walk through every step. */
export const exampleDraft = (): Draft => ({
  name: "My practice group",
  token: testXlm,
  price: "100",
  fee: "10",
  min: "1",
  max: "5",
  join: daysAhead(7),
  depart: daysAhead(0),
  settle: daysAhead(30),
  period: "2",
  unit: "60",
  costs: [
    { category: 0, vendor: samples.airline ?? "", cap: "50" },
    { category: 1, vendor: samples.hotel ?? "", cap: "40" },
  ],
});

const seconds = (local: string) =>
  BigInt(Math.floor(Date.parse(local) / 1000) || 0);
const whole = (text: string) => (/^\d{1,6}$/.test(text) ? BigInt(text) : 0n);

/** Amounts that cannot be read become -1, which validation rejects. */
export function toConfig(draft: Draft, operator: string, d: number): Config {
  const amount = (text: string) => parse(text.trim(), d) ?? -1n;
  return {
    name: draft.name,
    operator,
    token: draft.token.trim(),
    price: amount(draft.price),
    operator_fee: amount(draft.fee),
    min_seats: Number(draft.min),
    max_seats: Number(draft.max),
    join_deadline: seconds(draft.join),
    departs_at: seconds(draft.depart),
    settle_deadline: seconds(draft.settle),
    objection_period: whole(draft.period) * BigInt(draft.unit),
    budget: draft.costs.map((cost) => ({
      category: cost.category,
      vendor: cost.vendor.trim(),
      cap_per_seat: amount(cost.cap),
    })),
  };
}

/** What is left of the price, or null while an amount is unreadable. */
export function unassigned(c: Config): bigint | null {
  const readable =
    c.price > 0n &&
    c.operator_fee >= 0n &&
    c.budget.every((b) => b.cap_per_seat >= 0n);
  return readable ? c.price - c.operator_fee - sum(c.budget) : null;
}

/** Shares an amount between costs; the first ones take the remainder. */
export function splitEvenly(total: bigint, parts: number): bigint[] {
  if (parts < 1 || total < BigInt(parts)) return [];
  const share = total / BigInt(parts);
  const extra = Number(total % BigInt(parts));
  return Array.from({ length: parts }, (_, i) => share + (i < extra ? 1n : 0n));
}

export function toggleCost(costs: Cost[], category: number): Cost[] {
  return costs.some((cost) => cost.category === category)
    ? costs.filter((cost) => cost.category !== category)
    : [...costs, { category, vendor: "", cap: "" }].sort(
        (a, b) => a.category - b.category,
      );
}

type Step = {
  title: string;
  label: string;
  hint: string;
  fields: Field[];
  answer: (draft: Draft, symbol: string) => string;
};

export const STEPS: Step[] = [
  {
    title: "Name the group",
    label: "Group",
    hint: "Pilgrims see this name when they join.",
    fields: ["name", "seats"],
    answer: (draft) => draft.name.trim(),
  },
  {
    title: "Set the dates",
    label: "Dates",
    hint: "If the trip is not confirmed in time, everyone gets their money back.",
    fields: ["join", "depart", "settle", "objection"],
    answer: (draft) => "Join by " + when(seconds(draft.join)).split(",")[0],
  },
  {
    title: "Choose the costs",
    label: "Costs",
    hint: "The vault can only pay for what you pick here.",
    fields: [],
    answer: (draft) =>
      draft.costs.map((cost) => categories[cost.category]).join(", "),
  },
  {
    title: "Set the limits",
    label: "Prices",
    hint: "No vendor can ever get more than its limit for each pilgrim.",
    fields: ["price", "fee", "budget", "total", "token"],
    answer: (draft, symbol) => `${draft.price} ${symbol} each`,
  },
  {
    title: "Check and create",
    label: "Review",
    hint: "Nothing can be changed once the group exists.",
    fields: [],
    answer: () => "",
  },
];

export function stepErrors(
  step: number,
  errors: Partial<Record<Field, string>>,
  draft: Draft,
): Partial<Record<Field, string>> {
  if (STEPS[step].label === "Costs")
    return draft.costs.length ? {} : { budget: "Choose at least one cost." };
  return Object.fromEntries(
    Object.entries(errors).filter(([field]) =>
      STEPS[step].fields.includes(field as Field),
    ),
  );
}

/** The first step that still needs fixing, or -1 when all are fine. */
export const firstProblem = (
  errors: Partial<Record<Field, string>>,
  draft: Draft,
) =>
  STEPS.findIndex(
    (_, step) => Object.keys(stepErrors(step, errors, draft)).length > 0,
  );
