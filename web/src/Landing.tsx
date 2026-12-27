import { useEffect, useRef } from "react";
import { CostIcon, FEE_ICON } from "./CostIcon";
import { Drum } from "./Drum";
import { LetterField } from "./LetterField";
import { LOGO } from "./logo";
import { glideTo, toTop, useLandingMotion } from "./motion";
import { PhotoDots } from "./PhotoDots";
import { Review } from "./Review";
import { ArrowIcon, ExternalIcon } from "./shared";
import { Window } from "./Window";

const SOURCES = {
  police:
    "https://rmol.id/read/2026/07/07/713614/kerugian-tembus-rp116-7-miliar-satgas-haji-polri-jerat-32-tersangka-dari-64-laporan",
  regulation: "https://peraturan.go.id/id/pp-no-38-tahun-2021",
  code: "https://github.com/amantajatii/kloter",
};
type Cell =
  | { kind: "step"; title: string; text: string }
  | { kind: "fact"; value: string; text: string; icon: number | "vote" }
  | { kind: "photo"; photo: string; title: string; text: string };

const CELLS: Cell[] = [
  {
    kind: "step",
    title: "Pay into your own group",
    text: "The price, the vendors and the most each one can receive are fixed before anyone pays. Until the trip is confirmed, you can take everything back.",
  },
  {
    kind: "photo",
    photo: "flight",
    title: "Flights",
    text: "Only the airline named at the start.",
  },
  {
    kind: "fact",
    value: "100%",
    text: "back until the trip is confirmed",
    icon: 5,
  },
  {
    kind: "photo",
    photo: "hotel",
    title: "Stays in Makkah",
    text: "Never more than the limit for each pilgrim.",
  },
  {
    kind: "fact",
    value: "1 vote",
    text: "per seat against all spending",
    icon: "vote",
  },
  {
    kind: "step",
    title: "Check every payment",
    text: "The operator has to ask before paying a vendor. You get time to look at it. If more than half the group objects, all spending stops.",
  },
  {
    kind: "step",
    title: "Travel, or get the rest back",
    text: "When most seats confirm departure, the operator gets only its fee. Pilgrims get the unspent budget back.",
  },
  {
    kind: "photo",
    photo: "courtyard",
    title: "Guides in Medina",
    text: "Paid for this group, from this group's money.",
  },
  {
    kind: "fact",
    value: "Fee only",
    text: "for the operator after departure",
    icon: FEE_ICON,
  },
];

const RULES = [
  {
    question: "Is pilgrims' money kept apart?",
    law: "Yes, from the operator's other business",
    kloter: "Yes, and each departure has its own vault",
  },
  {
    question: "When can money leave?",
    law: "Not specified",
    kloter: "After pilgrims have had time to object",
  },
  {
    question: "Can pilgrims get it back themselves?",
    law: "Not specified",
    kloter: "Yes, whatever has not been paid to a vendor",
  },
];

function BentoCell({ cell }: { cell: Cell }) {
  if (cell.kind === "step")
    return (
      <li className="step">
        <h3>{cell.title}</h3>
        <p>{cell.text}</p>
      </li>
    );
  if (cell.kind === "fact")
    return (
      <li className="fact">
        <p className="fact-value">{cell.value}</p>
        <p>{cell.text}</p>
        <span className="bracket">
          <CostIcon category={cell.icon} />
        </span>
      </li>
    );
  const src = `/photos/${cell.photo}.webp`;
  return (
    <li className="picture">
      <img src={src} alt="" loading="lazy" width="800" height="1067" />
      <PhotoDots
        src={src}
        range={cell.photo === "courtyard" ? [0.91, 0.52] : undefined}
        pitch={7}
        every={7000}
      />
      <div>
        <h3>{cell.title}</h3>
        <p>{cell.text}</p>
      </div>
    </li>
  );
}

function RuleCard({ side }: { side: "law" | "kloter" }) {
  return (
    <article className={"rule-card " + side}>
      <h3>{side === "law" ? "Regulation 38/2021" : "Kloter"}</h3>
      <dl>
        {RULES.map((rule) => (
          <div key={rule.question}>
            <dt>{rule.question}</dt>
            <dd>{rule[side]}</dd>
          </div>
        ))}
      </dl>
    </article>
  );
}

