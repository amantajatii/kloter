import { useRef, type RefObject } from "react";
import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import Lenis from "lenis";
import { curtainRaised } from "./curtain";

gsap.registerPlugin(useGSAP, ScrollTrigger, SplitText);

const MOTION_OK = "(prefers-reduced-motion: no-preference)";

/** Furthest the hero layers move with the mouse, in pixels. */
const DRIFT = { photo: 22, window: 9 };

let scroller: Lenis | null = null;

export function glideTo(target: HTMLElement) {
  if (scroller) scroller.scrollTo(target, { duration: 1.6 });
  else target.scrollIntoView();
}

/** Eases wheel scrolling and keeps ScrollTrigger on the same clock. */
function smoothScroll() {
  const lenis = new Lenis({ lerp: 0.095, anchors: false });
  const tick = (time: number) => lenis.raf(time * 1000);
  lenis.on("scroll", ScrollTrigger.update);
  gsap.ticker.add(tick);
  gsap.ticker.lagSmoothing(0);
  scroller = lenis;
  return () => {
    gsap.ticker.remove(tick);
    gsap.ticker.lagSmoothing(500, 33);
    lenis.destroy();
    scroller = null;
  };
}

export function toTop() {
  if (scroller) scroller.scrollTo(0, { duration: 1.6 });
  else window.scrollTo(0, 0);
}

/** Rules draw themselves, then the words rise, then the window. */
function hero() {
  const entrance = gsap
    .timeline({ paused: true, defaults: { ease: "expo.out" } })
    .from(".hatch", {
      clipPath: "inset(-8px 101% -8px -8px)",
      duration: 1.2,
      stagger: 0.12,
    })
    .from(".hero .line", { yPercent: 105, stagger: 0.09, duration: 1 }, 0.15)
    .from(
      ".hero-side > *",
      { y: 24, autoAlpha: 0, stagger: 0.09, duration: 0.8 },
      0.4,
    )
    .from(".window", { y: 90, autoAlpha: 0, duration: 1.2 }, 0.5)
    .from(".hero-stage .dots", { autoAlpha: 0, duration: 1.4 }, 0.8)
    .from(
      ".sheet-columns .sheet-fill",
      { scaleY: 0, transformOrigin: "50% 100%", stagger: 0.09, duration: 1 },
      0.9,
    )
    .from(".sheet-rows p", { y: 14, autoAlpha: 0, stagger: 0.08 }, 1.2)
    .add(
      gsap.utils
        .toArray<HTMLElement>(".sheet [data-count]")
        .map((node) => count(node)),
      0.8,
    );
  void curtainRaised().then(() => entrance.play());
  depth();
  return followPointer();
}

/** The photo hangs back, the words lag a little and the window comes forward. */
function depth() {
  gsap
    .timeline({
      defaults: { ease: "none" },
      scrollTrigger: {
        trigger: ".hero",
        start: "top top",
        end: "bottom top",
        scrub: 0.5,
      },
    })
    .to(".hero-stage .dots", { yPercent: 26 }, 0)
    .to(".hero h1", { y: 110 }, 0)
    .to(".hero-side", { y: 60 }, 0)
    .to(".window", { yPercent: -6 }, 0);
}

/** With a mouse, the photo and the window drift apart in opposite directions. */
function followPointer() {
  if (!matchMedia("(hover: hover) and (pointer: fine)").matches)
    return () => {};
  const ease = { duration: 0.9, ease: "power3.out" };
  const photoX = gsap.quickTo(".hero-stage .dots", "x", ease);
  const photoY = gsap.quickTo(".hero-stage .dots", "y", ease);
  const windowX = gsap.quickTo(".window", "x", ease);
  const follow = ({ clientX, clientY }: PointerEvent) => {
    if (scrollY > innerHeight * 1.5) return;
    const x = clientX / innerWidth - 0.5;
    const y = clientY / innerHeight - 0.5;
    photoX(x * -2 * DRIFT.photo);
    photoY(y * -2 * DRIFT.photo);
    windowX(x * 2 * DRIFT.window);
  };
  addEventListener("pointermove", follow, { passive: true });
  return () => removeEventListener("pointermove", follow);
}

