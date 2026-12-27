import { CostIcon, FEE_ICON } from "./CostIcon";

const HELD = [
  { icon: 0, name: "Flights", amount: "2,000", state: "Paid", tone: "paid" },
  {
    icon: 1,
    name: "Hotel",
    amount: "2,000",
    state: "Open to objections",
    tone: "asked",
  },
  { icon: 6, name: "Visa", amount: "500", state: "In the vault", tone: "held" },
  {
    icon: FEE_ICON,
    name: "Operator",
    amount: "500",
    state: "Fee only",
    tone: "held",
  },
];
const PAYMENTS = [
  { name: "Airline, tickets", amount: "2,000", state: "Paid" },
  {
    name: "Hotel, first deposit",
    amount: "2,000",
    state: "2 of 3 group objections",
  },
];

/** A drawn example of a group page, matching the numbers used on this page. */
export function Window() {
  return (
    <figure className="window">
      <figcaption className="sr">
        Example of a group page. Five pilgrims paid 5,000 XLM. The airline has
        been paid 2,000, a hotel payment of 2,000 can still be stopped, and
        1,000 is in the vault.
      </figcaption>
      <div className="window-glass" aria-hidden="true">
        <div className="window-dots">
          <i />
          <i />
          <i />
        </div>
        <div className="sheet">
          <div className="sheet-bar">
            <span className="sheet-tile" />
            <span className="on">Family umrah</span>
            <span>Payments</span>
            <span>Pilgrims</span>
            <span className="sheet-mode">Example group</span>
          </div>
          <div className="sheet-top">
            <div>
              <p>Paid in by five pilgrims</p>
              <p className="sheet-total">
                <span data-count="5000">5,000</span> <small>XLM</small>
              </p>
            </div>
            <dl>
              <div>
                <dt>Paid to vendors</dt>
                <dd data-count="2000">2,000</dd>
              </div>
              <div>
                <dt>Can still be stopped</dt>
                <dd data-count="2000">2,000</dd>
              </div>
              <div>
                <dt>In the vault</dt>
                <dd data-count="1000">1,000</dd>
              </div>
            </dl>
          </div>
          <div className="sheet-columns">
            {HELD.map((part) => (
              <div key={part.name} className={part.tone}>
                <p>
                  <CostIcon category={part.icon} />
                  <strong>{part.name}</strong>
                  <span>{part.amount}</span>
                </p>
                <div className="sheet-fill" />
                <small>{part.state}</small>
              </div>
            ))}
          </div>
          <div className="sheet-rows">
            {PAYMENTS.map((payment) => (
              <p key={payment.name}>
                <strong>{payment.name}</strong>
                <span>{payment.amount} XLM</span>
                <span>{payment.state}</span>
              </p>
            ))}
          </div>
        </div>
      </div>
    </figure>
  );
}