export function Landing({ section }: { section?: string }) {
  const page = useRef<HTMLDivElement>(null);
  useLandingMotion(page);
  useEffect(() => {
    const target = section && document.getElementById(section);
    if (target) glideTo(target);
  }, [section]);
  return (
    <div className="landing" ref={page}>
      <section className="hero">
        <div className="hatch" aria-hidden="true" />
        <div className="hero-copy">
          <h1>
            <span className="line">Umrah money</span>{" "}
            <span className="line">in plain sight</span>
          </h1>
          <div className="hero-side">
            <p>
              Kloter keeps each group's money in its own vault. Pilgrims see
              every payment before it is made, and can stop it together.
            </p>
            <div className="hero-actions">
              <a className="button" href="#/app">
                <Drum>Try it now</Drum>
                <ArrowIcon direction="right" />
              </a>
              <a className="button ghost" href="#/how">
                <Drum>See how it works</Drum>
              </a>
            </div>
          </div>
        </div>
        <div className="hatch" aria-hidden="true" />
        <div className="hero-stage">
          <PhotoDots
            src="/photos/medina-small.webp"
            focus={[0.5, 0.55]}
            range={[0.66, 0.97]}
            every={9000}
          />
          <Window />
        </div>
      </section>

      <section className="arrive">
        <div className="arrive-photo">
          <img
            srcSet="/photos/kaaba-small.webp 1400w, /photos/kaaba.webp 3200w"
            sizes="100vw"
            src="/photos/kaaba.webp"
            width="3200"
            height="2400"
            alt="Pilgrims around the Kaaba in the Grand Mosque of Makkah"
          />
          <PhotoDots range={[0.76, 0.16]} src="/photos/kaaba-small.webp" />
          <p className="arrive-line">One day you will stand here.</p>
        </div>
        <div className="arrive-slot" aria-hidden="true" />
        <div className="losses">
          <h2>People pay for umrah months ahead. Some never leave.</h2>
          <p className="number">
            <span data-count="3550">3,550</span>
          </p>
          <p>people in Indonesia paid and did not depart</p>
          <p className="number">
            Rp<span data-count="116.7">116.7</span> billion
          </p>
          <p>was lost</p>
          <p className="source">
            Cases handled by the national police task force for hajj and umrah,{" "}
            <a href={SOURCES.police} target="_blank" rel="noreferrer">
              reported in July 2026
              <ExternalIcon />
            </a>
            . The report does not separate hajj from umrah.
          </p>
        </div>
      </section>

      <section className="try">
        <LetterField />
        <div className="try-text">
          <h2>Would you let this payment through?</h2>
          <p>
            Five pilgrims have paid for their seats. The operator wants to pay a
            hotel. Three objections stop all spending.
          </p>
        </div>
        <Review />
      </section>

      <section className="how" id="how">
        <h2>
          Your group stays in charge until you travel.{" "}
          <span>Money only goes where the group agreed.</span>
        </h2>
        <ul className="bento">
          {CELLS.map((cell) => (
            <BentoCell
              key={cell.kind === "fact" ? cell.value : cell.title}
              cell={cell}
            />
          ))}
        </ul>
      </section>

      <section className="rules">
        <div className="rules-text">
          <h2>What the law leaves open</h2>
          <p>
            Indonesia already requires a separate bank account for umrah
            payments.{" "}
            <a href={SOURCES.regulation} target="_blank" rel="noreferrer">
              Regulation 38/2021
              <ExternalIcon />
            </a>{" "}
            does not say how the money may leave it. Kloter shows what those
            rules could look like.
          </p>
        </div>
        <RuleCard side="law" />
        <RuleCard side="kloter" />
      </section>

      <section className="closing">
        <div className="closing-text">
          <h2>Run a whole trip in two minutes</h2>
          <p>
            A practice account comes with test money. Start a group, pay for a
            seat, object to spending and take your refund.
          </p>
          <a className="button" href="#/new">
            <Drum>Start a practice group</Drum>
            <ArrowIcon direction="right" />
          </a>
        </div>
        <PhotoDots
          src="/photos/medina-small.webp"
          range={[0.66, 0.97]}
          focus={[0.5, 0.4]}
          pitch={7}
          every={8000}
        />
      </section>
    </div>
  );
}

export function Footer() {
  return (
    <footer className="site-footer">
      <div className="foot">
        <div className="foot-about">
          <a href="#/" className="brand">
            <svg viewBox="0 0 32 32" aria-hidden="true">
              <path d={LOGO} fill="currentColor" />
            </svg>
            Kloter
          </a>
          <p>Umrah group money that pilgrims can check and stop.</p>
        </div>
        <nav aria-labelledby="foot-app">
          <h2 id="foot-app">App</h2>
          <a href="#/app">Groups</a>
          <a href="#/new">Start a group</a>
          <a href="#/how">How it works</a>
        </nav>
        <nav aria-labelledby="foot-sources">
          <h2 id="foot-sources">Sources</h2>
          <a href={SOURCES.code} target="_blank" rel="noreferrer">
            Code on GitHub
          </a>
          <a href={SOURCES.regulation} target="_blank" rel="noreferrer">
            Regulation 38/2021
          </a>
          <a href="https://unsplash.com" target="_blank" rel="noreferrer">
            Photos from Unsplash
          </a>
        </nav>
      </div>
      <div className="foot-end">
        <p>
          This is a test version. It has not been audited and the money is not
          real. It does not replace the bank account that Indonesian regulation
          PP 38/2021 requires.
        </p>
        <button type="button" className="to-top" onClick={toTop}>
          Back to top
          <ArrowIcon direction="up" />
        </button>
      </div>
    </footer>
  );
}
