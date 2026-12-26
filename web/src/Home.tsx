import { departures, group } from "./chain";
import { deadline, money, now, statuses } from "./domain";
import { short, useRead } from "./shared";
function Row({ id }: { id: string }) {
  const { value: g, state } = useRead(() => group(id), id);
  if (!g) return <div>{state}</div>;
  const { c, s, d, symbol } = g;
  return (
    <a className="row" href={"#/vault/" + id}>
      <div>
        <strong>
          <bdi>{c.name}</bdi>
        </strong>{" "}
        <small>{short(id)}</small>
        <small>{deadline(c, s, now())}</small>
      </div>
      <span className={"status s" + s.status}>{statuses[s.status]}</span>
      <span>
        {s.seats || s.fully_paid} / {c.max_seats}{" "}
        {s.seats ? "seats" : "fully paid"}
      </span>
      <span className="balance">
        {money(s.pool + s.unseated, d)} <bdi>{symbol}</bdi>
        <small>Held in vault</small>
      </span>
      <span aria-hidden="true">→</span>
    </a>
  );
}
export function Home() {
  const { value: ids, state } = useRead(departures, "home");
  return (
    <>
      <section className="intro">
        <h1>
          One vault for each
          <br />
          Umrah group.
        </h1>
        <p>
          Kloter keeps each group’s money separate, caps payments to a named
          vendor per category, and lets pilgrims object or claim remaining funds
          without the operator’s approval.
        </p>
      </section>
      <ol className="steps">
        <li>
          <strong>Pay into your own group</strong>
          Vendors and spending caps are fixed before anyone pays. Until the
          group is confirmed, pilgrims can withdraw everything.
        </li>
        <li>
          <strong>Review every payment</strong>
          Each vendor payment waits in an objection window. If more than half
          the seats object, spending stops and refunds start.
        </li>
        <li>
          <strong>Depart, or take the rest back</strong>
          The operator is paid only after most pilgrims confirm departure. If
          the deadline passes first, the remaining money is shared back.
        </li>
      </ol>
      <div className="heading">
        <h2>Departures</h2>
        <a href="#/new">+ New departure</a>
      </div>
      {state}
      {ids?.length === 0 && <p>No departures yet.</p>}
      {ids?.map((id) => (
        <Row key={id} id={id} />
      ))}
    </>
  );
}
