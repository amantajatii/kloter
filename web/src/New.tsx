import {
  useId,
  useState,
  type InputHTMLAttributes,
  type ReactNode,
} from "react";
import { StrKey } from "@stellar/stellar-sdk";
import { encode, factory, samples, testXlm, token } from "./chain";
import {
  categories,
  money,
  now,
  parse,
  sum,
  validate,
  type Config,
} from "./domain";
import { useRead, type Session } from "./shared";

const DAY_MS = 86_400_000;
const UNITS = [
  ["Minutes", 60],
  ["Hours", 3600],
  ["Days", 86400],
] as const;

type Cost = { key: number; category: number; vendor: string; cap: string };

const seconds = (local: string) =>
  BigInt(Math.floor(Date.parse(local) / 1000) || 0);

function localTime(daysAhead: number) {
  const date = new Date(Date.now() + daysAhead * DAY_MS);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
}

/** A one-seat group, so a single visitor can walk through every step alone. */
const example = () => ({
  name: "My practice group",
  token: testXlm,
  price: "100",
  fee: "10",
  min: "1",
  max: "5",
  join: localTime(7),
  period: "2",
  unit: "60",
  settle: localTime(30),
});

const exampleCosts = (): Cost[] => [
  { key: 0, category: 0, vendor: samples.airline ?? "", cap: "50" },
  { key: 1, category: 1, vendor: samples.hotel ?? "", cap: "40" },
];

function Field({
  label,
  help,
  error,
  children,
}: {
  label: string;
  help?: string;
  error?: string;
  children: (props: {
    id: string;
    "aria-invalid": boolean;
    "aria-describedby": string;
  }) => ReactNode;
}) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children({
        id,
        "aria-invalid": !!error,
        "aria-describedby": id + "-help",
      })}
      <p id={id + "-help"} className={error ? "help bad" : "help"}>
        {error ?? help}
      </p>
    </div>
  );
}

