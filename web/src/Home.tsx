import { useRef, useState } from "react";
import { departures, group, membership, samples, type Group } from "./chain";
import { duration, money, now } from "./domain";
import { Badge, TestMode } from "./parts";
import { useBarMotion } from "./motion";
import { ReadError, Skeleton, useRead, type Session } from "./shared";

const PAGE_SIZE = 12;

function nextDate({ c, s }: Group) {
  const t = now();
  const left = (end: bigint) =>
    duration(end - t)
      .split(" ")
      .slice(0, 2)
      .join(" ");
  if (s.status === 0)
    return t < c.join_deadline
      ? `${left(c.join_deadline)} left to join`
      : "Joining has closed";
  if (s.status === 1)
    return t < c.settle_deadline
      ? `${left(c.settle_deadline)} to confirm departure`
      : "Deadline passed";
  return s.pool + s.unseated > 0n ? "Money left to take back" : "Settled";
}

function Row({ g }: { g: Group }) {
  const { c, s, d, symbol, id } = g;
  const taken = s.seats || s.fully_paid;
  return (
    <li>
      <a className="row" href={"#/vault/" + id}>
        <span className="row-top">
          <Badge status={s.status} />
          <span>{nextDate(g)}</span>
        </span>
        <strong className="row-name">
          <bdi>{c.name}</bdi>
        </strong>
        <span className="row-figures">
          <span>
            Collected
            <strong>
              {money(s.pool + s.unseated + s.paid_out, d)} <bdi>{symbol}</bdi>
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

function Section({ title, groups }: { title: string; groups: Group[] }) {
  if (!groups.length) return null;
  return (
    <section>
      <h2>{title}</h2>
      <ul className="rows">
        {groups.map((g) => (
          <Row key={g.id} g={g} />
        ))}
      </ul>
    </section>
  );
}

async function loadGroups(limit: number, account: string) {
  const ids = await departures();
  const featured = (samples.groups ?? []).filter((id) => ids.includes(id));
  const listed = [...new Set([...featured, ...ids.slice(0, limit)])];
  const results = await Promise.allSettled(listed.map(group));
  const groups = results.flatMap((r) =>
    r.status === "fulfilled" ? [r.value] : [],
  );
  if (ids.length && !groups.length)
    throw (results[0] as PromiseRejectedResult).reason;
  const mine = new Set<string>();
  if (account)
    await Promise.all(
      groups.map(async ({ id, c }) => {
        const person = await membership(id, account);
        if (c.operator === account || person.deposited > 0n) mine.add(id);
      }),
    );
  return { groups, mine, total: ids.length };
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
  const t = now();
  const yours = data?.groups.filter((g) => data.mine.has(g.id)) ?? [];
  const featured =
    data?.groups.filter(
      (g) => samples.groups?.includes(g.id) && !data.mine.has(g.id),
    ) ?? [];
  const groups =
    data?.groups.filter((g) => !data.mine.has(g.id) && !featured.includes(g)) ??
    [];
  const joinable = groups.filter(
    ({ c, s }) => s.status === 0 && t < c.join_deadline,
  );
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
      {!data && !error && <Skeleton rows={4} />}
      {data && !data.groups.length && (
        <p className="empty">
          No groups yet. Start one to see how deposits, payments and refunds
          work.
        </p>
      )}
      <Section title="Your groups" groups={yours} />
      <Section title="Try these first" groups={featured} />
      <Section title="Open to join" groups={open} />
      <Section title="Under way" groups={active} />
      <Section title="Finished or closed" groups={past} />
      {empty.length > 0 && (
        <details className="empties">
          <summary>
            {empty.length === 1
              ? "1 new group without deposits"
              : `${empty.length} new groups without deposits`}
          </summary>
          <ul className="rows">
            {empty.map((g) => (
              <Row key={g.id} g={g} />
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
