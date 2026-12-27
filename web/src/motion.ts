import { useRef, type RefObject } from "react";
import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import Lenis from "lenis";

gsap.registerPlugin(useGSAP, ScrollTrigger, SplitText);

const MOTION_OK = "(prefers-reduced-motion: no-preference)";
const WIDE = "(min-width: 861px)";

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

/** The photo fills the screen, then shrinks into its place in the headline. */
function hero(root: HTMLElement) {
  const find = (selector: string) => root.querySelector<HTMLElement>(selector)!;
  const stage = find(".hero");
  const photo = find(".hero-photo");
  const pill = find(".hero h1 img");
  const header = document.querySelector<HTMLElement>("header")!;
  const line = SplitText.create(".opening-line", {
    type: "words",
    mask: "words",
  });
  const box = () => {
    const to = pill.getBoundingClientRect();
    const origin = stage.getBoundingClientRect();
    return {
      x: to.left - origin.left,
      y: to.top - origin.top,
      w: to.width,
      h: to.height,
    };
  };

  gsap
    .timeline({ defaults: { ease: "expo.out" } })
    .from(".hero-photo img", { scale: 1.35, duration: 2.4 })
    .from(line.words, { yPercent: 115, stagger: 0.07, duration: 1.3 }, 0.25)
    .from(
      ".opening-note, .opening .button",
      { y: 26, autoAlpha: 0, stagger: 0.12, duration: 1 },
      0.85,
    );

  gsap.set(pill, { opacity: 0 });
  gsap
    .timeline({
      defaults: { ease: "none" },
      scrollTrigger: {
        trigger: stage,
        start: "top top",
        end: "+=150%",
        pin: true,
        scrub: 0.4,
        invalidateOnRefresh: true,
        onUpdate: ({ progress }) =>
          header.classList.toggle("on-photo", progress < 0.3),
        onLeave: () => header.classList.remove("on-photo"),
        onRefresh: ({ progress }) =>
          header.classList.toggle("on-photo", progress < 0.3),
      },
    })
    .to(".opening", { yPercent: -45, autoAlpha: 0, duration: 0.28 }, 0)
    .fromTo(photo, { "--shade": 1 }, { "--shade": 0, duration: 0.45 }, 0.05)
    .fromTo(
      photo,
      {
        x: 0,
        y: 0,
        width: () => stage.offsetWidth,
        height: () => stage.offsetHeight,
        borderRadius: 0,
      },
      {
        x: () => box().x,
        y: () => box().y,
        width: () => box().w,
        height: () => box().h,
        borderRadius: () => box().h / 2,
        duration: 1,
        ease: "power3.inOut",
      },
      0.05,
    )
    .from(
      ".hero h1 .left",
      { x: () => -innerWidth * 0.42, duration: 0.8, ease: "power3.out" },
      0.3,
    )
    .from(
      ".hero h1 .right",
      { x: () => innerWidth * 0.42, duration: 0.8, ease: "power3.out" },
      0.3,
    )
    .from(
      ".hero h1 .line:last-child",
      { yPercent: 90, autoAlpha: 0, duration: 0.55, ease: "power3.out" },
      0.6,
    )
    .from(
      ".hero-copy > p, .hero-actions",
      { y: 50, autoAlpha: 0, stagger: 0.08, duration: 0.4, ease: "power3.out" },
      0.75,
    )
    .set(pill, { opacity: 1 }, 1.06)
    .set(photo, { autoAlpha: 0 }, 1.07)
    .to({}, { duration: 0.22 });
}

/** Tucks the header away while reading on, and brings it back on the way up. */
function headerTuck() {
  const header = document.querySelector<HTMLElement>("header")!;
  ScrollTrigger.create({
    start: () => innerHeight * 1.7,
    end: "max",
    onUpdate: ({ direction }) =>
      header.classList.toggle("tucked", direction === 1),
    onLeaveBack: () => header.classList.remove("tucked"),
  });
  return () => header.classList.remove("tucked", "on-photo");
}

function count(node: HTMLElement) {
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
      duration: 1,
      ease: "power2.out",
      onUpdate: () => {
        node.textContent = format(counter.value);
      },
    },
  );
}

