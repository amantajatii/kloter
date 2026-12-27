import { useEffect, useRef } from "react";
import { letter, shade, themeOf } from "./logo";
import { clamp } from "./tiles";

const RIPPLE = { life: 1100, speed: 0.36, band: 24, apart: 54, most: 7 };
const FAINT = 0.05;

export type PhotoDotsProps = {
  src: string;
  /** Distance between neighbouring dots in CSS pixels. */
  pitch?: number;
  /** Photo brightness drawn as nothing, and as a full dot. */
  range?: [number, number];
  /** Which part of the photo to keep, like object-position from 0 to 1. */
  focus?: [number, number];
  /** Starts a ripple by itself, so touch screens move too. */
  every?: number;
};
type Dot = { x: number; y: number; r: number; color: string; seed: number };
type Ripple = { x: number; y: number; born: number };

/** Lays dots like bricks and sizes each one by the photo behind it. */
function layDots(
  canvas: HTMLCanvasElement,
  photo: HTMLImageElement,
  options: Required<PhotoDotsProps>,
): Dot[] {
  const { pitch, range, focus } = options;
  const { clientWidth: width, clientHeight: height } = canvas;
  const rise = pitch * Math.sqrt(0.75);
  const rows = Math.ceil(height / rise);
  const halves = Math.ceil((width / pitch) * 2) + 1;
  const small = document.createElement("canvas");
  small.width = halves;
  small.height = rows;
  const pen = small.getContext("2d", { willReadFrequently: true })!;
  const zoom = Math.max(width / photo.width, height / photo.height);
  pen.imageSmoothingQuality = "high";
  pen.filter = "grayscale(1)";
  pen.drawImage(
    photo,
    (photo.width - width / zoom) * focus[0],
    (photo.height - height / zoom) * focus[1],
    width / zoom,
    height / zoom,
    0,
    0,
    halves,
    rows,
  );
  const { data } = pen.getImageData(0, 0, halves, rows);
  const theme = themeOf(canvas);
  const dots: Dot[] = [];
  for (let row = 0; row < rows; row++) {
    for (let half = row % 2; half < halves; half += 2) {
      const bright = data[(row * halves + half) * 4] / 255;
      const tone = clamp((bright - range[0]) / (range[1] - range[0]));
      if (tone < FAINT) continue;
      dots.push({
        x: (half * pitch) / 2,
        y: (row + 0.5) * rise,
        r: pitch * 0.47 * tone ** 0.6,
        color: shade(theme, tone),
        seed: Math.random(),
      });
    }
  }
  return dots;
}

function sharpen(canvas: HTMLCanvasElement, width: number, height: number) {
  const density = Math.min(devicePixelRatio || 1, 2);
  canvas.width = Math.round(width * density);
  canvas.height = Math.round(height * density);
  const pen = canvas.getContext("2d")!;
  pen.scale(density, density);
  return pen;
}

/** The picture at rest, kept so that a ripple only redraws what it touches. */
function still(dots: Dot[], width: number, height: number) {
  const canvas = document.createElement("canvas");
  const pen = sharpen(canvas, width, height);
  for (const { x, y, r, color } of dots) {
    pen.fillStyle = color;
    pen.beginPath();
    pen.arc(x, y, r, 0, Math.PI * 2);
    pen.fill();
  }
  return canvas;
}

function drawRipples(
  pen: CanvasRenderingContext2D,
  dots: Dot[],
  ripples: Ripple[],
  pitch: number,
  now: number,
) {
  for (const { x, y, color, seed } of dots) {
    const hit = ripples.find(
      (ripple) =>
        Math.abs(
          Math.hypot(x - ripple.x, y - ripple.y) -
            (now - ripple.born) * RIPPLE.speed,
        ) <
        RIPPLE.band * (1 - (now - ripple.born) / RIPPLE.life),
    );
    if (!hit) continue;
    pen.clearRect(x - pitch / 2, y - pitch / 2, pitch, pitch);
    pen.fillStyle = color;
    pen.fillText(letter(seed, now), x, y);
  }
}

/** Shows the picture and lets ripples of letters run over it. */
function bringAlive(
  canvas: HTMLCanvasElement,
  dots: Dot[],
  { pitch, every }: Required<PhotoDotsProps>,
) {
  const { clientWidth: width, clientHeight: height } = canvas;
  const pen = sharpen(canvas, width, height);
  const rest = still(dots, width, height);
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  pen.font = `${pitch * 1.3}px ui-monospace, Menlo, Consolas, monospace`;
  pen.textAlign = "center";
  pen.textBaseline = "middle";
  let ripples: Ripple[] = [];
  let raf = 0;

  function frame(now: number) {
    ripples = ripples.filter(({ born }) => now - born < RIPPLE.life);
    pen.clearRect(0, 0, width, height);
    pen.drawImage(rest, 0, 0, width, height);
    drawRipples(pen, dots, ripples, pitch, now);
    raf = ripples.length ? requestAnimationFrame(frame) : 0;
  }
  function drop(x: number, y: number) {
    const last = ripples.at(-1);
    if (last && Math.hypot(x - last.x, y - last.y) < RIPPLE.apart) return;
    ripples = [...ripples, { x, y, born: performance.now() }].slice(
      -RIPPLE.most,
    );
    if (!raf) raf = requestAnimationFrame(frame);
  }
  function follow({ clientX, clientY }: PointerEvent) {
    const box = canvas.getBoundingClientRect();
    const x = clientX - box.left;
    const y = clientY - box.top;
    if (x >= 0 && y >= 0 && x <= box.width && y <= box.height) drop(x, y);
  }

  frame(0);
  if (calm || !dots.length) return () => cancelAnimationFrame(raf);
  const somewhere = () => {
    const { x, y } = dots[Math.floor(Math.random() * dots.length)];
    drop(x, y);
  };
  const timer = every ? setInterval(somewhere, every) : undefined;
  addEventListener("pointermove", follow, { passive: true });
  return () => {
    cancelAnimationFrame(raf);
    clearInterval(timer);
    removeEventListener("pointermove", follow);
  };
}

/** Runs only while the picture is on screen, and again when its size or theme changes. */
function mount(canvas: HTMLCanvasElement, options: Required<PhotoDotsProps>) {
  const photo = new Image();
  let seen = false;
  let stop = () => {};
  const restart = () => {
    stop();
    stop = () => {};
    if (seen && photo.complete && photo.width && canvas.clientWidth)
      stop = bringAlive(canvas, layDots(canvas, photo, options), options);
  };
  const views = new IntersectionObserver(([entry]) => {
    seen = entry.isIntersecting;
    restart();
  });
  const sizes = new ResizeObserver(restart);
  const theme = new MutationObserver(restart);
  photo.onload = restart;
  photo.src = options.src;
  views.observe(canvas);
  sizes.observe(canvas);
  theme.observe(document.documentElement, { attributeFilter: ["data-theme"] });
  return () => {
    stop();
    photo.onload = null;
    [views, sizes, theme].forEach((observer) => observer.disconnect());
  };
}

export function PhotoDots({
  src,
  pitch = 11,
  range = [0.2, 0.85],
  focus = [0.5, 0.5],
  every = 0,
}: PhotoDotsProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [low, high] = range;
  const [left, top] = focus;
  useEffect(
    () =>
      mount(canvas.current!, {
        src,
        pitch,
        range: [low, high],
        focus: [left, top],
        every,
      }),
    [src, pitch, low, high, left, top, every],
  );
  return <canvas ref={canvas} className="dots" aria-hidden="true" />;
}
