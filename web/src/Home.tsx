import { useRef, useState } from "react";
import {
  departures,
  group,
  membership,
  isListed,
  samples,
  type Group,
} from "./chain";
import { breakdown, duration, money, canJoin } from "./domain";
import { Badge, TestMode } from "./parts";
import { useBarMotion } from "./motion";
import { DotLoader } from "./DotLoader";
import { ReadError, useClock, useRead, type Session } from "./shared";

const PAGE_SIZE = 12;

function nextDate({ c, s }: Group, t: bigint) {
  const left = (end: bigint) =>
    duration(end - t)
      .split(" ")
      .slice(0, 2)
      .join(" ");
  if (s.status === 0)
    return t < c.join_deadline && s.fully_paid >= c.max_seats
      ? "All seats are taken"
      : t < c.join_deadline
        ? `${left(c.join_deadline)} left to join`
        : "Joining has closed";
  if (s.status === 1)
    return t < c.settle_deadline
      ? `${left(c.settle_deadline)} to confirm departure`
      : "Deadline passed";
  return s.pool + s.unseated > 0n ? "Money left to take back" : "Settled";
}

function Row({ g, t }: { g: Group; t: bigint }) {
  const { c, s, d, symbol, id } = g;
  const taken = s.seats || s.fully_paid;
  return (
    <li>
      <a className="row" href={"#/vault/" + id}>
        <span className="row-top">
          <Badge status={s.status} />
          <span>{nextDate(g, t)}</span>
        </span>
        <strong className="row-name">
          <bdi>{c.name}</bdi>
        </strong>
        <span className="row-figures">
          <span>
            Collected
            <strong>
              {money(breakdown(s).total + s.unseated, d)} <bdi>{symbol}</bdi>
            </strong>
          </span>
          <span>
            One seat
            <strong>
              {money(c.price, d)} <bdi>{symbol}</bdi>
            </strong>
          </span>
        </span>
        <span className="row-seats">
          <span className="seatbar" aria-hidden="true">
            <span style={{ width: `${(taken / c.max_seats) * 100}%` }} />
          </span>
          {taken} of {c.max_seats} seats paid
        </span>
      </a>
    </li>
  );
}

function Section({
  title,
  groups,
  t,
}: {
  title: string;
  groups: Group[];
  t: bigint;
}) {
  if (!groups.length) return null;
  return (
    <section>
      <h2>{title}</h2>
      <ul className="rows">
        {groups.map((g) => (
          <Row t={t} key={g.id} g={g} />
        ))}
      </ul>
    </section>
  );
}

async function loadGroups(limit: number, account: string) {
  const { ids, total } = await departures(limit);
  const featured = samples.groups ?? [];
  const mine = new Set<string>();
  let incomplete = false;
  const results = await Promise.allSettled(
    [...new Set([...featured, ...ids])].map(async (id) => {
      if (!(await isListed(id))) return;
      const g = await group(id);
      if (account) {
        if (g.c.operator === account) mine.add(id);
        else
          try {
            if ((await membership(id, account)).deposited > 0n) mine.add(id);
          } catch {
            incomplete = true;
          }
      }
      return g;
    }),
  );
  const groups = results.flatMap((r) =>
    r.status === "fulfilled" && r.value ? [r.value] : [],
  );
  return {
    groups,
    mine,
    total,
    incomplete: incomplete || results.some((r) => r.status === "rejected"),
  };
}

export function Home({ account, revision }: Session) {
  const [limit, extend] = useState(PAGE_SIZE);
  const { value, last, error, retry } = useRead(
    () => loadGroups(limit, account),
    ["home", limit, account, revision].join(),
  );
  const data = value ?? last;
  const page = useRef<HTMLDivElement>(null);
  useBarMotion(page, !!data);
  const t = useClock();
  const yours = data?.groups.filter((g) => data.mine.has(g.id)) ?? [];
  const featured =
    data?.groups.filter(
      (g) => samples.groups?.includes(g.id) && !data.mine.has(g.id),
    ) ?? [];
  const groups =
    data?.groups.filter((g) => !data.mine.has(g.id) && !featured.includes(g)) ??
    [];
  const joinable = groups.filter(({ c, s }) => canJoin(c, s, t));
  const open = joinable.filter(({ s }) => s.unseated > 0n);
  const empty = joinable.filter(({ s }) => s.unseated === 0n);
  const active = groups.filter(
    ({ c, s }) => s.status === 1 && t < c.settle_deadline,
  );
  const past = groups.filter(
    (g) => !joinable.includes(g) && !active.includes(g),
  );
  return (
    <div className="groups" ref={page}>
      <TestMode />
      <div className="intro">
        <div>
          <h1>Groups</h1>
          <p>
            Open any group to see where its money is. You only need to sign in
            to take part.
          </p>
        </div>
        <a className="button" href="#/new">
          Start a group
        </a>
      </div>
      {error && <ReadError message={error} retry={retry} />}
      {!data && !error && <DotLoader label="Reading the groups from Stellar" />}
      {data?.incomplete && !error && (
        <ReadError
          message="Some groups or seat details could not be loaded."
          retry={retry}
        />
      )}
      {data && !data.total && (
        <p className="empty">
          No groups yet. Start one to see how deposits, payments and refunds
          work.
        </p>
      )}
      <Section t={t} title="Your groups" groups={yours} />
      <Section t={t} title="Try these first" groups={featured} />
      <Section t={t} title="Open to join" groups={open} />
      <Section t={t} title="Under way" groups={active} />
      <Section t={t} title="Full, finished or closed" groups={past} />
      {empty.length > 0 && (
        <details className="empties">
          <summary>
            {empty.length === 1
              ? "1 new group without deposits"
              : `${empty.length} new groups without deposits`}
          </summary>
          <ul className="rows">
            {empty.map((g) => (
              <Row t={t} key={g.id} g={g} />
            ))}
          </ul>
        </details>
      )}
      {data && data.total > limit && (
        <button
          type="button"
          className="quiet"
          disabled={!value && !error}
          onClick={() => extend(limit + PAGE_SIZE)}
        >
          Show older groups
        </button>
      )}
    </div>
  );
}