/** One number per screen; the second rises over the first as a dome. */
function figures(root: HTMLElement) {
  const [first, second] = root.querySelectorAll<HTMLElement>("[data-count]");
  gsap.set(".figure.second", { clipPath: "ellipse(70% 0% at 50% 100%)" });
  gsap.fromTo(
    ".figures",
    { "--dome": 0.2 },
    {
      "--dome": 1,
      ease: "none",
      scrollTrigger: {
        trigger: ".figures",
        start: "top bottom",
        end: "top 40%",
        scrub: true,
      },
    },
  );
  gsap
    .timeline({
      scrollTrigger: {
        trigger: ".figures",
        start: "top 70%",
        end: "top top",
        scrub: 0.4,
      },
    })
    .add(count(first));
  gsap
    .timeline({
      defaults: { ease: "none" },
      scrollTrigger: {
        trigger: ".figures",
        start: "top top",
        end: "+=150%",
        pin: true,
        scrub: 0.5,
      },
    })
    .to(
      ".figure:first-child",
      { scale: 0.82, yPercent: -12, duration: 1 },
      0.15,
    )
    .to(
      ".figure.second",
      {
        clipPath: "ellipse(150% 150% at 50% 100%)",
        duration: 1,
        ease: "power1.in",
      },
      0.15,
    )
    .from(
      ".figure.second .number",
      { yPercent: 60, scale: 0.7, duration: 0.9 },
      0.3,
    )
    .add(count(second), 0.35)
    .to({}, { duration: 0.35 });
}

function headings(root: HTMLElement) {
  root
    .querySelectorAll<HTMLElement>(
      ".try h2, .how h2, .costs h2, .rules h2, .closing h2",
    )
    .forEach((heading) => {
      SplitText.create(heading, {
        type: "lines",
        mask: "lines",
        autoSplit: true,
        onSplit: (split) =>
          gsap.from(split.lines, {
            yPercent: 110,
            rotation: 3,
            transformOrigin: "0% 100%",
            stagger: 0.1,
            duration: 1.1,
            ease: "expo.out",
            scrollTrigger: { trigger: heading, start: "top 88%", once: true },
          }),
      });
    });
}

function sections(root: HTMLElement, wide: boolean) {
  gsap.from(".review", {
    y: 160,
    rotation: wide ? 8 : 0,
    transformOrigin: "100% 100%",
    ease: "none",
    scrollTrigger: {
      trigger: ".try",
      start: "top 80%",
      end: "top 15%",
      scrub: 0.6,
    },
  });

  // Each step settles back as the next one slides over it.
  const cards = gsap.utils.toArray<HTMLElement>(".how li");
  cards.slice(0, -1).forEach((card, i) => {
    gsap.to(card.firstElementChild, {
      scale: 0.9 + i * 0.03,
      rotation: i % 2 ? 1.2 : -1.2,
      ease: "none",
      scrollTrigger: {
        trigger: cards[i + 1],
        start: "top bottom",
        end: "top 18%",
        scrub: true,
      },
    });
  });

  if (wide) {
    const track = root.querySelector<HTMLElement>(".track")!;
    const distance = () => track.scrollWidth - innerWidth;
    const slide = gsap.to(track, {
      x: () => -distance(),
      ease: "none",
      scrollTrigger: {
        trigger: ".costs",
        start: "top top",
        end: () => "+=" + distance() * 1.25,
        pin: true,
        scrub: 0.6,
        invalidateOnRefresh: true,
      },
    });
    gsap.utils.toArray<HTMLElement>(".track img").forEach((photo) => {
      gsap.fromTo(
        photo,
        { xPercent: -9 },
        {
          xPercent: 9,
          ease: "none",
          scrollTrigger: {
            trigger: photo.parentElement,
            containerAnimation: slide,
            start: "left right",
            end: "right left",
            scrub: true,
          },
        },
      );
    });
  }

  gsap.from(".rules tbody tr", {
    y: 50,
    autoAlpha: 0,
    stagger: 0.12,
    duration: 0.9,
    ease: "expo.out",
    scrollTrigger: { trigger: ".rules table", start: "top 80%", once: true },
  });
  gsap
    .timeline({
      defaults: { ease: "none" },
      scrollTrigger: {
        trigger: ".closing",
        start: "top bottom",
        end: "top 12%",
        scrub: true,
      },
    })
    .from(".closing", { clipPath: "inset(18% 22% 0% 22% round 120px)" })
    .from(".closing img", { scale: 1.45 }, 0);
}

export function useLandingMotion(scope: RefObject<HTMLElement | null>) {
  useGSAP(
    () => {
      const media = gsap.matchMedia();
      media.add({ motion: MOTION_OK, wide: WIDE }, ({ conditions }) => {
        const root = scope.current;
        if (!root || !conditions?.motion) return;
        root.classList.add("moving");
        const finals = [
          ...root.querySelectorAll<HTMLElement>("[data-count]"),
        ].map((node) => [node, node.textContent] as const);
        // Created in page order, so pinned sections push later ones correctly.
        const stopSmooth = smoothScroll();
        hero(root);
        figures(root);
        sections(root, !!conditions.wide);
        headings(root);
        const showHeader = headerTuck();
        return () => {
          stopSmooth();
          showHeader();
          root.classList.remove("moving");
          finals.forEach(([node, text]) => (node.textContent = text));
        };
      });
      void document.fonts.ready.then(() => {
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
            { backgroundColor: "#a5321f", color: "#ffffff" },
            {
              backgroundColor: "#dff7e6",
              color: "#1f2420",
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
            y: 18,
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
