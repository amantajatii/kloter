import { useRef } from "react";
import { vault, type Vault } from "./chain";
import {
  breakdown,
  categories,
  duration,
  money,
  now,
  outlook,
  remaining,
  statuses,
} from "./domain";
import { useBarMotion } from "./motion";
import { NextStep } from "./NextStep";
import { Payments } from "./Payments";
import { Address, ReadError, Skeleton, useRead, type Session } from "./shared";

function Funds({ v }: { v: Vault }) {
  const { s, d, symbol } = v;
  const b = breakdown(s);
  if (s.status === 0 || b.total === 0n)
    return (
      <section>
        <h2>Money in this group</h2>
        <p className="total">
          {money(s.unseated, d)} <bdi>{symbol}</bdi>
        </p>
        <p>
          Nothing can be spent yet. Pilgrims can take back their whole deposit
          until the operator confirms the trip.
        </p>
      </section>
    );
  const parts: [string, bigint][] = [
    ["Paid to vendors", b.paid],
    ["Waiting for objections", b.pending],
    ["Still in the vault", b.held],
    [
      s.status === 3 ? "Paid back to pilgrims" : "Paid to the operator",
      b.released,
    ],
  ];
  return (
    <section>
      <h2>Where the money is</h2>
      <p className="total">
        {money(b.total, d)} <bdi>{symbol}</bdi>
      </p>
      <div className="bar" aria-hidden="true">
        {parts.map(([label, n], i) => (
          <span
            key={label}
            className={"fill f" + i}
            style={{ flexGrow: Number((n * 1000n) / b.total) }}
          />
        ))}
      </div>
      <dl className="legend">
        {parts.map(([label, n], i) => (
          <div key={label} className={n === 0n ? "zero" : ""}>
            <dt>
              <span className={"swatch f" + i} aria-hidden="true" />
              {label}
            </dt>
            <dd>{money(n, d)}</dd>
          </div>
        ))}
      </dl>
      {s.unseated > 0n && (
        <p>
          Another {money(s.unseated, d)} <bdi>{symbol}</bdi> belongs to people
          who had not paid in full. They can take it back at any time.
        </p>
      )}
    </section>
  );
}

function Budget({ v }: { v: Vault }) {
  const { c, s, d, symbol } = v;
  const locked = s.seats > 0;
  return (
    <section>
      <h2>What the money may be spent on</h2>
      <p>
        One seat costs {money(c.price, d)} <bdi>{symbol}</bdi>. The operator
        keeps {money(c.operator_fee, d)} of that, paid last. These limits cannot
        be changed.
      </p>
      <ul className="budget">
        {s.lines.map((l, i) => {
          const cap = locked ? l.cap_total : c.budget[i].cap_per_seat;
          const used = locked ? Number(((l.paid + l.pending) * 100n) / cap) : 0;
          return (
            <li key={l.category}>
              <div>
                <strong>{categories[l.category]}</strong>
                <span>
                  Vendor <Address id={l.vendor} />
                </span>
              </div>
              <div className="budget-money">
                <strong>
                  {s.status >= 2
                    ? `${money(l.paid, d)} paid of ${money(cap, d)}`
                    : locked
                      ? `${money(remaining(l), d)} left of ${money(cap, d)}`
                      : `Up to ${money(cap, d)} per seat`}
                </strong>
                {locked && (
                  <span className="seatbar" aria-hidden="true">
                    <span style={{ width: used + "%" }} />
                  </span>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Details({ v }: { v: Vault }) {
  const { c } = v;
  return (
    <details>
      <summary>Check the addresses and rules yourself</summary>
      <dl className="facts">
        <div>
          <dt>Vault</dt>
          <dd>
            <Address id={v.id} full />
          </dd>
        </div>
        <div>
          <dt>Operator</dt>
          <dd>
            <Address id={c.operator} full />
          </dd>
        </div>
        <div>
          <dt>Token</dt>
          <dd>
            <Address id={c.token} full />
          </dd>
        </div>
        <div>
          <dt>Seats</dt>
          <dd>
            {c.min_seats} to {c.max_seats}
          </dd>
        </div>
        <div>
          <dt>Time to object</dt>
          <dd>{duration(c.objection_period)} for each payment</dd>
        </div>
      </dl>
    </details>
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
  return (
    <>
      <a className="back" href="#/app">
        All groups
      </a>
      {error && <ReadError message={error} retry={retry} />}
      {!v.listed && (
        <div className="alert" role="alert">
          <p>
            Do not send money here. This address was not created by Kloter, so
            its figures cannot be trusted.
          </p>
        </div>
      )}
      <div className="title">
        <h1>
          <bdi>{c.name}</bdi>
        </h1>
        <span className={"state s" + s.status}>{statuses[s.status]}</span>
      </div>
      <p className="outlook">{outlook(c, s, now())}</p>
      <div className="columns" ref={page}>
        {v.listed && <NextStep key={account} {...current} v={v} />}
        <div>
          {waiting && <Payments {...current} v={v} />}
          <Funds v={v} />
          {!waiting && s.payment_count > 0 && <Payments {...current} v={v} />}
          <Budget v={v} />
          <Details v={v} />
        </div>
      </div>
    </>
  );
}
