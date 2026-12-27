import { useRef } from "react";
import { vault, type Vault } from "./chain";
import { CostIcon, FEE_ICON } from "./CostIcon";
import {
  breakdown,
  categories,
  duration,
  majority,
  money,
  now,
  remaining,
  when,
} from "./domain";
import { useBarMotion } from "./motion";
import { NextStep } from "./NextStep";
import { Badge, SplitBar, TestMode } from "./parts";
import { Payments } from "./Payments";
import { Address, ReadError, Skeleton, useRead, type Session } from "./shared";

/** Deadline and refund rule, before anyone is asked for money. */
function KeyFacts({ v }: { v: Vault }) {
  const { c, s } = v;
  const t = now();
  const end = s.status === 0 ? c.join_deadline : c.settle_deadline;
  const left = end > t ? duration(end - t) + " left" : "Deadline passed";
  const facts = [
    s.status === 0
      ? { title: "Join by", value: when(end), note: left }
      : s.status === 1
        ? { title: "Departure confirmed by", value: when(end), note: left }
        : {
            title: "Trip",
            value: s.status === 2 ? "Departed" : "Stopped",
            note:
              s.status === 2
                ? "The operator has been paid"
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
          ? s.fully_paid >= c.min_seats
            ? "Enough to confirm the trip"
            : `${c.min_seats - s.fully_paid} more needed to confirm`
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
  const goal = c.price * BigInt(c.max_seats);
  const share = (n: bigint) => `${Number((n * 1000n) / goal) / 10}%`;
  return (
    <section className="block">
      <h2>Collected so far</h2>
      <p className="total">
        {money(s.unseated, d)} <bdi>{symbol}</bdi>
      </p>
      <div className="goal" aria-hidden="true">
        <span style={{ width: share(s.unseated) }} />
        <i style={{ left: share(c.price * BigInt(c.min_seats)) }} />
      </div>
      <p className="goal-note">
        <span>
          Trip can go ahead from {money(c.price * BigInt(c.min_seats), d)}
        </span>
        <span>Full at {money(goal, d)}</span>
      </p>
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
      label: "Waiting for objections",
      value: b.pending,
      tone: "f1",
    },
    { key: "held", label: "Still in the vault", value: b.held, tone: "f2" },
    {
      key: "released",
      label: s.status === 3 ? "Paid back to pilgrims" : "Paid to the operator",
      value: b.released,
      tone: "f3",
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
            <span>Paid last, after the group departs</span>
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
      text: `Pilgrims get ${duration(c.objection_period)} to object. If more than half do, spending stops for good.`,
    },
    {
      title: "If the group does not depart",
      text: `After ${when(c.settle_deadline)}, the money left is shared back equally.`,
    },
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
      <details>
        <summary>Check every address yourself</summary>
        <dl className="facts">
          {(
            [
              ["Vault", v.id],
              ["Operator", c.operator],
              ["Token", c.token],
              ...s.lines.map(
                (line) =>
                  [categories[line.category] + " vendor", line.vendor] as const,
              ),
            ] as const
          ).map(([label, id]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>
                <Address id={id} full />
              </dd>
            </div>
          ))}
        </dl>
      </details>
    </section>
  );
}

export function VaultPage(props: Session & { id: string }) {
  const { account, id, revision } = props;
  const { value, last, error, retry } = useRead(
    () => vault(id, account),
    id + account + revision,
    true,
  );
  const v = value ?? (last?.id === id ? last : undefined);
  const page = useRef<HTMLDivElement>(null);
  useBarMotion(page, !!v);
  if (!v)
    return error ? (
      <ReadError message={error} retry={retry} />
    ) : (
      <Skeleton rows={5} />
    );
  const { s, c } = v;
  const waiting = v.payments.some((p) => p.status === 0);
  const current = { ...props, busy: props.busy || !value };
  const payments = s.payment_count > 0 && <Payments {...current} v={v} />;
  return (
    <>
      <TestMode />
      {error && <ReadError message={error} retry={retry} />}
      {!v.listed && (
        <div className="alert" role="alert">
          <p>
            Do not send money here. This address was not created by Kloter, so
            its figures cannot be trusted.
          </p>
        </div>
      )}
      <a className="back" href="#/app">
        All groups
      </a>
      <div className="title">
        <h1>
          <bdi>{c.name}</bdi>
        </h1>
        <Badge status={s.status} />
      </div>
      <KeyFacts v={v} />
      <div className="columns" ref={page}>
        {v.listed && <NextStep {...current} v={v} />}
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
