import { addr, u32, type Vault } from "./chain";
import { actions, categories, paymentMessage, majority, money } from "./domain";
import { Address, Confirm, type Session } from "./shared";

const STATES = ["Waiting", "Paid", "Cancelled"];
const hex = (bytes: Uint8Array) =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

export function Payments({
  v,
  account,
  busy,
  run,
  time: t,
}: Session & { v: Vault; time: bigint }) {
  const needed = majority(v.s.seats);
  const ordered = [...v.payments].sort(
    (a, b) => a.status - b.status || b.id - a.id,
  );
  return (
    <section className="block">
      <h2>Payments to vendors</h2>
      <ul className="payments">
        {ordered.map((p) => {
          const voted = v.votes.has(p.id);
          const a = actions(v.c, v.s, account, v.person, t, p, voted);

          return (
            <li key={p.id}>
              <div className="payment-head">
                <strong>
                  {money(p.amount, v.d)} <bdi>{v.symbol}</bdi> for{" "}
                  {categories[p.category].toLowerCase()}
                </strong>
                <span className={"pay p" + p.status}>
                  {p.status === 0 && t >= v.c.settle_deadline
                    ? "Expired"
                    : STATES[p.status]}
                </span>
              </div>
              {p.status === 0 ? (
                <p>
                  {paymentMessage(p, v.c.settle_deadline, t)}{" "}
                  {t < p.execute_after && (
                    <>
                      {p.objections} of {needed} objections needed to stop it.
                    </>
                  )}
                </p>
              ) : (
                <p>
                  {p.objections === 1
                    ? "1 pilgrim objected."
                    : `${p.objections} pilgrims objected.`}
                </p>
              )}
              {voted && <p>You objected to this payment.</p>}
              <div className="actions">
                {a.object && (
                  <Confirm
                    label="Object to this payment"
                    tone="danger"
                    busy={busy}
                    question={
                      p.objections + 1 >= needed
                        ? "Your objection reaches the majority. All spending stops for good and refunds start."
                        : "You cannot take an objection back."
                    }
                    onConfirm={() =>
                      run(
                        "Your objection is recorded.",
                        v.id,
                        "object",
                        addr(account),
                        u32(p.id),
                      )
                    }
                  />
                )}
                {a.execute && (
                  <button
                    type="button"
                    className="primary"
                    disabled={busy}
                    onClick={() =>
                      run(
                        "The vendor has been paid.",
                        v.id,
                        "execute_payment",
                        u32(p.id),
                      )
                    }
                  >
                    Pay the vendor
                  </button>
                )}
                {a.cancel && (
                  <Confirm
                    label="Cancel payment"
                    tone="quiet"
                    busy={busy}
                    question="The vendor will not be paid. You can propose it again."
                    onConfirm={() =>
                      run(
                        "The payment is cancelled.",
                        v.id,
                        "cancel_payment",
                        u32(p.id),
                      )
                    }
                  />
                )}
              </div>
              <details>
                <summary>Payment details</summary>
                <dl className="facts">
                  <div>
                    <dt>Vendor</dt>
                    <dd>
                      <Address id={p.vendor} full />
                    </dd>
                  </div>
                  <div>
                    <dt>Invoice fingerprint</dt>
                    <dd className="address">{hex(p.evidence_hash)}</dd>
                  </div>
                </dl>
              </details>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
