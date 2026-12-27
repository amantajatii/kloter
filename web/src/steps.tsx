import { useId, useState, type ReactNode } from "react";
import { samples } from "./chain";
import { CostIcon } from "./CostIcon";
import {
  categories,
  duration,
  money,
  when,
  type Config,
  type Field as FieldName,
} from "./domain";
import {
  daysAhead,
  splitEvenly,
  toggleCost,
  unassigned,
  type Cost,
  type Draft,
} from "./draft";
import { short, TokenWarning } from "./shared";

export type StepProps = {
  draft: Draft;
  config: Config;
  symbol: string;
  d: number;
  errors: Partial<Record<FieldName, string>>;
  tokenError: string;
  retryToken: () => void;
  edit: (patch: Partial<Draft>) => void;
};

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

function Counter({
  value,
  change,
  ...props
}: {
  value: string;
  change: (value: string) => void;
  id: string;
}) {
  const n = Number(value) || 0;
  const step = (by: number) =>
    change(String(Math.min(500, Math.max(1, n + by))));
  return (
    <div className="counter">
      <button
        type="button"
        aria-label="One fewer"
        disabled={n <= 1}
        onClick={() => step(-1)}
      >
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M3 8h10" />
        </svg>
      </button>
      <input
        {...props}
        inputMode="numeric"
        value={value}
        onChange={(e) => change(e.target.value)}
      />
      <button
        type="button"
        aria-label="One more"
        disabled={n >= 500}
        onClick={() => step(1)}
      >
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M3 8h10M8 3v10" />
        </svg>
      </button>
    </div>
  );
}

function GroupStep({ draft, errors, edit }: StepProps) {
  return (
    <>
      <Field label="Group name" error={errors.name}>
        {(props) => (
          <input
            {...props}
            className="big"
            value={draft.name}
            onChange={(e) => edit({ name: e.target.value })}
          />
        )}
      </Field>
      <div className="pair">
        <Field
          label="Fewest pilgrims"
          help="You can confirm the trip from this number."
          error={errors.seats}
        >
          {(props) => (
            <Counter
              {...props}
              value={draft.min}
              change={(min) => edit({ min })}
            />
          )}
        </Field>
        <Field label="Most pilgrims" help="Nobody can join after this many.">
          {(props) => (
            <Counter
              {...props}
              value={draft.max}
              change={(max) => edit({ max })}
            />
          )}
        </Field>
      </div>
    </>
  );
}

const JOIN_PICKS = [
  ["1 week", 7],
  ["2 weeks", 14],
  ["1 month", 30],
] as const;
const DEPART_PICKS = [
  ["Now", 0],
  ["2 weeks", 14],
  ["1 month", 30],
] as const;
const SETTLE_PICKS = [
  ["1 month", 30],
  ["2 months", 60],
  ["3 months", 90],
] as const;
const PERIODS = [
  { period: "2", unit: "60", title: "2 minutes", text: "To try it out now" },
  { period: "1", unit: "86400", title: "1 day", text: "For a small group" },
  { period: "3", unit: "86400", title: "3 days", text: "For a real trip" },
  { period: "7", unit: "86400", title: "7 days", text: "Most time to check" },
];

function DateField({
  label,
  help,
  error,
  picks,
  value,
  change,
}: {
  label: string;
  help: string;
  error?: string;
  picks: readonly (readonly [string, number])[];
  value: string;
  change: (value: string) => void;
}) {
  return (
    <div>
      <Field label={label} help={help} error={error}>
        {(props) => (
          <input
            {...props}
            type="datetime-local"
            value={value}
            onChange={(e) => change(e.target.value)}
          />
        )}
      </Field>
      <div
        className="picks"
        role="group"
        aria-label={label + ", quick choices"}
      >
        {picks.map(([name, days]) => (
          <button
            key={name}
            type="button"
            aria-pressed={value.slice(0, 10) === daysAhead(days).slice(0, 10)}
            onClick={() => change(daysAhead(days))}
          >
            {days === 0 ? name : "In " + name}
          </button>
        ))}
      </div>
    </div>
  );
}

