import { useRef } from "react";
import { explorer, vault, type Vault } from "./chain";
import { CostIcon, FEE_ICON } from "./CostIcon";
import {
  breakdown,
  categories,
  duration,
  majority,
  money,
  partial,
  remaining,
  when,
} from "./domain";
import { DotLoader } from "./DotLoader";
import { useBarMotion } from "./motion";
import { NextStep } from "./NextStep";
import { Badge, SplitBar, TestMode } from "./parts";
import { Payments } from "./Payments";
import {
  Address,
  ExternalIcon,
  ReadError,
  useClock,
  useRead,
  type Session,
} from "./shared";

/** Deadline and refund rule, before anyone is asked for money. */
function KeyFacts({ v, t }: { v: Vault; t: bigint }) {
  const { c, s } = v;

  const end = s.status === 0 ? c.join_deadline : c.settle_deadline;
  const left = end > t ? duration(end - t) + " left" : "Deadline passed";
  const facts = [
    {
      title: "Departure day",
      value: when(c.departs_at),
      note: "Pilgrims can confirm from this time",
    },

    s.status === 0
      ? { title: "Join by", value: when(end), note: left }
      : s.status === 1
        ? { title: "Departure confirmed by", value: when(end), note: left }
        : {
            title: "Trip",
            value: s.status === 2 ? "Departed" : "Stopped",
            note:
              s.status === 2
                ? "Only the agreed fee goes to the operator"
                : "Pilgrims can take back what is left",
          },
    s.status === 0
      ? {
          title: "Refund",
          value: "100% back",
          note: "Any time until the trip is confirmed",
        }
      : {
          title: "Refund",
          value: "What is still held",
          note: "Money paid to vendors cannot come back",
        },
    {
      title: "Seats paid",
      value: `${s.seats || s.fully_paid} of ${c.max_seats}`,
      note:
        s.status === 0
          ? t >= end
            ? "Joining has closed"
            : s.fully_paid >= c.min_seats
              ? "Enough to confirm the trip"
              : `${c.min_seats - s.fully_paid} more needed to confirm`
          : s.seats === 0
            ? "No seats were locked"
            : s.seats === 1
              ? "One vote decides for the group"
              : `${majority(s.seats)} votes decide for the group`,
    },
  ];
  return (
    <dl className="keyfacts">
      {facts.map((fact) => (
        <div key={fact.title}>
          <dt>{fact.title}</dt>
          <dd>{fact.value}</dd>
          <dd>{fact.note}</dd>
        </div>
      ))}
    </dl>
  );
}

function Collected({ v }: { v: Vault }) {
  const { c, s, d, symbol } = v;
  const share = (seats: number) =>
    Math.min(100, (seats / c.max_seats) * 100) + "%";
  const extra = partial(c, s);
  return (
    <section className="block">
      <h2>Collected so far</h2>
      <p className="total">
        {money(s.unseated, d)} <bdi>{symbol}</bdi>
      </p>
      <div className="goal" aria-hidden="true">
        <span style={{ width: share(s.fully_paid) }} />
        <i style={{ left: share(c.min_seats) }} />
      </div>
      <p className="goal-note">
        <span>{s.fully_paid} fully paid</span>
        <span>
          {c.min_seats} required, {c.max_seats} maximum
        </span>
      </p>
      {extra > 0n && (
        <p className="help">
          Includes {money(extra, d)} <bdi>{symbol}</bdi> in partial deposits.
          They do not count as paid seats.
        </p>
      )}
    </section>
  );
}

function Funds({ v }: { v: Vault }) {
  const { s, d, symbol } = v;
  const b = breakdown(s);
  const slices = [
    { key: "paid", label: "Paid to vendors", value: b.paid, tone: "f0" },
    {
      key: "pending",
      label: "Waiting for payment",
      value: b.pending,
      tone: "f1",
    },
    { key: "held", label: "Still in the vault", value: b.held, tone: "f2" },
    {
      key: "operator",
      label: "Paid to the operator",
      value: b.operator,
      tone: "f3",
    },
    {
      key: "refunded",
      label: "Paid back to pilgrims",
      value: b.refunded,
      tone: "t1",
    },
  ];
  return (
    <section className="block">
      <h2>Where the group's money is</h2>
      <p className="total">
        {money(b.total, d)} <bdi>{symbol}</bdi>
      </p>
      <SplitBar slices={slices} />
      <dl className="legend">
        {slices.map((slice) => (
          <div key={slice.key} className={slice.value === 0n ? "zero" : ""}>
            <dt>
              <span className={"swatch " + slice.tone} aria-hidden="true" />
              {slice.label}
            </dt>
            <dd>{money(slice.value, d)}</dd>
          </div>
        ))}
      </dl>
      {s.unseated > 0n && (
        <p className="help">
          Another {money(s.unseated, d)} <bdi>{symbol}</bdi> belongs to people
          who had not paid in full. They can take it back at any time.
        </p>
      )}
    </section>
  );
}

const TONES = ["t0", "t1", "t2", "t3", "t4", "t5", "t6"];

