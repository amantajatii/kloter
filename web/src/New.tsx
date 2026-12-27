import { useRef, useState } from "react";
import { StrKey } from "@stellar/stellar-sdk";
import { encode, factory, token } from "./chain";
import { validate } from "./domain";
import {
  exampleDraft,
  firstProblem,
  stepErrors,
  STEPS,
  toConfig,
  type Draft,
} from "./draft";
import { DotMatrix, type DotOptions } from "./DotMatrix";
import { useStepMotion } from "./motion";
import { ArrowIcon, useClock, useRead, type Session } from "./shared";
import { STEP_VIEWS } from "./steps";

const LAST = STEPS.length - 1;
/** One picture for each step. */
const SCENES: DotOptions[] = [
  { src: "/photos/kaaba-small.webp", range: [0.76, 0.16] },
  { src: "/photos/flight.webp" },
  { src: "/photos/hotel.webp" },
  { src: "/photos/courtyard.webp", range: [0.91, 0.52] },
  { src: "/photos/medina-small.webp", range: [0.66, 0.97], focus: [0.5, 0.4] },
];

export function New({ account, busy, run, signIn }: Session) {
  const [draft, setDraft] = useState(exampleDraft);
  const [step, setStep] = useState(0);
  const [reached, reach] = useState(0);
  const [checked, check] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useStepMotion(panel, step, heading);

  const time = useClock();
  const tokenId = draft.token.trim();
  const asset = useRead(
    () =>
      StrKey.isValidContract(tokenId) ? token(tokenId) : Promise.resolve(null),
    tokenId,
  );
  const d = asset.value?.d ?? 7;
  const symbol = asset.value?.symbol ?? "";
  const config = toConfig(draft, account, d);
  const problems = validate(config, time);
  if (!asset.value && !problems.token)
    problems.token = asset.error || "Checking token details.";
  const errors = checked ? stepErrors(step, problems, draft) : {};
  const View = STEP_VIEWS[step];
  const { title, hint } = STEPS[step];

  function go(to: number) {
    const broken = firstProblem(problems, draft);
    const blocked = to >= step && broken >= 0 && broken < to;
    const target = blocked ? broken : to;
    check(blocked);
    setStep(target);
    reach((furthest) => Math.max(furthest, target));
  }

  function next() {
    if (step < LAST) return go(step + 1);
    if (firstProblem(problems, draft) >= 0) return go(LAST);
    if (!account) return signIn();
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
      <ol className="steps" aria-label="Steps">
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
                <span className="step-label">{item.label}</span>
                {answer && <span className="step-answer">{answer}</span>}
              </button>
            </li>
          );
        })}
      </ol>

      <div className="stage" ref={panel}>
        <div className="lead">
          <DotMatrix {...SCENES[step]} pitch={9} every={9000} />
          <div className="lead-text">
            <h1 ref={heading} tabIndex={-1}>
              {title}
            </h1>
            <p>{hint}</p>
          </div>
        </div>
        <div className="stage-scroll" key={step}>
          <fieldset className="stage-body" disabled={busy}>
            <legend className="sr">{title}</legend>
            <View
              draft={draft}
              config={config}
              symbol={symbol}
              d={d}
              errors={errors}
              tokenError={asset.error}
              retryToken={asset.retry}
              edit={(patch: Partial<Draft>) => setDraft({ ...draft, ...patch })}
            />
          </fieldset>
        </div>
      </div>

      <div className="stage-foot">
        <a href="#/app">
          Leave<span className="leave-detail"> without saving</span>
        </a>
        <p>
          {step === LAST && config.price > 0n ? (
            <>{config.max_seats} seats maximum. All money is test money.</>
          ) : (
            <>
              <strong>Practice mode.</strong> Check the details before creating
              your group. All money is test money.
            </>
          )}
        </p>
        {step > 0 && (
          <button
            type="button"
            className="back-step"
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
          <ArrowIcon direction="right" />
        </button>
      </div>
    </form>
  );
}