function DatesStep({ draft, config, errors, edit }: StepProps) {
  return (
    <>
      <div className="pair">
        <DateField
          label="Pilgrims can join until"
          help="You confirm the trip before this."
          error={errors.join}
          picks={JOIN_PICKS}
          value={draft.join}
          change={(join) => edit({ join })}
        />
        <DateField
          label="Departure day"
          help="Pilgrims can confirm departure from this time."
          error={errors.depart}
          picks={DEPART_PICKS}
          value={draft.depart}
          change={(depart) => edit({ depart })}
        />
        <DateField
          label="Departure confirmed by"
          help="After this, unspent money goes back."
          error={errors.settle}
          picks={SETTLE_PICKS}
          value={draft.settle}
          change={(settle) => edit({ settle })}
        />
      </div>
      <p className="help">Times are in your local time zone.</p>
      <fieldset className="options">
        <legend>
          How long can pilgrims check a payment before it is made?
        </legend>
        <div className="cards four">
          {PERIODS.map((option) => (
            <label className="card" key={option.title}>
              <input
                type="radio"
                name="period"
                checked={
                  draft.period === option.period && draft.unit === option.unit
                }
                onChange={() =>
                  edit({ period: option.period, unit: option.unit })
                }
              />
              <strong>{option.title}</strong>
              <span>{option.text}</span>
            </label>
          ))}
        </div>
        {(config.departs_at < config.join_deadline ||
          config.objection_period < 86400n) && (
          <p className="help">
            For practice only. For a real trip, close joining before departure
            and give pilgrims at least a day to review payments.
          </p>
        )}
        {errors.objection && <p className="help bad">{errors.objection}</p>}
      </fieldset>
    </>
  );
}

const COST_NOTES = [
  "Flights and buses",
  "Hotels in Makkah and Medina",
  "Food during the trip",
  "Guides and teachers",
  "Vaccines and care",
  "Travel insurance",
  "Visas and papers",
];

function CostsStep({ draft, errors, edit }: StepProps) {
  return (
    <fieldset className="options">
      <legend>What does the price cover?</legend>
      <div className="cards">
        {categories.map((name, category) => (
          <label className="card" key={name}>
            <input
              type="checkbox"
              checked={draft.costs.some((c) => c.category === category)}
              onChange={() =>
                edit({ costs: toggleCost(draft.costs, category) })
              }
            />
            <CostIcon category={category} />
            <strong>{name}</strong>
            <span>{COST_NOTES[category]}</span>
          </label>
        ))}
      </div>
      {errors.budget && (
        <p className="help bad" role="alert">
          {errors.budget}
        </p>
      )}
    </fieldset>
  );
}

