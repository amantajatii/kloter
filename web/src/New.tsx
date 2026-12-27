import { FlowGradient } from "./FlowGradient";
import { useRef, useState, type CSSProperties } from "react";
import { StrKey } from "@stellar/stellar-sdk";
import { encode, factory, token } from "./chain";
import { money, now, validate } from "./domain";
import {
  exampleDraft,
  firstProblem,
  stepErrors,
  STEPS,
  toConfig,
  type Draft,
} from "./draft";
import { useStepMotion } from "./motion";
import { useRead, type Session } from "./shared";
import { STEP_VIEWS } from "./steps";

const LAST = STEPS.length - 1;

export function New({ account, busy, run, signIn }: Session) {
  const [draft, setDraft] = useState(exampleDraft);
  const [step, setStep] = useState(0);
  const [reached, reach] = useState(0);
  const [checked, check] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useStepMotion(panel, step, heading);

  const asset = useRead(
    () =>
      StrKey.isValidContract(draft.token)
        ? token(draft.token)
        : Promise.resolve(null),
    draft.token,
  );
  const d = asset.value?.d ?? 7;
  const symbol = asset.value?.symbol ?? "";
  const config = toConfig(draft, account, d);
  const problems = validate(config, now());
  const errors = checked ? stepErrors(step, problems, draft) : {};
  const View = STEP_VIEWS[step];
  const { title, hint } = STEPS[step];

  function go(to: number) {
    check(false);
    setStep(to);
    reach((furthest) => Math.max(furthest, to));
  }

  function next() {
    if (Object.keys(stepErrors(step, problems, draft)).length)
      return check(true);
    if (step < LAST) return go(step + 1);
    if (!account) return signIn();
    // Dates can expire and the account can change while the form is open.
    const broken = firstProblem(problems, draft);
    if (broken >= 0) {
      go(broken);
      return check(true);
    }
    if (asset.value)
      run("Your group is ready.", factory, "create_departure", encode(config));
  }

  return (
    <form
      className="wizard"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        next();
      }}
    >
      <aside className="rail">
        <FlowGradient />
        <div className="rail-head">
          <h1 ref={heading} tabIndex={-1}>
            {title}
          </h1>
          <p>{hint}</p>
        </div>
        <ol
          style={{ "--done": step / LAST } as CSSProperties}
          aria-label="Steps"
        >
          {STEPS.map((item, i) => {
            const answer =
              i !== step && i <= reached ? item.answer(draft, symbol) : "";
            const state = i === step ? "current" : i < step ? "done" : "";
            return (
              <li key={item.label} className={state}>
                <button
                  type="button"
                  disabled={busy || i > reached}
                  aria-current={i === step ? "step" : undefined}
                  onClick={() => go(i)}
                >
                  <span className="dot" aria-hidden="true" />
                  <span className="rail-label">{item.label}</span>
                  {answer && <span className="rail-answer">{answer}</span>}
                </button>
              </li>
            );
          })}
        </ol>
        <a className="rail-exit" href="#/app">
          Leave without saving
        </a>
      </aside>

      <div className="stage" ref={panel}>
        <fieldset className="stage-body" disabled={busy} key={step}>
          <legend className="sr">{title}</legend>
          <View
            draft={draft}
            config={config}
            symbol={symbol}
            d={d}
            errors={errors}
            tokenError={asset.error}
            edit={(patch: Partial<Draft>) => setDraft({ ...draft, ...patch })}
          />
        </fieldset>
        <div className="stage-foot">
          {step > 0 && (
            <button
              type="button"
              className="quiet"
              disabled={busy}
              onClick={() => go(step - 1)}
            >
              Back
            </button>
          )}
          <button
            className="primary"
            disabled={busy || (step === LAST && !asset.value)}
          >
            {step < LAST
              ? "Next"
              : account
                ? "Create the group"
                : "Sign in to create"}
          </button>
          {step === 0 && (
            <p className="help">
              A working example is filled in. You can press Next all the way.
            </p>
          )}
          {step === LAST && config.price > 0n && (
            <p className="help">
              Up to {money(config.price * BigInt(config.max_seats || 0), d)}{" "}
              {symbol} in this vault.
            </p>
          )}
        </div>
      </div>
    </form>
  );
}
