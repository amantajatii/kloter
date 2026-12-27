import { useEffect, useRef } from "react";
import { currentTheme, letter, logoDots } from "./logo";

const SIZE = 84;
const ACROSS = 14;
const UNIT = SIZE / ACROSS;
const FRAME = 33;

/** A small logo in dots; a band of letters keeps running through it. */
function animate(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d")!;
  const density = Math.min(devicePixelRatio || 1, 2);
  canvas.width = canvas.height = SIZE * density;
  ctx.setTransform(density, 0, 0, density, canvas.width / 2, canvas.height / 2);
  ctx.font = `${UNIT * 1.4}px ui-monospace, Menlo, Consolas, monospace`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const dots = logoDots(SIZE, ACROSS, currentTheme());
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let raf = 0;
  let last = -FRAME;

  function draw(time: number) {
    ctx.clearRect(-SIZE / 2, -SIZE / 2, SIZE, SIZE);
    for (const { x, y, color, seed } of dots) {
      const behind = (((time / 1100 - (x + y) / (SIZE * 1.6)) % 1) + 1) % 1;
      ctx.fillStyle = color;
      ctx.globalAlpha = calm ? 1 : 1 - behind * 0.72;
      if (!calm && behind < 0.22) {
        ctx.fillText(letter(seed, time), x, y);
        continue;
      }
      ctx.beginPath();
      ctx.arc(x, y, UNIT * 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  function frame(time: number) {
    raf = requestAnimationFrame(frame);
    if (time - last < FRAME) return;
    last = time;
    draw(time);
  }
  if (calm) draw(0);
  else raf = requestAnimationFrame(frame);
  return () => cancelAnimationFrame(raf);
}

export function DotLoader({ label }: { label: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => animate(canvas.current!), []);
  return (
    <div className="loader" role="status">
      <canvas ref={canvas} aria-hidden="true" />
      <p>{label}</p>
    </div>
  );
}