/** Dots fill the screen, clear into the photo, and it shrinks into place. */
function arrive(root: HTMLElement) {
  const stage = root.querySelector<HTMLElement>(".arrive")!;
  const slot = root.querySelector<HTMLElement>(".arrive-slot")!;
  const line = SplitText.create(".arrive-line", {
    type: "words",
    mask: "words",
    wordsClass: "rise",
  });
  const counters = gsap.utils.toArray<HTMLElement>(".losses [data-count]");
  // Beside the photo the words can start early; below it they must wait.
  const textAt = matchMedia("(min-width: 861px)").matches ? 1.4 : 1.62;
  gsap
    .timeline({
      defaults: { ease: "none" },
      scrollTrigger: {
        trigger: stage,
        start: "top top",
        end: "+=190%",
        pin: true,
        scrub: 0.4,
        invalidateOnRefresh: true,
      },
    })
    .fromTo(
      ".arrive-photo img",
      { opacity: 0, scale: 1.12 },
      { opacity: 1, scale: 1, duration: 0.5 },
      0,
    )
    .to(".arrive-photo .dots", { opacity: 0, duration: 0.35 }, 0.2)
    .from(line.words, { yPercent: 135, stagger: 0.05, duration: 0.25 }, 0.1)
    .to(".arrive-line", { autoAlpha: 0, duration: 0.15 }, 0.75)
    .to(".arrive-photo", { "--shade": 0, duration: 0.35 }, 0.88)
    .fromTo(
      ".arrive-photo",
      {
        x: 0,
        y: 0,
        width: () => stage.clientWidth,
        height: () => innerHeight,
      },
      {
        x: () => slot.offsetLeft,
        y: () => slot.offsetTop,
        width: () => slot.offsetWidth,
        height: () => slot.offsetHeight,
        duration: 0.7,
        ease: "power2.inOut",
      },
      0.92,
    )
    .from(
      ".losses > *",
      { y: 60, autoAlpha: 0, stagger: 0.05, duration: 0.35 },
      textAt,
    )
    .add(
      counters.map((node) => count(node, 0.5)),
      textAt,
    )
    .to({}, { duration: 0.3 });
}

/** Tucks the header away while reading on, and brings it back on the way up. */
function headerTuck() {
  const header = document.querySelector<HTMLElement>("header")!;
  ScrollTrigger.create({
    start: () => innerHeight * 0.4,
    end: "max",
    onUpdate: ({ direction }) =>
      header.classList.toggle("tucked", direction === 1),
    onLeaveBack: () => header.classList.remove("tucked"),
  });
  return () => header.classList.remove("tucked");
}

