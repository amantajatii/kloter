import { useState, type ReactNode } from "react";
import { nativeToScVal } from "@stellar/stellar-sdk";
import { addr, amount, u32, type Vault } from "./chain";
import {
  actions,
  categories,
  duration,
  majority,
  money,
  now,
  parse,
  remaining,
} from "./domain";
import { Confirm, type Session } from "./shared";

type Props = Session & { v: Vault };

function Deposit({ v, account, busy, run }: Props) {
  const { c, d, symbol, id } = v;
  const due = c.price - (v.person?.deposited ?? 0n);
  const [input, edit] = useState(() => money(due, d).replaceAll(",", ""));
  const n = parse(input.trim(), d);
  const valid = n !== null && n > 0n && n <= due;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (valid)
          run(
            "Your deposit is in the vault.",
            id,
            "deposit",
            addr(account),
            amount(n),
          );
      }}
    >
      <label>
        Amount in {symbol}
        <input
          inputMode="decimal"
          value={input}
          aria-invalid={!valid}
          aria-describedby="deposit-help"
          onChange={(e) => edit(e.target.value)}
        />
      </label>
      <p id="deposit-help" className={valid ? "help" : "help bad"}>
        {valid
          ? "Pay the full seat, or a part now and the rest later."
          : `Enter an amount up to ${money(due, d)}.`}
      </p>
      <button className="primary" disabled={busy || !valid}>
        {n === due ? "Pay for my seat" : "Pay this part"}
      </button>
    </form>
  );
}

async function fingerprint(source: File | string): Promise<Uint8Array> {
  const bytes =
    typeof source === "string"
      ? new TextEncoder().encode(source)
      : await source.arrayBuffer();
  return new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
}

function Propose({ v, busy, run }: Props) {
  const { d, symbol, id, c } = v;
  const lines = v.s.lines.filter((l) => remaining(l) > 0n);
  const [category, choose] = useState(lines[0].category);
  const [input, edit] = useState("");
  const [reference, refer] = useState("");
  const [file, attach] = useState<File>();
  const [problem, fail] = useState("");
  const line = lines.find((l) => l.category === category) ?? lines[0];
  const n = parse(input.trim(), d);
  const max = remaining(line);
  const tooMuch = n !== null && n > max;

  async function propose() {
    if (!n || tooMuch) return fail(`Enter an amount up to ${money(max, d)}.`);
    if (!file && !reference.trim())
      return fail("Add the invoice file or its number.");
    try {
      const hash = await fingerprint(file ?? reference.trim());
      fail("");
      run(
        `Pilgrims now have ${duration(c.objection_period)} to object.`,
        id,
        "propose_payment",
        u32(line.category),
        amount(n),
        nativeToScVal(hash),
      );
    } catch {
      fail("This file could not be read. Choose another one.");
    }
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void propose();
      }}
    >
      <label>
        Pay for
        <select
          value={line.category}
          onChange={(e) => choose(Number(e.target.value))}
        >
          {lines.map((l) => (
            <option key={l.category} value={l.category}>
              {categories[l.category]}, {money(remaining(l), d)} left
            </option>
          ))}
        </select>
      </label>
      <label>
        Amount in {symbol}
        <input
          inputMode="decimal"
          value={input}
          onChange={(e) => edit(e.target.value)}
        />
      </label>
      <label>
        Invoice number
        <input value={reference} onChange={(e) => refer(e.target.value)} />
      </label>
      <label>
        Or the invoice file
        <input type="file" onChange={(e) => attach(e.target.files?.[0])} />
      </label>
      <p className="help">
        Only a fingerprint of the invoice is recorded. The file stays with you.
      </p>
      {problem && (
        <p className="help bad" role="alert">
          {problem}
        </p>
      )}
      <button className="primary" disabled={busy}>
        Ask pilgrims to review
      </button>
    </form>
  );
}