function PricesStep(props: StepProps) {
  const { draft, config, symbol, d, errors, tokenError, edit } = props;
  const [ownToken, openToken] = useState(!!errors.token);
  const left = unassigned(config);
  const patch = (category: number, change: Partial<Cost>) =>
    edit({
      costs: draft.costs.map((cost) =>
        cost.category === category ? { ...cost, ...change } : cost,
      ),
    });
  const parts =
    config.operator_fee < 0n
      ? []
      : splitEvenly(config.price - config.operator_fee, draft.costs.length);
  const share = () => {
    edit({
      costs: draft.costs.map((cost, i) => ({
        ...cost,
        cap: money(parts[i], d).replaceAll(",", ""),
      })),
    });
  };
  const canShare = parts.length > 0;
  return (
    <>
      <div className="pair">
        <Field
          label={
            symbol
              ? `Price for one pilgrim, in ${symbol}`
              : "Price for one pilgrim"
          }
          error={errors.price}
        >
          {(field) => (
            <input
              {...field}
              className="big"
              inputMode="decimal"
              value={draft.price}
              onChange={(e) => edit({ price: e.target.value })}
            />
          )}
        </Field>
        <Field
          label="Your fee from that"
          help="Only this fee is paid to you after departure."
          error={errors.fee}
        >
          {(field) => (
            <input
              {...field}
              className="big"
              inputMode="decimal"
              value={draft.fee}
              onChange={(e) => edit({ fee: e.target.value })}
            />
          )}
        </Field>
      </div>
      <ul className="limits">
        {draft.costs.map((cost) => {
          const name = categories[cost.category];
          const example = cost.category === 0 ? samples.airline : samples.hotel;
          return (
            <li key={cost.category}>
              <CostIcon category={cost.category} />
              <strong>{name}</strong>
              <input
                className="limit"
                aria-label={`Limit for ${name}`}
                inputMode="decimal"
                placeholder="0"
                value={cost.cap}
                onChange={(e) => patch(cost.category, { cap: e.target.value })}
              />
              <div className="vendor">
                <input
                  className="address"
                  aria-label={`Stellar address that gets paid for ${name}`}
                  placeholder="Vendor's Stellar address"
                  spellCheck={false}
                  autoComplete="off"
                  value={cost.vendor}
                  onChange={(e) =>
                    patch(cost.category, { vendor: e.target.value })
                  }
                />
                {!cost.vendor && example && (
                  <button
                    type="button"
                    onClick={() => patch(cost.category, { vendor: example })}
                  >
                    Use an example
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <div className="balance">
        <p aria-live="polite" className={left === 0n ? "sum ok" : "sum bad"}>
          {left === null
            ? "Fill in every amount."
            : left === 0n
              ? "The limits and your fee add up to the price."
              : left > 0n
                ? `${money(left, d)} ${symbol} of the price is not used yet.`
                : `The limits are ${money(-left, d)} ${symbol} over the price.`}
        </p>
        {left !== 0n && canShare && (
          <button type="button" className="add" onClick={share}>
            Split evenly
          </button>
        )}
      </div>
      {errors.budget && (
        <p className="help bad" role="alert">
          {errors.budget}
        </p>
      )}
      <details
        open={ownToken || !!errors.token || !!tokenError}
        onToggle={(e) => openToken(e.currentTarget.open)}
      >
        <summary>Use a different token</summary>
        <Field
          label="Token contract address"
          help="The example uses test XLM, which every practice account has."
          error={errors.token ?? (tokenError || undefined)}
        >
          {(field) => (
            <input
              {...field}
              className="address"
              spellCheck={false}
              autoComplete="off"
              value={draft.token}
              onChange={(e) => edit({ token: e.target.value })}
            />
          )}
        </Field>
        {tokenError && (
          <button type="button" onClick={props.retryToken}>
            Retry token lookup
          </button>
        )}
      </details>
    </>
  );
}

function ReviewStep({ draft, config, symbol, d }: StepProps) {
  return (
    <div className="ticket">
      <div className="ticket-main">
        <h3>
          <bdi>{draft.name}</bdi>
        </h3>
        <p className="ticket-price">
          {money(config.price, d)} <bdi>{symbol}</bdi>
        </p>
        <p>
          for each of {draft.min} to {draft.max} pilgrims
        </p>
        <p>Times are in your local time zone.</p>
        <TokenWarning id={config.token} />
      </div>
      <dl>
        {config.budget.map((b) => (
          <div key={b.category}>
            <dt>{categories[b.category]}</dt>
            <dd>
              Up to {money(b.cap_per_seat, d)}
              <span className="address">{short(b.vendor)}</span>
            </dd>
          </div>
        ))}
        <div>
          <dt>Your fee</dt>
          <dd>{money(config.operator_fee, d)}</dd>
        </div>
        <div>
          <dt>Join until</dt>
          <dd>{when(config.join_deadline)}</dd>
        </div>
        <div>
          <dt>Departure day</dt>
          <dd>{when(config.departs_at)}</dd>
        </div>
        <div>
          <dt>Departure confirmed by</dt>
          <dd>{when(config.settle_deadline)}</dd>
        </div>
        <div>
          <dt>Payment wait</dt>
          <dd>{duration(config.objection_period)}</dd>
        </div>
      </dl>
    </div>
  );
}

export const STEP_VIEWS = [
  GroupStep,
  DatesStep,
  CostsStep,
  PricesStep,
  ReviewStep,
];
