import { currentTheme } from "./logo";

const TILE = 22;
const CLOSE = 210;
const OPEN = 260;

export const clamp = (n: number) => Math.min(1, Math.max(0, n));

/** Covers the canvas with tiles that shrink away from a point as t grows. */
export function paintTiles(
  ctx: CanvasRenderingContext2D,
  { width, height }: { width: number; height: number },
  { x: fromX, y: fromY }: { x: number; y: number },
  color: string,
  t: number,
) {
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = color;
  if (t === 0) return ctx.fillRect(0, 0, width, height);
  const reach = Math.hypot(
    Math.max(fromX, width - fromX),
    Math.max(fromY, height - fromY),
  );
  for (let y = 0; y < height; y += TILE) {
    for (let x = 0; x < width; x += TILE) {
      const away = Math.hypot(x - fromX, y - fromY) / reach;
      const left = clamp((away * 0.75 + 0.25 - t) * 5);
      if (left === 0) continue;
      const size = (TILE + 1) * left;
      const inset = (TILE - size) / 2;
      ctx.fillRect(x + inset, y + inset, size, size);
    }
  }
}

export function fullCanvas() {
  const canvas = document.createElement("canvas");
  const density = Math.min(devicePixelRatio || 1, 2);
  canvas.width = innerWidth * density;
  canvas.height = innerHeight * density;
  canvas.setAttribute("aria-hidden", "true");
  const ctx = canvas.getContext("2d")!;
  ctx.scale(density, density);
  return { canvas, ctx, size: { width: innerWidth, height: innerHeight } };
}

/** Closes the screen from its edges, swaps the page, and opens it again. */
export function throughTiles(
  point: { x: number; y: number },
  swap: () => void,
) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return swap();
  const { canvas, ctx, size } = fullCanvas();
  const cover = document.createElement("div");
  cover.className = "curtain";
  cover.append(canvas);
  document.body.append(cover);
  const { ground } = currentTheme();
  const begin = performance.now();
  let swapped = false;
  function frame(now: number) {
    const time = now - begin;
    if (time >= CLOSE && !swapped) {
      swapped = true;
      swap();
    }
    const t = swapped ? (time - CLOSE) / OPEN : 1 - time / CLOSE;
    if (t >= 1 && swapped) return cover.remove();
    paintTiles(ctx, size, point, ground, clamp(t));
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