function count(node: HTMLElement, duration = 1) {
  const final = node.textContent ?? "";
  const decimals = final.split(".")[1]?.length ?? 0;
  const counter = { value: 0 };
  const format = (n: number) =>
    n.toLocaleString("en-US", {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
  return gsap.fromTo(
    counter,
    { value: 0 },
    {
      value: Number(node.dataset.count),
      duration,
      ease: "power2.out",
      onUpdate: () => {
        node.textContent = format(counter.value);
      },
    },
  );
}

function headings(root: HTMLElement) {
  root
    .querySelectorAll<HTMLElement>(
      ".try h2, .how h2, .rules h2, .closing h2, .step h3",
    )
    .forEach((heading) => {
      SplitText.create(heading, {
        type: "lines",
        mask: "lines",
        linesClass: "rise",
        autoSplit: true,
        onSplit: (split) =>
          gsap.from(split.lines, {
            yPercent: 135,
            stagger: 0.08,
            duration: 0.9,
            ease: "expo.out",
            scrollTrigger: { trigger: heading, start: "top 88%", once: true },
          }),
      });
    });
}

function sections() {
  gsap.from(".review", {
    y: 120,
    ease: "none",
    scrollTrigger: {
      trigger: ".try",
      start: "top 80%",
      end: "top 15%",
      scrub: 0.6,
    },
  });
  gsap.utils.toArray<HTMLElement>(".bento li").forEach((cell) => {
    gsap.from(cell, {
      clipPath: "inset(0 0 100% 0)",
      duration: 1.1,
      ease: "expo.out",
      scrollTrigger: { trigger: cell, start: "top 88%", once: true },
    });
  });
  gsap.from(".rule-card.kloter", {
    clipPath: "inset(0 0 0 100%)",
    ease: "none",
    scrollTrigger: {
      trigger: ".rule-card.kloter",
      start: "top 90%",
      end: "top 40%",
      scrub: 0.5,
    },
  });
  gsap.from(".closing .dots", {
    yPercent: 22,
    ease: "none",
    scrollTrigger: {
      trigger: ".closing",
      start: "top bottom",
      end: "bottom bottom",
      scrub: 0.5,
    },
  });
}

export function useLandingMotion(scope: RefObject<HTMLElement | null>) {
  useGSAP(
    () => {
      const media = gsap.matchMedia();
      media.add(MOTION_OK, () => {
        const root = scope.current;
        if (!root) return;
        root.classList.add("moving");
        const finals = [
          ...root.querySelectorAll<HTMLElement>("[data-count]"),
        ].map((node) => [node, node.textContent] as const);
        // Created in page order, so pinned sections push later ones correctly.
        const stopSmooth = smoothScroll();
        const stopFollowing = hero();
        arrive(root);
        sections();
        headings(root);
        const showHeader = headerTuck();
        return () => {
          stopSmooth();
          stopFollowing();
          showHeader();
          root.classList.remove("moving");
          finals.forEach(([node, text]) => (node.textContent = text));
        };
      });
      void document.fonts.ready.then(() => {
        if (!scope.current) return;
        ScrollTrigger.sort();
        ScrollTrigger.refresh();
      });
    },
    { scope },
  );
}

/** Stopping a payment sends the money back to every pilgrim. */
export function useVerdictMotion(
  scope: RefObject<HTMLElement | null>,
  outcome: string,
) {
  useGSAP(
    () => {
      const root = scope.current;
      if (!root || outcome === "waiting" || !matchMedia(MOTION_OK).matches)
        return;
      const amount = root.querySelector<HTMLElement>(".review-amount")!;
      const colors = getComputedStyle(root);
      const timeline = gsap.timeline();
      if (outcome === "stopped") {
        const start = amount.getBoundingClientRect();
        const coins = root.querySelectorAll<HTMLElement>(".coins span");
        const rows = root.querySelectorAll<HTMLElement>("li button");
        const base = root.querySelector(".coins")!.getBoundingClientRect();
        timeline
          .fromTo(
            amount,
            { x: -20 },
            { x: 0, duration: 0.8, ease: "elastic.out(1.2, 0.22)" },
          )
          .fromTo(
            "li button",
            { backgroundColor: "#d92d43", color: "#ffffff" },
            {
              backgroundColor: colors.getPropertyValue("--warm"),
              color: colors.getPropertyValue("--ink"),
              duration: 0.3,
              stagger: 0.09,
              clearProps: "backgroundColor,color",
            },
            0.68,
          )
          .from(
            "li button span",
            {
              autoAlpha: 0,
              x: 16,
              duration: 0.4,
              stagger: 0.09,
              ease: "power3.out",
            },
            0.74,
          );
        coins.forEach((coin, i) => {
          const row = rows[i].getBoundingClientRect();
          const at = 0.12 + i * 0.09;
          timeline
            .set(
              coin,
              {
                autoAlpha: 1,
                x: start.left - base.left + 40 + i * 30,
                y: start.top - base.top + 20,
              },
              at,
            )
            .to(
              coin,
              {
                x: row.right - base.left - 140,
                duration: 0.6,
                ease: "power1.inOut",
              },
              at,
            )
            .to(
              coin,
              {
                y: row.top - base.top + row.height / 2 - 14,
                duration: 0.6,
                ease: "back.in(1.6)",
              },
              at,
            )
            .to(coin, { scale: 2, autoAlpha: 0, duration: 0.25 }, at + 0.6)
            .fromTo(
              rows[i],
              { scale: 1 },
              { scale: 1.035, duration: 0.12, yoyo: true, repeat: 1 },
              at + 0.58,
            );
        });
      } else {
        timeline.fromTo(
          amount,
          { y: 26, scale: 0.9 },
          { y: 0, scale: 1, duration: 0.7, ease: "back.out(2.4)" },
        );
      }
      timeline.from(
        ".review-message",
        { y: 16, autoAlpha: 0, duration: 0.45, ease: "power3.out" },
        0.1,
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
      const bars = gsap.utils.toArray<HTMLElement>(
        ".bar .fill, .seatbar > span",
        scope.current,
      );
      if (bars.length)
        gsap.from(bars, {
          scaleX: 0,
          transformOrigin: "left center",
          duration: 0.8,
          ease: "expo.out",
          stagger: { amount: 0.3 },
          clearProps: "transform",
        });
      const cards = gsap.utils.toArray<HTMLElement>(".row", scope.current);
      if (cards.length)
        gsap.from(cards, {
          y: 44,
          autoAlpha: 0,
          duration: 0.8,
          ease: "expo.out",
          stagger: 0.05,
          clearProps: "all",
        });
    },
    { scope, dependencies: [ready] },
  );
}

/** Brings each app page in gently when the route changes. */
export function usePageMotion(
  scope: RefObject<HTMLElement | null>,
  route: string,
) {
  useGSAP(
    () => {
      if (!route || !matchMedia(MOTION_OK).matches) return;
      gsap.from(scope.current, {
        y: 28,
        autoAlpha: 0,
        duration: 0.7,
        ease: "expo.out",
        clearProps: "all",
      });
    },
    { dependencies: [route] },
  );
}

/** Deals the practice card in when the sign-in dialog opens. */
export function useDialogMotion(
  scope: RefObject<HTMLElement | null>,
  opened: number,
) {
  useGSAP(
    () => {
      if (!opened || !matchMedia(MOTION_OK).matches) return;
      gsap
        .timeline({ defaults: { ease: "expo.out" } })
        .from(".signin-body", {
          y: 60,
          scale: 0.94,
          autoAlpha: 0,
          duration: 0.6,
        })
        .from(
          ".pass",
          { y: 190, rotation: 14, duration: 1, ease: "back.out(1.5)" },
          0.1,
        )
        .from(
          ".signin-text > *",
          { y: 22, autoAlpha: 0, stagger: 0.06, duration: 0.6 },
          0.22,
        );
    },
    { scope, dependencies: [opened], revertOnUpdate: true },
  );
}

/** Slides the next question in from the side the visitor is heading to. */
export function useStepMotion(
  scope: RefObject<HTMLElement | null>,
  step: number,
  heading: RefObject<HTMLElement | null>,
) {
  const previous = useRef(step);
  useGSAP(
    () => {
      const from = previous.current;
      previous.current = step;
      if (from === step) return;
      heading.current?.focus({ preventScroll: true });
      if (scope.current && scope.current.getBoundingClientRect().top < 0)
        window.scrollTo({ top: 0 });
      if (!matchMedia(MOTION_OK).matches) return;
      const side = step > from ? 1 : -1;
      const items = gsap.utils.toArray<HTMLElement>(
        ".stage-body > :not(legend), .card, .limits > li, .ticket dl > div",
        scope.current,
      );
      gsap
        .timeline({ defaults: { ease: "expo.out" } })
        .from(".stage-body", { x: 90 * side, duration: 0.75 })
        .from(
          items,
          {
            autoAlpha: 0,
            filter: "blur(8px)",
            duration: 0.55,
            stagger: { amount: 0.28 },
            clearProps: "all",
          },
          0,
        );
      if (heading.current?.parentElement)
        gsap.from(heading.current.parentElement.children, {
          y: 22,
          autoAlpha: 0,
          duration: 0.6,
          stagger: 0.06,
          ease: "expo.out",
        });
    },
    { scope, dependencies: [step], revertOnUpdate: true },
  );
}