/** What one seat pays for, with the operator's fee shown like any other cost. */
function Allocation({ v }: { v: Vault }) {
  const { c, s, d, symbol } = v;
  const spending = s.status === 1;
  const slices = [
    ...c.budget.map((b, i) => ({
      key: String(b.category),
      label: categories[b.category],
      value: b.cap_per_seat,
      tone: TONES[i],
    })),
    { key: "fee", label: "Operator fee", value: c.operator_fee, tone: "fee" },
  ];
  return (
    <section className="block">
      <div className="block-head">
        <h2>What one seat pays for</h2>
        <p>
          <strong>{money(c.price, d)}</strong> <bdi>{symbol}</bdi>
        </p>
      </div>
      <SplitBar slices={slices} />
      <ul className="allocation">
        {s.lines.map((line, i) => (
          <li key={line.category}>
            <span className={"swatch " + TONES[i]} aria-hidden="true" />
            <CostIcon category={line.category} />
            <div>
              <strong>{categories[line.category]}</strong>
              <span>
                Only to <Address id={line.vendor} />
              </span>
              {s.seats > 0 && (
                <span>{money(line.paid, d)} paid to this vendor</span>
              )}
              {spending && (
                <span>
                  {money(remaining(line), d)} of {money(line.cap_total, d)} left
                  for the group
                </span>
              )}
            </div>
            <div className="amount">
              <strong>{money(c.budget[i].cap_per_seat, d)}</strong>
            </div>
          </li>
        ))}
        <li>
          <span className="swatch fee" aria-hidden="true" />
          <CostIcon category={FEE_ICON} />
          <div>
            <strong>Operator fee</strong>
            <span>Only after a majority confirms departure</span>
          </div>
          <div className="amount">
            <strong>{money(c.operator_fee, d)}</strong>
          </div>
        </li>
      </ul>
    </section>
  );
}

function Rules({ v }: { v: Vault }) {
  const { c, s } = v;
  const rules = [
    {
      title: "Before the trip is confirmed",
      text: "You can take back everything you paid.",
    },
    {
      title: "Before each vendor payment",
      text: `Each bill waits ${duration(c.objection_period)}. A majority can stop all spending at any time before settlement.`,
    },
    {
      title: "When spending ends",
      text: `If most seats confirm departure by ${when(c.settle_deadline)}, the operator gets its fee. Pilgrims share everything left either way.`,
    },
  ];
  const addresses: [label: string, id: string][] = [
    ["Vault", v.id],
    ["Operator", c.operator],
    ["Token", c.token],
    ...s.lines.map((line): [string, string] => [
      categories[line.category] + " vendor",
      line.vendor,
    ]),
  ];
  return (
    <section className="block">
      <h2>How your money is protected</h2>
      <ol className="protections">
        {rules.map((rule) => (
          <li key={rule.title}>
            <strong>{rule.title}</strong>
            <p>{rule.text}</p>
          </li>
        ))}
      </ol>
      <div className="checks">
        <a
          href={explorer + "contract/" + v.id}
          target="_blank"
          rel="noreferrer"
        >
          <span>
            <strong>See every transaction</strong>
            <span>
              Opens the public explorer. A new group can take a minute to show
              up.
            </span>
          </span>
          <ExternalIcon />
        </a>
        <details>
          <summary>
            <span>
              <strong>Check every address yourself</strong>
              <span>
                The {addresses.length} addresses this group can never change.
              </span>
            </span>
          </summary>
          <dl className="facts">
            {addresses.map(([label, id]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>
                  <Address id={id} full />
                </dd>
              </div>
            ))}
          </dl>
        </details>
      </div>
    </section>
  );
}

export function VaultPage(props: Session & { id: string }) {
  const { account, id, revision } = props;
  const time = useClock();
  const { value, last, error, retry } = useRead(
    () => vault(id, account),
    id + account + revision,
    true,
  );
  const previous = last?.wallet && last.wallet !== account ? undefined : last;
  const v = value === undefined ? previous : value;
  const page = useRef<HTMLDivElement>(null);
  useBarMotion(page, !!v);
  if (v === null)
    return (
      <>
        <div className="alert" role="alert">
          <p>This address is not listed by Kloter. Do not send money here.</p>
          <Address id={id} full />
        </div>
        <a href="#/app">All groups</a>
      </>
    );
  if (!v)
    return error ? (
      <ReadError message={error} retry={retry} />
    ) : (
      <DotLoader label="Reading this group from Stellar" />
    );
  const { s, c } = v;
  const waiting = v.payments.some((p) => p.status === 0);
  const current = { ...props, time, busy: props.busy || !value || !!error };
  const payments = s.payment_count > 0 && <Payments {...current} v={v} />;
  return (
    <>
      <TestMode />
      {error && <ReadError message={error} retry={retry} />}
      <a className="back" href="#/app">
        All groups
      </a>
      <div className="title">
        <h1>
          <bdi>{c.name}</bdi>
        </h1>
        <Badge status={s.status} />
      </div>
      <KeyFacts v={v} t={time} />
      <p className="help">Times are in your local time zone.</p>
      <div className="columns" ref={page}>
        <NextStep {...current} v={v} />
        <div className="blocks">
          {waiting && payments}
          {s.status === 0 || s.seats === 0 ? (
            <Collected v={v} />
          ) : (
            <Funds v={v} />
          )}
          {!waiting && payments}
          <Allocation v={v} />
          <Rules v={v} />
        </div>
      </div>
    </>
  );
}