export function New({ account, busy, run, signIn }: Session) {
  const [f, set] = useState(example);
  const [costs, change] = useState(exampleCosts);
  const [checked, check] = useState(false);
  const asset = useRead(
    () =>
      StrKey.isValidContract(f.token) ? token(f.token) : Promise.resolve(null),
    f.token,
  );
  const d = asset.value?.d ?? 7;
  const symbol = asset.value?.symbol ?? "";
  const numeric = (s: string) => parse(s.trim(), d) ?? -1n;
  const config: Config = {
    name: f.name,
    operator: account,
    token: f.token.trim(),
    price: numeric(f.price),
    operator_fee: numeric(f.fee),
    min_seats: Number(f.min),
    max_seats: Number(f.max),
    join_deadline: seconds(f.join),
    settle_deadline: seconds(f.settle),
    objection_period:
      BigInt(/^\d{1,6}$/.test(f.period) ? f.period : 0) * BigInt(f.unit),
    budget: costs.map((r) => ({
      category: r.category,
      vendor: r.vendor.trim(),
      cap_per_seat: numeric(r.cap),
    })),
  };
  const found = validate(config, now());
  const errors = checked ? found : {};
  const left = config.price - config.operator_fee - sum(config.budget);
  const amountsValid =
    config.price > 0n &&
    config.operator_fee >= 0n &&
    config.budget.every((b) => b.cap_per_seat >= 0n);
  const input =
    (key: keyof typeof f, extra: InputHTMLAttributes<HTMLInputElement> = {}) =>
    (props: object) => (
      <input
        {...extra}
        {...props}
        value={f[key]}
        onChange={(e) => set({ ...f, [key]: e.target.value })}
      />
    );
  const update = (key: number, patch: Partial<Cost>) =>
    change(costs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const unused = categories.findIndex(
    (_, i) => !costs.some((r) => r.category === i),
  );

  const parts = [
    ...config.budget.map((b, i) => ({
      key: String(costs[i].key),
      label: categories[b.category],
      value: b.cap_per_seat,
    })),
    { key: "fee", label: "Your fee", value: config.operator_fee },
  ].filter((part) => part.value > 0n);
  const date = (local: string) =>
    local
      ? new Date(local).toLocaleDateString("en-GB", { dateStyle: "medium" })
      : "Not set";

  return (
    <>
      <a className="back" href="#/app">
        All groups
      </a>
      <h1>Start a group</h1>
      <p className="outlook">
        Everything is filled in with a working example. Change what you like, or
        create it as it is.
      </p>
      <form
        className="builder"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          check(true);
          if (!account) return signIn();
          if (asset.value && !Object.keys(found).length)
            run(
              "Your group is ready.",
              factory,
              "create_departure",
              encode(config),
            );
        }}
      >
        <div className="panels">
          <fieldset className="panel" disabled={busy}>
            <legend>Who is going</legend>
            <Field label="Group name" error={errors.name}>
              {input("name")}
            </Field>
            <div className="pair">
              <Field label="At least" error={errors.seats}>
                {input("min", { type: "number", min: 1, max: 500 })}
              </Field>
              <Field label="At most" help="Pilgrims in this group">
                {input("max", { type: "number", min: 1, max: 500 })}
              </Field>
            </div>
          </fieldset>

          <fieldset className="panel" disabled={busy}>
            <legend>When</legend>
            <div className="pair">
              <Field label="Join until" error={errors.join}>
                {input("join", { type: "datetime-local" })}
              </Field>
              <Field
                label="Departure confirmed by"
                help="After this, unspent money goes back"
                error={errors.settle}
              >
                {input("settle", { type: "datetime-local" })}
              </Field>
            </div>
            <Field
              label="Time to object to each payment"
              help="Two minutes is for trying it out. Use days for a real trip."
              error={errors.objection}
            >
              {(props) => (
                <div className="joined">
                  <input
                    {...props}
                    type="number"
                    min={1}
                    value={f.period}
                    onChange={(e) => set({ ...f, period: e.target.value })}
                  />
                  <select
                    aria-label="Unit of time"
                    value={f.unit}
                    onChange={(e) => set({ ...f, unit: e.target.value })}
                  >
                    {UNITS.map(([name, size]) => (
                      <option key={name} value={size}>
                        {name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </Field>
            <details open={!!errors.token || undefined}>
              <summary>Use a different token</summary>
              <Field
                label="Token contract address"
                help="The example uses test XLM, which every practice account has."
                error={errors.token ?? (asset.error || undefined)}
              >
                {input("token", { spellCheck: false, autoComplete: "off" })}
              </Field>
            </details>
          </fieldset>

          <fieldset className="panel" disabled={busy}>
            <legend>What one pilgrim pays for</legend>
            <div className="pair">
              <Field
                label={symbol ? `Price in ${symbol}` : "Price"}
                error={errors.price}
              >
                {input("price", { inputMode: "decimal" })}
              </Field>
              <Field
                label="Your fee"
                help="Paid last, after departure"
                error={errors.fee}
              >
                {input("fee", { inputMode: "decimal" })}
              </Field>
            </div>
            <div className="costlist" role="group" aria-label="Spending limits">
              <div className="costhead" aria-hidden="true">
                <span>Cost</span>
                <span>Limit</span>
                <span>Paid to this Stellar address</span>
              </div>
              {costs.map((r) => (
                <div className="cost" key={r.key}>
                  <select
                    aria-label="Cost"
                    value={r.category}
                    onChange={(e) =>
                      update(r.key, { category: Number(e.target.value) })
                    }
                  >
                    {categories.map((name, i) => (
                      <option key={name} value={i}>
                        {name}
                      </option>
                    ))}
                  </select>
                  <input
                    aria-label={`Limit for ${categories[r.category]}`}
                    inputMode="decimal"
                    value={r.cap}
                    onChange={(e) => update(r.key, { cap: e.target.value })}
                  />
                  <input
                    aria-label={`Vendor address for ${categories[r.category]}`}
                    className="address"
                    spellCheck={false}
                    autoComplete="off"
                    placeholder="G…"
                    value={r.vendor}
                    onChange={(e) => update(r.key, { vendor: e.target.value })}
                  />
                  <button
                    type="button"
                    className="remove"
                    disabled={costs.length === 1}
                    aria-label={`Remove ${categories[r.category]}`}
                    onClick={() => change(costs.filter((x) => x !== r))}
                  >
                    <svg viewBox="0 0 16 16" aria-hidden="true">
                      <path
                        d="m4 4 8 8m0-8-8 8"
                        stroke="currentColor"
                        strokeWidth="1.75"
                        strokeLinecap="round"
                      />
                    </svg>
                  </button>
                </div>
              ))}
            </div>
            {errors.budget && (
              <p className="help bad" role="alert">
                {errors.budget}
              </p>
            )}
            {unused >= 0 && (
              <button
                type="button"
                className="add"
                onClick={() =>
                  change([
                    ...costs,
                    {
                      key: Math.max(...costs.map((r) => r.key)) + 1,
                      category: unused,
                      vendor: "",
                      cap:
                        amountsValid && left > 0n
                          ? money(left, d).replaceAll(",", "")
                          : "",
                    },
                  ])
                }
              >
                Add another cost
              </button>
            )}
          </fieldset>
        </div>

        <aside className="slip" aria-label="Summary">
          <h2>
            <bdi>{f.name.trim() || "Unnamed group"}</bdi>
          </h2>
          <p className="slip-price">
            {config.price > 0n ? money(config.price, d) : "0"}{" "}
            <bdi>{symbol}</bdi>
          </p>
          <p>for each pilgrim</p>
          <div className="slip-bar" aria-hidden="true">
            {parts.map((part, i) => (
              <span
                key={part.key}
                className={"p" + (i % 4)}
                style={{
                  flexGrow: Number(
                    (part.value * 1000n) /
                      (config.price > 0n ? config.price : 1n),
                  ),
                }}
              />
            ))}
          </div>
          <ul>
            {parts.map((part, i) => (
              <li key={part.key}>
                <span>
                  <i className={"p" + (i % 4)} aria-hidden="true" />
                  {part.label}
                </span>
                {money(part.value, d)}
              </li>
            ))}
          </ul>
          <p
            aria-live="polite"
            className={amountsValid && left === 0n ? "sum ok" : "sum bad"}
          >
            {!amountsValid
              ? "Fill in every amount."
              : left === 0n
                ? "Adds up to the price."
                : left > 0n
                  ? `${money(left, d)} ${symbol} not assigned yet.`
                  : `${money(-left, d)} ${symbol} over the price.`}
          </p>
          <p className="slip-dates">
            Join until {date(f.join)}. Depart by {date(f.settle)}.
          </p>
          {checked && Object.keys(found).length > 0 && (
            <p className="help bad" role="alert">
              Some details need fixing. They are marked in the form.
            </p>
          )}
          <button className="primary" disabled={busy || !asset.value}>
            {account ? "Create the group" : "Sign in to create"}
          </button>
          <p className="help">Nothing can be changed after this.</p>
        </aside>
      </form>
    </>
  );
}
