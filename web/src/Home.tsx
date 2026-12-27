import { useRef, useState } from "react";
import { departures, group, membership, type Group } from "./chain";
import { money, now, statuses, when } from "./domain";
import { useBarMotion } from "./motion";
import { ReadError, Skeleton, useRead, type Session } from "./shared";

const PAGE_SIZE = 12;

function nextDate({ c, s }: Group) {
  const t = now();
  if (s.status === 0)
    return t < c.join_deadline
      ? "Join by " + when(c.join_deadline)
      : "Joining closed. Deposits can be taken back";
  if (s.status === 1)
    return t < c.settle_deadline
      ? "Confirm departure by " + when(c.settle_deadline)
      : "Deadline passed. Refunds can start";
  return s.pool + s.unseated > 0n ? "Money left to take back" : "Settled";
}

function Row({ g }: { g: Group }) {
  const { c, s, d, symbol, id } = g;
  const taken = s.seats || s.fully_paid;
  return (
    <li>
      <a className="row" href={"#/vault/" + id}>
        <span className="row-name">
          <strong>
            <bdi>{c.name}</bdi>
          </strong>
          <span>{nextDate(g)}</span>
        </span>
        <span className="row-seats">
          <span className="seatbar" aria-hidden="true">
            <span style={{ width: `${(taken / c.max_seats) * 100}%` }} />
          </span>
          {taken} of {c.max_seats} seats paid
        </span>
        <span className="row-money">
          {money(s.pool + s.unseated, d)} <bdi>{symbol}</bdi>
          <span>held</span>
        </span>
        <span className={"state s" + s.status}>{statuses[s.status]}</span>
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
  const results = await Promise.allSettled(ids.slice(0, limit).map(group));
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
  const groups = data?.groups.filter((g) => !data.mine.has(g.id)) ?? [];
  const open = groups.filter(
    ({ c, s }) => s.status === 0 && t < c.join_deadline,
  );
  const active = groups.filter(
    ({ c, s }) => s.status === 1 && t < c.settle_deadline,
  );
  const past = groups.filter((g) => !open.includes(g) && !active.includes(g));
  return (
    <div className="groups" ref={page}>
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
      <Section title="Open to join" groups={open} />
      <Section title="Under way" groups={active} />
      <Section title="Finished or closed" groups={past} />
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
