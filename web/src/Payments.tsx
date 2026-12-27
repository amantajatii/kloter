import { u32, type Vault } from "./chain";
import { actions, categories, paymentMessage, money } from "./domain";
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
  const ordered = [...v.payments].sort(
    (a, b) => a.status - b.status || b.id - a.id,
  );
  return (
    <section className="block">
      <h2>Payments to vendors</h2>
      <ul className="payments">
        {ordered.map((p) => {
          const a = actions(v.c, v.s, account, v.person, t, p);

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
              {p.status === 0 && (
                <p>{paymentMessage(p, v.c.settle_deadline, t)}</p>
              )}
              <div className="actions">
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
                    question="Cancelling this payment leaves group objections in place."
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
