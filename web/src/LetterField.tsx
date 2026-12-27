import { useEffect, useRef } from "react";
import { letter } from "./logo";

const CELL = 88;
const FADE = 1500;

/** Every square the cursor crosses keeps a glowing letter for a moment. */
function trail(canvas: HTMLCanvasElement) {
  const pen = canvas.getContext("2d")!;
  const visited = new Map<string, { x: number; y: number; at: number }>();
  let raf = 0;

  function frame(now: number) {
    const density = Math.min(devicePixelRatio || 1, 2);
    const { clientWidth: width, clientHeight: height } = canvas;
    canvas.width = width * density;
    canvas.height = height * density;
    pen.scale(density, density);
    pen.font = "500 26px ui-monospace, Menlo, Consolas, monospace";
    pen.textAlign = "center";
    pen.textBaseline = "middle";
    pen.fillStyle = "#ff6215";
    for (const [key, { x, y, at }] of visited) {
      const left = 1 - (now - at) / FADE;
      if (left <= 0) {
        visited.delete(key);
        continue;
      }
      pen.globalAlpha = left * 0.2;
      pen.fillRect(x * CELL, y * CELL, CELL - 1, CELL - 1);
      pen.globalAlpha = left;
      const seed = ((x * 7 + y * 13) % 29) / 29;
      pen.fillText(
        letter(seed, left > 0.7 ? now : at),
        (x + 0.5) * CELL,
        (y + 0.5) * CELL,
      );
    }
    raf = visited.size ? requestAnimationFrame(frame) : 0;
  }
  function follow({ clientX, clientY }: PointerEvent) {
    const box = canvas.getBoundingClientRect();
    const inside =
      clientX >= box.left &&
      clientX < box.right &&
      clientY >= box.top &&
      clientY < box.bottom;
    if (!inside) return;
    const x = Math.floor((clientX - box.left) / CELL);
    const y = Math.floor((clientY - box.top) / CELL);
    visited.set(`${x},${y}`, { x, y, at: performance.now() });
    if (!raf) raf = requestAnimationFrame(frame);
  }

  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  addEventListener("pointermove", follow, { passive: true });
  return () => {
    cancelAnimationFrame(raf);
    removeEventListener("pointermove", follow);
  };
}

export function LetterField() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => trail(canvas.current!), []);
  return (
    <div className="field-ground" aria-hidden="true">
      <canvas ref={canvas} />
    </div>
  );
}
