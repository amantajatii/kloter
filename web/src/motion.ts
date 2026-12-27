import type { RefObject } from "react";
import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(useGSAP, ScrollTrigger);

const MOTION_OK = "(prefers-reduced-motion: no-preference)";
const WIDE = "(min-width: 861px)";

function hero() {
  gsap
    .timeline({ defaults: { ease: "expo.out", duration: 1.1 } })
    .from(".hero .word", { yPercent: 110, stagger: 0.08 })
    .from(".hero h1 img", { width: 0, duration: 1.2 }, 0.25)
    .from(
      ".hero h1 + p, .hero-actions",
      { y: 24, autoAlpha: 0, stagger: 0.1 },
      0.55,
    );
}

function figures() {
  gsap.utils.toArray<HTMLElement>(".figures, .try").forEach((section) => {
    gsap.fromTo(
      section,
      { "--dome": 0.25 },
      {
        "--dome": 1,
        ease: "none",
        scrollTrigger: {
          trigger: section,
          start: "top bottom+=120",
          end: "top 45%",
          scrub: true,
        },
      },
    );
  });
  gsap.utils.toArray<HTMLElement>("[data-count]").forEach((node) => {
    const final = node.textContent ?? "";
    const decimals = final.split(".")[1]?.length ?? 0;
    const counter = { value: 0 };
    node.textContent = "0";
    gsap.to(counter, {
      value: Number(node.dataset.count),
      duration: 1.8,
      ease: "power3.out",
      scrollTrigger: { trigger: node, start: "top 85%", once: true },
      onUpdate: () => {
        node.textContent = counter.value.toLocaleString("en-US", {
          minimumFractionDigits: decimals,
          maximumFractionDigits: decimals,
        });
      },
      onComplete: () => {
        node.textContent = final;
      },
    });
  });
}

function sections(wide: boolean) {
  gsap.from(".review", {
    y: 90,
    rotation: wide ? 3 : 0,
    duration: 1.1,
    ease: "expo.out",
    scrollTrigger: { trigger: ".review", start: "top 88%", once: true },
  });
  gsap.from(".how li", {
    y: 110,
    stagger: 0.09,
    duration: 1,
    ease: "expo.out",
    scrollTrigger: { trigger: ".how ol", start: "top 85%", once: true },
  });
  if (wide)
    gsap.utils.toArray<HTMLElement>(".costs li").forEach((item, i) => {
      gsap.fromTo(
        item,
        { y: 40 + i * 55 },
        {
          y: 0,
          ease: "none",
          scrollTrigger: {
            trigger: ".costs ul",
            start: "top bottom",
            end: "top 25%",
            scrub: 0.6,
          },
        },
      );
    });
  gsap.fromTo(
    ".closing img",
    { scale: 1.25 },
    {
      scale: 1,
      ease: "none",
      scrollTrigger: {
        trigger: ".closing",
        start: "top bottom",
        end: "bottom bottom",
        scrub: true,
      },
    },
  );
}

export function useLandingMotion(scope: RefObject<HTMLElement | null>) {
  useGSAP(
    () => {
      const media = gsap.matchMedia();
      media.add({ motion: MOTION_OK, wide: WIDE }, ({ conditions }) => {
        if (!conditions?.motion) return;
        hero();
        figures();
        sections(!!conditions.wide);
      });
      void document.fonts.ready.then(() => ScrollTrigger.refresh());
    },
    { scope },
  );
}

/** Makes the verdict on the sample payment land instead of just appearing. */
export function useVerdictMotion(
  scope: RefObject<HTMLElement | null>,
  outcome: string,
) {
  useGSAP(
    () => {
      if (outcome === "waiting" || !matchMedia(MOTION_OK).matches) return;
      const timeline = gsap.timeline();
      if (outcome === "stopped")
        timeline.fromTo(
          ".review-amount",
          { x: -14 },
          { x: 0, duration: 0.7, ease: "elastic.out(1.1, 0.25)" },
        );
      else
        timeline.fromTo(
          ".review-amount",
          { y: 18 },
          { y: 0, duration: 0.6, ease: "back.out(2)" },
        );
      timeline.from(
        ".review-message",
        { y: 14, autoAlpha: 0, duration: 0.45, ease: "power3.out" },
        0.08,
      );
    },
    { scope, dependencies: [outcome], revertOnUpdate: true },
  );
}

/** Fills money and seat bars once, when a page first has its data. */
export function useBarMotion(
  scope: RefObject<HTMLElement | null>,
  ready: boolean,
) {
  useGSAP(
    () => {
      if (!ready || !matchMedia(MOTION_OK).matches) return;
      gsap.from(".bar .fill, .seatbar > span", {
        scaleX: 0,
        transformOrigin: "left center",
        duration: 0.7,
        ease: "power3.out",
        stagger: { amount: 0.25 },
        clearProps: "transform",
      });
    },
    { scope, dependencies: [ready] },
  );
}
