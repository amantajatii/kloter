import { useState, type ReactNode } from "react";
import { nativeToScVal } from "@stellar/stellar-sdk";
import { addr, amount, u32, type Vault } from "./chain";
import {
  actions,
  claimAmount,
  when,
  categories,
  duration,
  majority,
  money,
  canJoin as joinable,
  parse,
  remaining,
} from "./domain";
import { TokenWarning, Confirm, type Session } from "./shared";

type Props = Session & {
  time: bigint;
  v: Vault;
  /** The amount being typed; kept here so signing in does not reset it. */
  typed: string | null;
  type: (amount: string | null) => void;
};

const PARTS = [
  ["Full seat", 1n],
  ["Half", 2n],
  ["A quarter", 4n],
] as const;

/** Works before signing in too: the button then opens the sign-in dialog. */
function Deposit({ v, account, busy, run, signIn, typed, type }: Props) {
  const { c, d, symbol, id } = v;
  const paid = v.person?.deposited ?? 0n;
  const due = c.price - paid;
  const plain = (amount: bigint) => money(amount, d).replaceAll(",", "");
  const input = typed ?? plain(due);
  const n = parse(input.trim(), d);
  const valid = n !== null && n > 0n && n <= due;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (busy || !valid) return;
        if (!account) return signIn();
        void run(
          `${money(n, d)} ${symbol} is in the vault.`,
          id,
          "deposit",
          addr(account),
          amount(n),
        ).then((success) => {
          if (success) type(null);
        });
      }}
    >
      <label>
        How much do you want to deposit?
        <span className="money-input">
          <input
            disabled={busy}
            inputMode="decimal"
            value={input}
            aria-invalid={!valid}
            aria-describedby="deposit-help"
            onChange={(e) => type(e.target.value)}
          />
          <bdi>{symbol}</bdi>
        </span>
      </label>
      <TokenWarning id={c.token} />
      <div className="parts" role="group" aria-label="Quick amounts">
        {PARTS.map(([name, divisor]) => {
          const value = due / divisor;
          return (
            <button
              key={name}
              type="button"
              disabled={busy || value === 0n}
              aria-pressed={n === value}
              onClick={() => type(plain(value))}
            >
              {name === "Full seat" && paid > 0n ? "All that is left" : name}
            </button>
          );
        })}
      </div>
      <button className="primary" disabled={busy || !valid}>
        {busy ? (
          "Please wait…"
        ) : valid ? (
          <>
            Deposit {money(n, d)} <bdi>{symbol}</bdi>
          </>
        ) : (
          "Enter an amount"
        )}
      </button>
      <p id="deposit-help" className={valid ? "help" : "help bad"}>
        {!valid
          ? `Enter an amount up to ${money(due, d)}.`
          : n === due
            ? "This pays for your seat in full."
            : `${money(due - n, d)} ${symbol} left to pay after this. You get a seat once it is paid in full.`}
      </p>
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
        `This payment must wait ${duration(c.objection_period)}.`,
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
  const a = actions(c, s, account, p, props.time);
  if (!p) return null;
  const paid = money(p.deposited, d);
  const price = money(c.price, d);
  let text: ReactNode = null;
  const amount = claimAmount(s);
  if (p.refunded) text = "Your claim is complete.";
  else if (a.claim && amount !== null)
    text = (
      <>
        Your share is {money(amount, d)} <bdi>{symbol}</bdi>.
        {amount === 0n &&
          " Recording this claim gives up your chance at the remainder. Only the last seat receives it."}
      </>
    );
  else if (p.seated && s.status >= 2) text = "There is no money left to claim.";
  else if (p.seated && s.status === 1)
    text = p.attested
      ? "You confirmed that you departed."
      : "Your seat is confirmed. Check how the group spends your money.";
  else if (
    a.withdraw &&
    ((s.status === 3 && s.seats === 0) ||
      (s.status === 0 && props.time >= c.join_deadline))
  )
    text = "Joining closed without a confirmed trip. Take back your deposit.";
  else if (p.deposited === c.price)
    text = "You have paid in full. Wait for the operator to confirm the trip.";
  else if (p.deposited > 0n)
    text = (
      <>
        You have paid {paid} of {price} <bdi>{symbol}</bdi>.
      </>
    );
  else if (a.deposit) text = "You have not paid yet.";
  else if (s.status === 0 && s.fully_paid >= c.max_seats)
    text = "All seats in this group are taken.";
  else if (account !== c.operator)
    text = "You are not in this group. You can still see everything here.";
  if (!text && !a.withdraw) return null;
  return (
    <>
      {text && <p>{text}</p>}
      {a.deposit && <Deposit {...props} />}
      {a.claim && (
        <button
          type="button"
          className="primary"
          disabled={busy}
          onClick={() =>
            run(
              amount === 0n
                ? "Your claim is recorded."
                : "Your refund has been sent.",
              id,
              "claim_refund",
              addr(account),
            )
          }
        >
          {amount === 0n
            ? "Record zero share"
            : s.status === 2
              ? "Claim my share"
              : "Take my refund"}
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
      {p.seated &&
        s.status === 1 &&
        !p.attested &&
        props.time < c.departs_at && (
          <p>You can confirm departure from {when(c.departs_at)}.</p>
        )}
      {a.attest && (
        <div className="split">
          <p>
            Already travelled? {s.attestations} of {majority(s.seats)}{" "}
            {s.seats === 1 ? "confirmation" : "confirmations"} needed.
          </p>
          <Confirm
            label="I have departed"
            tone="quiet"
            busy={busy}
            question="Only confirm after you have left. Once most pilgrims confirm, the operator gets only the agreed fee. Unspent budget goes back to the pilgrims."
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

function Objections({ v, account, busy, run, time }: Props) {
  const { s, c, person, id } = v;
  const needed = majority(s.seats);
  const a = actions(c, s, account, person, time);
  return (
    <div className="split">
      <h3>
        {s.objections} of {needed} {needed === 1 ? "objection" : "objections"}
      </h3>
      <span className="seatbar" aria-hidden="true">
        <span style={{ width: (100 * s.objections) / needed + "%" }} />
      </span>
      <p>
        One objection covers all further spending. A majority stops it for good
        and starts refunds.
      </p>
      {a.object && (
        <Confirm
          label="Object to further spending"
          tone="danger"
          busy={busy}
          question={
            s.objections + 1 >= needed
              ? "Your vote makes a majority. All spending stops for good and refunds start."
              : "You can take your objection back until a majority objects."
          }
          onConfirm={() =>
            run("Your objection is recorded.", id, "object", addr(account))
          }
        />
      )}
      {a.withdrawObjection && (
        <button
          type="button"
          className="quiet"
          disabled={busy}
          onClick={() =>
            run(
              "Your objection has been withdrawn.",
              id,
              "withdraw_objection",
              addr(account),
            )
          }
        >
          Take back my objection
        </button>
      )}
    </div>
  );
}
function OperatorPart(props: Props) {
  const { v, account, busy, run } = props;
  const { c, s, id } = v;
  const a = actions(c, s, account, v.person, props.time);
  const missing = c.min_seats - s.fully_paid;
  return (
    <div className="split">
      <h3>You run this group</h3>
      {s.status === 0 && !a.trigger && missing > 0 && (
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
    </div>
  );
}

export function NextStep(input: Session & { v: Vault; time: bigint }) {
  const [typed, type] = useState<string | null>(null);
  const props = { ...input, typed, type };
  const { v, account, busy, run, signIn } = props;
  const { c, s, d, symbol } = v;
  const t = input.time;
  const canJoin = joinable(c, s, t);
  const canRefund =
    (s.status === 0 && t >= c.join_deadline) ||
    (s.status === 1 && t >= c.settle_deadline);
  return (
    <aside className="next" aria-labelledby="next-title">
      <h2 id="next-title">
        {account ? "Your next step" : canJoin ? "Join this group" : "Take part"}
      </h2>
      {canJoin && (
        <p className="seat-price">
          {money(c.price, d)} <bdi>{symbol}</bdi>
          <span>for one seat</span>
        </p>
      )}
      {!account && canJoin && <Deposit {...props} />}
      {!account && !canJoin && (
        <>
          <p>
            {s.status === 1
              ? "Sign in to see your seat and object to further spending."
              : "Sign in to see your seat and take back what is yours."}
          </p>
          <button type="button" className="primary" onClick={signIn}>
            Sign in
          </button>
        </>
      )}
      {account && <PilgrimPart {...props} />}
      {s.status === 1 && <Objections {...props} />}
      {account === c.operator && s.status < 2 && <OperatorPart {...props} />}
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
      {canJoin && (
        <p className="assurance">
          You can take all of it back until the operator confirms the trip.
        </p>
      )}
    </aside>
  );
}
