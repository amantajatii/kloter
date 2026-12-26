import { useState } from "react";
import { nativeToScVal } from "@stellar/stellar-sdk";
import { addr, amount, u32, vault, type Vault } from "./chain";
import {
  actions,
  breakdown,
  categories,
  deadline,
  duration,
  money,
  now,
  parse,
  remaining,
  statuses,
} from "./domain";
import { Address, Table, useRead, type Session } from "./shared";
const hex = (bytes: Uint8Array) =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
type Props = Session & { v: Vault };
function Funds({ v }: { v: Vault }) {
  const { s, d, symbol } = v;
  const b = breakdown(s);
  const values = [b.paid, b.pending, b.held, b.released];
  const labels = [
    "Paid to vendors",
    "Awaiting objections",
    "Still held",
    s.status === 3 ? "Refunded" : "Released to operator",
  ];
  return (
    <section className="funds">
      <h2>Seated group total</h2>
      <div className="total">
        {money(b.total, d)} <bdi>{symbol}</bdi>
      </div>
      <div className="bar" aria-hidden="true">
        {values.map((n, i) => (
          <div
            key={i}
            className={"fill f" + i}
            style={{ flexGrow: String(n), flexBasis: 0 }}
          />
        ))}
      </div>
      <div className="legend">
        {values.map((n, i) => (
          <div key={i}>
            <span className={"fill f" + i} />
            {labels[i]}
            <strong>{money(n, d)}</strong>
          </div>
        ))}
      </div>
      <p>
        Outside the seated group · {money(s.unseated, d)} <bdi>{symbol}</bdi> in
        withdrawable deposits
      </p>
    </section>
  );
}
function Propose({ v, run }: Props) {
  const [file, setFile] = useState<File>();
  const [hash, setHash] = useState<Uint8Array>();
  const [error, fail] = useState("");
  const lines = v.s.lines.filter((l) => remaining(l) > 0n);
  const [cat, choose] = useState(lines[0].category);
  const [input, edit] = useState("");
  const n = parse(input, v.d);
  const line = lines.find((l) => l.category === cat) ?? lines[0];
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (hash && n && n <= remaining(line))
          run(
            v.id,
            "propose_payment",
            u32(line.category),
            amount(n),
            nativeToScVal(hash),
          );
      }}
    >
      <h3>Propose a payment</h3>
      <div className="fields">
        <label>
          Category
          <select
            value={line.category}
            onChange={(e) => choose(Number(e.target.value))}
          >
            {lines.map((l) => (
              <option key={l.category} value={l.category}>
                {categories[l.category]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Amount (up to {money(remaining(line), v.d)})
          <input
            inputMode="decimal"
            value={input}
            onChange={(e) => edit(e.target.value)}
          />
        </label>
        <label>
          Evidence file · stays on this device
          <input
            type="file"
            disabled={!!file && !hash && !error}
            onChange={(e) => {
              const f = e.target.files?.[0];
              setFile(f);
              setHash(undefined);
              fail("");
              if (f)
                void f
                  .arrayBuffer()
                  .then((bytes) => crypto.subtle.digest("SHA-256", bytes))
                  .then((h) => setHash(new Uint8Array(h)))
                  .catch(() =>
                    fail("Cannot hash this file. Choose another file."),
                  );
            }}
          />
        </label>
      </div>
      {hash && <p>SHA-256 · {hex(hash)}</p>}
      {error && <p role="alert">{error}</p>}
      <button disabled={!hash || !n || n > remaining(line)}>
        Propose payment
      </button>
    </form>
  );
}
function Controls(props: Props) {
  const { v, wallet, run } = props;
  const { c, s, id, person: p, d } = v;
  const [input, edit] = useState("");
  const n = parse(input, d);
  const a = actions(c, s, wallet, p, now());
  if (!p) return <p>Connect a wallet to see your deposit and take action.</p>;
  return (
    <section>
      <h2>Your pilgrim record</h2>
      <p>
        Deposited {money(p.deposited, d)} ·{" "}
        {p.seated ? "Seat locked" : "No locked seat"} ·{" "}
        {p.attested ? "Departure confirmed" : "No departure vote"} ·{" "}
        {p.refunded ? "Refund claimed" : "No refund claimed"}
      </p>
      {a.deposit && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (n && n + p.deposited <= c.price)
              run(id, "deposit", addr(wallet), amount(n));
          }}
        >
          <label>
            Deposit up to {money(c.price - p.deposited, d)}
            <input
              inputMode="decimal"
              value={input}
              onChange={(e) => edit(e.target.value)}
            />
          </label>
          <button disabled={!n || n + p.deposited > c.price}>Deposit</button>
        </form>
      )}
      {a.withdraw && (
        <button onClick={() => run(id, "withdraw", addr(wallet))}>
          Withdraw deposit
        </button>
      )}
      {a.attest && (
        <>
          <p>
            Confirm only after you have departed. Once more than half the seats
            confirm, all remaining group funds go to the operator, including
            unspent budget.
          </p>
          <button onClick={() => run(id, "attest_departure", addr(wallet))}>
            Confirm departure
          </button>
        </>
      )}
      {a.claim && (
        <button onClick={() => run(id, "claim_refund", addr(wallet))}>
          Claim refund
        </button>
      )}
      {a.trigger && (
        <button onClick={() => run(id, "trigger_refund")}>Start refunds</button>
      )}
      {a.confirm && (
        <button onClick={() => run(id, "confirm")}>
          Confirm group and lock seats
        </button>
      )}
      {a.propose && (
        <Propose key={s.lines.map(remaining).join(",")} {...props} />
      )}
    </section>
  );
}
function Payments({ v, wallet, run }: Props) {
  const t = now();
  return (
    <section>
      <h2>Vendor payments</h2>
      <p>
        A majority of seats can stop a payment and start refunds. Money already
        paid to vendors cannot be recovered.
      </p>
      {!v.payments.length && <p>No payments proposed.</p>}
      {v.payments.map((p) => {
        const voted = v.votes.has(p.id);
        const a = actions(v.c, v.s, wallet, v.person, t, p, voted);
        const more = Math.max(0, Math.floor(v.s.seats / 2) + 1 - p.objections);
        const left = p.execute_after - t;
        return (
          <article key={p.id}>
            <h3>
              {categories[p.category]} · {money(p.amount, v.d)}{" "}
              <bdi>{v.symbol}</bdi> ·{" "}
              <span className={["waiting", "", "s3"][p.status]}>
                {["Pending", "Paid", "Cancelled"][p.status]}
              </span>
            </h3>
            <Address id={p.vendor} />
            <p>
              {p.objections} of {v.s.seats} objections{" "}
              {voted && "· You objected"} ·{" "}
              {p.status === 0
                ? left > 0n
                  ? more + " more to stop · " + duration(left) + " left"
                  : "Objections closed"
                : "Window closed"}
            </p>
            <small>Evidence SHA-256 · {hex(p.evidence_hash)}</small>
            {a.cancel && (
              <button onClick={() => run(v.id, "cancel_payment", u32(p.id))}>
                Cancel payment
              </button>
            )}
            {a.object && (
              <button
                onClick={() => run(v.id, "object", addr(wallet), u32(p.id))}
              >
                Object to payment
              </button>
            )}
            {a.execute && (
              <button onClick={() => run(v.id, "execute_payment", u32(p.id))}>
                Pay vendor
              </button>
            )}
          </article>
        );
      })}
    </section>
  );
}
export function VaultPage(props: Session & { id: string }) {
  const { wallet, id, revision } = props;
  const { value: v, state } = useRead(
    () => vault(id, wallet),
    id + wallet + revision,
    true,
  );
  if (!v) return state;
  const { s, c, d } = v;
  return (
    <>
      {state}
      {!v.listed && (
        <p className="warning" role="alert">
          Unlisted address. The Kloter factory has no record of this vault. Its
          figures cannot be trusted. Actions are disabled. Only the first 20
          payments are shown.
        </p>
      )}
      <h1>
        <bdi>{c.name}</bdi>
      </h1>
      <strong className={"s" + s.status}>{statuses[s.status]}</strong> ·{" "}
      {s.seats} seats locked · {s.fully_paid} fully paid · {s.attestations}{" "}
      departure votes
      <p>{deadline(c, s, now(), v.payments)}</p>
      <Funds v={v} />
      <h2>Group budget</h2>
      <p>
        {money(c.price, d)} <bdi>{v.symbol}</bdi> per seat, including{" "}
        {money(c.operator_fee, d)} operator fee · {c.min_seats}–{c.max_seats}{" "}
        seats · {duration(c.objection_period)} to object
      </p>
      <Table
        heads={[
          "Category",
          "Vendor",
          "Per seat",
          "Group cap",
          "Paid",
          "Pending",
          "Remaining",
        ]}
      >
        {s.lines.map((l, i) => (
          <tr key={l.category}>
            <th>{categories[l.category]}</th>
            <td>
              <Address id={l.vendor} compact />
            </td>
            {[
              c.budget[i].cap_per_seat,
              l.cap_total,
              l.paid,
              l.pending,
              remaining(l),
            ].map((n, j) => (
              <td key={j}>{money(n, d)}</td>
            ))}
          </tr>
        ))}
      </Table>
      <p>
        Each category has one fixed vendor. Check the vendor and token addresses
        before paying.
      </p>
      <dl>
        {Object.entries({
          Token: c.token,
          Operator: c.operator,
          Vault: id,
        }).map(([label, address]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>
              <Address id={address} />
            </dd>
          </div>
        ))}
      </dl>
      <fieldset disabled={props.busy || !v.listed || !!state}>
        {v.listed && <Controls {...props} v={v} />}
        <Payments {...props} v={v} />
      </fieldset>
    </>
  );
}