function PilgrimPart(props: Props) {
  const { v, account, busy, run } = props;
  const { c, s, d, symbol, id, person: p } = v;
  const a = actions(c, s, account, p, now());
  if (!p) return null;
  const paid = money(p.deposited, d);
  const price = money(c.price, d);
  let text: ReactNode = null;
  if (p.refunded) text = "You have taken your refund.";
  else if (a.claim) text = "Your share of the remaining money is ready.";
  else if (p.seated && s.status === 1)
    text = p.attested
      ? "You confirmed that you departed."
      : "Your seat is confirmed. Check each payment below and object if something looks wrong.";
  else if (p.seated && s.status === 2) text = "Your trip is complete.";
  else if (p.deposited === c.price)
    text = "You have paid in full. Wait for the operator to confirm the trip.";
  else if (p.deposited > 0n)
    text = (
      <>
        You have paid {paid} of {price} <bdi>{symbol}</bdi>.
      </>
    );
  else if (a.deposit)
    text = (
      <>
        A seat costs {price} <bdi>{symbol}</bdi>. You can take it all back until
        the trip is confirmed.
      </>
    );
  else if (s.status === 0 && s.fully_paid >= c.max_seats)
    text = "All seats in this group are taken.";
  else if (account !== c.operator)
    text = "You are not in this group. You can still see everything here.";
  if (!text && !a.withdraw) return null;
  return (
    <>
      {text && <p>{text}</p>}
      {a.deposit && <Deposit key={String(p.deposited)} {...props} />}
      {a.claim && (
        <button
          type="button"
          className="primary"
          disabled={busy}
          onClick={() =>
            run("Your refund has been sent.", id, "claim_refund", addr(account))
          }
        >
          Take my refund
        </button>
      )}
      {a.withdraw && (
        <Confirm
          label="Take my deposit back"
          tone={a.deposit || s.status === 0 ? "quiet" : "primary"}
          busy={busy}
          question={`You get ${paid} ${symbol} back and give up your place.`}
          onConfirm={() =>
            run(
              "Your deposit has been sent back.",
              id,
              "withdraw",
              addr(account),
            )
          }
        />
      )}
      {a.attest && (
        <div className="split">
          <p>
            Already travelled? {s.attestations} of {majority(s.seats)}{" "}
            confirmations needed.
          </p>
          <Confirm
            label="I have departed"
            tone="quiet"
            busy={busy}
            question="Only confirm after you have left. Once most pilgrims confirm, all remaining money goes to the operator, including unspent budget."
            onConfirm={() =>
              run(
                "Your departure is recorded.",
                id,
                "attest_departure",
                addr(account),
              )
            }
          />
        </div>
      )}
    </>
  );
}

function OperatorPart(props: Props) {
  const { v, account, busy, run } = props;
  const { c, s, id } = v;
  const a = actions(c, s, account, v.person, now());
  const missing = c.min_seats - s.fully_paid;
  return (
    <div className="split">
      <h3>You run this group</h3>
      {s.status === 0 && missing > 0 && (
        <p>
          {missing} more {missing === 1 ? "pilgrim" : "pilgrims"} must pay in
          full before you can confirm the trip.
        </p>
      )}
      {a.confirm && (
        <Confirm
          label="Confirm the trip"
          busy={busy}
          question={`${s.fully_paid} paid ${s.fully_paid === 1 ? "seat is" : "seats are"} locked. Nobody else can join and these deposits can no longer be withdrawn.`}
          onConfirm={() => run("The trip is confirmed.", id, "confirm")}
        />
      )}
      {a.propose && <Propose key={s.payment_count} {...props} />}
      {s.status === 1 && !a.propose && !a.trigger && (
        <p>There is no budget or time left for new payments.</p>
      )}
      {s.status >= 2 && <p>There is nothing left for you to do.</p>}
    </div>
  );
}

export function NextStep(props: Props) {
  const { v, account, busy, run, signIn } = props;
  const { c, s } = v;
  const t = now();
  const canRefund =
    (s.status === 0 && t >= c.join_deadline) ||
    (s.status === 1 && t >= c.settle_deadline);
  return (
    <aside className="next" aria-labelledby="next-title">
      <h2 id="next-title">
        {account
          ? "Your next step"
          : s.status === 0
            ? "Join this group"
            : "Take part"}
      </h2>
      {!account && (
        <>
          <p>
            {s.status === 0
              ? `A seat costs ${money(c.price, v.d)} ${v.symbol}. Try it with a practice account. No real money is involved.`
              : "Sign in to see your seat, object to a payment or take a refund."}
          </p>
          <button type="button" className="primary" onClick={signIn}>
            {s.status === 0 ? "Join" : "Sign in"}
          </button>
        </>
      )}
      {account && <PilgrimPart {...props} />}
      {account === c.operator && <OperatorPart {...props} />}
      {account && canRefund && (
        <div className="split">
          <p>The deadline has passed.</p>
          <button
            type="button"
            className="primary"
            disabled={busy}
            onClick={() => run("Refunds have started.", v.id, "trigger_refund")}
          >
            Start refunds
          </button>
        </div>
      )}
    </aside>
  );
}
