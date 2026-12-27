import { useEffect, useRef } from "react";
import { glideTo, useLandingMotion } from "./motion";
import { Review } from "./Review";
import { ArrowIcon, ExternalIcon } from "./shared";

const SOURCES = {
  police:
    "https://rmol.id/read/2026/07/07/713614/kerugian-tembus-rp116-7-miliar-satgas-haji-polri-jerat-32-tersangka-dari-64-laporan",
  regulation: "https://peraturan.go.id/id/pp-no-38-tahun-2021",
  code: "https://github.com/amantajatii/kloter",
};
const STEPS = [
  {
    title: "Pay into your own group",
    text: "The price, the vendors and the most each one can receive are fixed before anyone pays. Until the trip is confirmed, you can take everything back.",
  },
  {
    title: "Check every payment",
    text: "The operator has to ask before paying a vendor. You get time to look at it. If more than half the group objects, all spending stops.",
  },
  {
    title: "Travel, or get the rest back",
    text: "The operator is paid last, after most of the group says it has departed. If the date passes first, the money left is shared back.",
  },
];

const COSTS = [
  {
    photo: "flight",
    title: "Flights",
    text: "Only the airline named at the start.",
  },
  {
    photo: "hotel",
    title: "Stays in Makkah",
    text: "Never more than the limit for each pilgrim.",
  },
  {
    photo: "courtyard",
    title: "Guides in Medina",
    text: "Paid for this group, from this group's money.",
  },
  {
    photo: "doorway",
    title: "Everyone's say",
    text: "One paid seat, one vote on every payment.",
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
        <div className="hero-photo">
          <img
            srcSet="/photos/kaaba-small.webp 1400w, /photos/kaaba.webp 3200w"
            sizes="100vw"
            src="/photos/kaaba.webp"
            width="3200"
            height="2400"
            fetchPriority="high"
            alt="Pilgrims around the Kaaba in the Grand Mosque of Makkah"
          />
        </div>
        <div className="opening">
          <p className="opening-line">One day you will stand here.</p>
          <p className="opening-note">
            Until then, know exactly where your umrah money is.
          </p>
          <a className="button" href="#/app">
            Try Kloter
          </a>
        </div>
        <div className="hero-copy">
          <h1>
            <span className="line">
              <span className="left">Umrah</span>{" "}
              <img
                srcSet="/photos/kaaba-small.webp 1400w, /photos/kaaba.webp 3200w"
                sizes="100vw"
                src="/photos/kaaba.webp"
                width="1600"
                height="1200"
                alt=""
              />{" "}
              <span className="right">money</span>
            </span>{" "}
            <span className="line">in plain sight</span>
          </h1>
          <p>
            Kloter keeps each group's money in its own vault. Pilgrims see every
            payment before it is made, and can stop it together.
          </p>
          <div className="hero-actions">
            <a className="button" href="#/app">
              Try it now
            </a>
            <a className="arrow-link" href="#/how">
              See how it works
              <ArrowIcon direction="down" />
            </a>
          </div>
        </div>
      </section>

      <section className="figures" aria-label="How many people lose out">
        <div className="figure">
          <h2>People pay for umrah months ahead. Some never leave.</h2>
          <p className="number">
            <span data-count="3550">3,550</span>
          </p>
          <p>people in Indonesia paid and did not depart</p>
        </div>
        <div className="figure second">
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
        <div>
          <h2>Would you let this payment through?</h2>
          <p>
            Five pilgrims have paid for their seats. The operator wants to pay a
            hotel. It takes three of them to stop it.
          </p>
        </div>
        <Review />
      </section>

      <section className="how" id="how">
        <h2>Your group stays in charge until you travel</h2>
        <ol>
          {STEPS.map((step) => (
            <li key={step.title}>
              <div>
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="costs">
        <h2>Money goes where the group agreed</h2>
        <ul className="track">
          {COSTS.map((cost) => (
            <li key={cost.photo}>
              <div className="frame">
                <img
                  src={`/photos/${cost.photo}.webp`}
                  alt=""
                  loading="lazy"
                  width="800"
                  height="1067"
                />
              </div>
              <h3>{cost.title}</h3>
              <p>{cost.text}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="rules">
        <h2>What the law leaves open</h2>
        <p>
          Indonesia already requires a separate bank account for umrah payments.{" "}
          <a href={SOURCES.regulation} target="_blank" rel="noreferrer">
            Regulation 38/2021
            <ExternalIcon />
          </a>{" "}
          does not say how the money may leave it. Kloter shows what those rules
          could look like.
        </p>
        <table>
          <thead>
            <tr>
              <td />
              <th scope="col">Regulation 38/2021</th>
              <th scope="col">Kloter</th>
            </tr>
          </thead>
          <tbody>
            {RULES.map((rule) => (
              <tr key={rule.question}>
                <th scope="row">{rule.question}</th>
                <td data-label="Regulation 38/2021">{rule.law}</td>
                <td data-label="Kloter">{rule.kloter}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="closing">
        <img
          srcSet="/photos/medina-small.webp 1600w, /photos/medina.webp 3600w"
          sizes="100vw"
          src="/photos/medina.webp"
          alt="The green dome and minarets of the Prophet's Mosque in Medina"
          loading="lazy"
          width="1600"
          height="1067"
        />
        <div>
          <h2>Run a whole trip in two minutes</h2>
          <p>
            A practice account comes with test money. Start a group, pay for a
            seat, object to a payment and take your refund.
          </p>
          <a className="button" href="#/new">
            Start a practice group
          </a>
        </div>
      </section>
    </div>
  );
}

export function Credits() {
  return (
    <p>
      Photos from Unsplash. Code on{" "}
      <a href={SOURCES.code} target="_blank" rel="noreferrer">
        GitHub
      </a>
      .
    </p>
  );
}
