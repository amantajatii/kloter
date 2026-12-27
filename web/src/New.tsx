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

  return (
    <>
      <a className="back" href="#/app">
        All groups
      </a>
      <h1>Start a group</h1>
      <p className="outlook">
        This form is filled with a working example, so you can create it as it
        is. Nothing can be changed once the group exists.
      </p>
      <form
        className="sheet"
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
        <fieldset disabled={busy}>
          <legend>The group</legend>
          <Field label="Name" error={errors.name}>
            {input("name")}
          </Field>
          <div className="pair">
            <Field
              label="Fewest pilgrims"
              help="The trip can be confirmed from this number."
              error={errors.seats}
            >
              {input("min", { type: "number", min: 1, max: 500 })}
            </Field>
            <Field label="Most pilgrims">
              {input("max", { type: "number", min: 1, max: 500 })}
            </Field>
          </div>
        </fieldset>

        <fieldset disabled={busy}>
          <legend>Price and spending limits for one pilgrim</legend>
          <div className="pair">
            <Field
              label={`Price ${symbol && `in ${symbol}`}`}
              error={errors.price}
            >
              {input("price", { inputMode: "decimal" })}
            </Field>
            <Field
              label="Your fee"
              help="Paid to you last, after the group departs."
              error={errors.fee}
            >
              {input("fee", { inputMode: "decimal" })}
            </Field>
          </div>
          {costs.map((r) => (
            <div className="cost" key={r.key}>
              <Field label="Cost">
                {(props) => (
                  <select
                    {...props}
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
                )}
              </Field>
              <Field label="At most">
                {(props) => (
                  <input
                    {...props}
                    inputMode="decimal"
                    value={r.cap}
                    onChange={(e) => update(r.key, { cap: e.target.value })}
                  />
                )}
              </Field>
              <Field label="Vendor's Stellar address">
                {(props) => (
                  <input
                    {...props}
                    spellCheck={false}
                    autoComplete="off"
                    value={r.vendor}
                    onChange={(e) => update(r.key, { vendor: e.target.value })}
                  />
                )}
              </Field>
              {costs.length > 1 && (
                <button
                  type="button"
                  className="quiet"
                  aria-label={`Remove ${categories[r.category]}`}
                  onClick={() => change(costs.filter((x) => x !== r))}
                >
                  Remove
                </button>
              )}
            </div>
          ))}
          {errors.budget && (
            <p className="help bad" role="alert">
              {errors.budget}
            </p>
          )}
          <div className="sumline">
            {unused >= 0 && (
              <button
                type="button"
                className="quiet"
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
                Add a cost
              </button>
            )}
            <p
              aria-live="polite"
              className={amountsValid && left === 0n ? "sum ok" : "sum bad"}
            >
              {!amountsValid
                ? "Fill in every amount."
                : left === 0n
                  ? "Costs and fee add up to the price."
                  : left > 0n
                    ? `${money(left, d)} ${symbol} of the price is not assigned yet.`
                    : `${money(-left, d)} ${symbol} more than the price.`}
            </p>
          </div>
        </fieldset>

        <fieldset disabled={busy}>
          <legend>Dates</legend>
          <div className="pair">
            <Field label="Pilgrims can join until" error={errors.join}>
              {input("join", { type: "datetime-local" })}
            </Field>
            <Field
              label="Departure confirmed by"
              help="After this, money left in the vault goes back to pilgrims."
              error={errors.settle}
            >
              {input("settle", { type: "datetime-local" })}
            </Field>
          </div>
          <div className="pair">
            <Field
              label="Time to object to a payment"
              help="Use days for a real trip. Two minutes is for trying it out."
              error={errors.objection}
            >
              {input("period", { type: "number", min: 1 })}
            </Field>
            <Field label="Unit">
              {(props) => (
                <select
                  {...props}
                  value={f.unit}
                  onChange={(e) => set({ ...f, unit: e.target.value })}
                >
                  {UNITS.map(([name, size]) => (
                    <option key={name} value={size}>
                      {name}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          </div>
        </fieldset>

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

        {checked && Object.keys(found).length > 0 && (
          <p className="help bad" role="alert">
            Some details need fixing. They are marked above.
          </p>
        )}
        <button className="primary" disabled={busy || !asset.value}>
          {account ? "Create the group" : "Sign in to create"}
        </button>
      </form>
    </>
  );
}
