import { lowerCurtain } from "./curtain";
import { currentTheme, letter, logoDots, type Theme } from "./logo";
import { clamp, fullCanvas, paintTiles } from "./tiles";

const GATHER = 1300;
const HOLD = 420;
const LEAVE = 760;
const FLIGHT = 0.62;
const ACROSS = 34;

type Grain = {
  x: number;
  y: number;
  startX: number;
  startY: number;
  /** Bends the way in, so the grains swirl instead of marching. */
  bend: number;
  delay: number;
  color: string;
  seed: number;
};

const easeInOut = (t: number) =>
  t < 0.5 ? 4 * t * t * t : 1 - (2 - 2 * t) ** 3 / 2;
const logoSize = (width: number, height: number) =>
  Math.min(width * 0.56, height * 0.42, 340);

/** Scatters the logo's dots over the screen and gives each a way back. */
function scatter(width: number, height: number, theme: Theme): Grain[] {
  return logoDots(logoSize(width, height), ACROSS, theme).map((dot) => {
    const angle = Math.random() * Math.PI * 2;
    const far = Math.max(width, height) * (0.12 + Math.random() * 0.46);
    return {
      ...dot,
      x: width / 2 + dot.x,
      y: height / 2 + dot.y,
      startX: width / 2 + Math.cos(angle) * far,
      startY: height / 2 + Math.sin(angle) * far,
      bend: (Math.random() - 0.3) * 1.6,
      delay: Math.random() * (1 - FLIGHT),
    };
  });
}

function createStage() {
  const { canvas, ctx, size } = fullCanvas();
  const label = document.createElement("p");
  const root = document.createElement("div");
  root.className = "curtain";
  label.className = "curtain-label";
  label.setAttribute("role", "status");
  label.textContent = "Loading Kloter";
  root.append(canvas, label);
  document.body.append(root);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  return { root, ctx, ...size };
}
type Stage = ReturnType<typeof createStage>;

function paintGrain(
  { ctx, width, height }: Stage,
  grain: Grain,
  arrived: number,
  leaving: number,
  time: number,
  unit: number,
) {
  const swirl = Math.sin(arrived * Math.PI) * grain.bend * 90;
  const push = leaving * leaving * 5;
  const dx = grain.x - width / 2;
  const dy = grain.y - height / 2;
  // Until a grain sets off it floats in place.
  const float = (1 - arrived) * 16;
  const drift = time / 380 + grain.seed * 40;
  const x =
    grain.startX +
    (grain.x - grain.startX) * arrived +
    swirl +
    Math.cos(drift) * float;
  const y =
    grain.startY +
    (grain.y - grain.startY) * arrived -
    swirl +
    Math.sin(drift) * float;
  // A band of light runs through the finished logo and turns dots to letters.
  const band = Math.abs(((dx + dy) / 260 + 2 - time / 520) % 2);
  const spelled = arrived < 0.97 || leaving > 0 || band < 0.16;
  ctx.globalAlpha =
    clamp(time / 260) * clamp(arrived * 3 + 0.6) * (1 - leaving);
  ctx.fillStyle = grain.color;
  if (spelled) {
    ctx.fillText(letter(grain.seed, time), x + dx * push, y + dy * push);
    return;
  }
  ctx.beginPath();
  ctx.arc(x, y, unit * 0.42, 0, Math.PI * 2);
  ctx.fill();
}

/** Resolves once the page may show; `ready` keeps the logo up until then. */
function play(ready: Promise<unknown>) {
  const theme = currentTheme();
  const stage = createStage();
  const grains = scatter(stage.width, stage.height, theme);
  const unit = logoSize(stage.width, stage.height) / ACROSS;
  const middle = { x: stage.width / 2, y: stage.height / 2 };
  stage.ctx.font = `${unit * 1.35}px ui-monospace, Menlo, Consolas, monospace`;
  const raise = lowerCurtain();
  const begin = performance.now();
  let loaded = false;
  let leaveAt = Infinity;
  void ready.then(() => {
    loaded = true;
  });
  const skip = () => {
    if (loaded) leaveAt = Math.min(leaveAt, performance.now());
  };
  const skips = ["pointerdown", "keydown", "wheel", "touchmove"] as const;
  skips.forEach((name) => addEventListener(name, skip, { passive: true }));

  function frame(now: number) {
    const time = now - begin;
    if (loaded && time > GATHER + HOLD) leaveAt = Math.min(leaveAt, now);
    const leaving = clamp((now - leaveAt) / LEAVE);
    if (leaving === 1) {
      skips.forEach((name) => removeEventListener(name, skip));
      stage.root.remove();
      return;
    }
    if (leaving > 0.25) raise();
    paintTiles(stage.ctx, stage, middle, theme.ground, leaving);
    const progress = clamp(time / GATHER);
    for (const grain of grains) {
      const arrived = easeInOut(clamp((progress - grain.delay) / FLIGHT));
      paintGrain(stage, grain, arrived, leaving, time, unit);
    }
    stage.ctx.globalAlpha = 1;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

const app = import("./main");
const onLanding = !/^#\/(app|new|vault\/)/.test(location.hash);
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
if (onLanding && !calm) play(app);
app.catch(() => {
  document.querySelector(".curtain")?.remove();
  document.getElementById("root")!.textContent =
    "Kloter could not load. Check your connection and refresh the page.";
});
