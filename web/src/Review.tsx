import { useRef, useState } from "react";
import { majority } from "./domain";
import { useVerdictMotion } from "./motion";

const PILGRIMS = ["Siti", "Budi", "Aminah", "Hasan", "Rina"];
const NEEDED = majority(PILGRIMS.length);

type Outcome = "waiting" | "stopped" | "paid";

/** A local model of the objection rule. Nothing here touches the network. */
export function Review() {
  const [objected, setObjected] = useState<string[]>([]);
  const [timeUp, finish] = useState(false);
  const outcome: Outcome =
    objected.length >= NEEDED ? "stopped" : timeUp ? "paid" : "waiting";
  const card = useRef<HTMLDivElement>(null);
  useVerdictMotion(card, outcome);
  const left = NEEDED - objected.length;
  const message = {
    waiting:
      objected.length === 0
        ? "The hotel is not paid yet. Tap a pilgrim to object."
        : `${left} more ${left === 1 ? "objection" : "objections"} and the payment stops.`,
    stopped:
      "Stopped. The hotel gets nothing and all 5 pilgrims can take their money back.",
    paid: "Nobody stopped it in time, so the hotel has been paid. That money cannot come back.",
  }[outcome];

  return (
    <div className={"review " + outcome} ref={card}>
      <p className="review-title">Hotel deposit</p>
      <p className="review-amount">2,000 XLM</p>
      <div className="coins" aria-hidden="true">
        {PILGRIMS.map((name) => (
          <span key={name} />
        ))}
      </div>
      <ul>
        {PILGRIMS.map((name) => {
          const on = objected.includes(name);
          return (
            <li key={name}>
              <button
                type="button"
                aria-pressed={on}
                disabled={outcome !== "waiting"}
                onClick={() =>
                  setObjected(
                    on
                      ? objected.filter((x) => x !== name)
                      : [...objected, name],
                  )
                }
              >
                {name}
                <span>
                  {outcome === "stopped"
                    ? "400 XLM back"
                    : on
                      ? "Objects"
                      : "Agrees"}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="review-meter" aria-hidden="true">
        {Array.from({ length: NEEDED }, (_, i) => (
          <span key={i} className={i < objected.length ? "on" : ""} />
        ))}
      </div>
      <p className="review-message" aria-live="polite">
        {message}
      </p>
      {outcome === "waiting" ? (
        <button type="button" className="quiet" onClick={() => finish(true)}>
          Let the time run out
        </button>
      ) : (
        <button
          type="button"
          className="quiet"
          onClick={() => {
            setObjected([]);
            finish(false);
          }}
        >
          Start over
        </button>
      )}
    </div>
  );
}
