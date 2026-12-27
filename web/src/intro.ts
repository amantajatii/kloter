import { lowerCurtain } from "./curtain";
import { LOGO, LOGO_SIZE } from "./logo";

const GATHER = 1300;
const HOLD = 420;
const LEAVE = 760;
const FLIGHT = 0.62;
const TILE = 22;
const LETTERS = "KLOTERUMRAHSTELLAR0123456789+:/";
const THEMES = {
  dark: { ground: "#08090b", from: [255, 98, 21], to: [255, 242, 142] },
  light: { ground: "#faf8f5", from: [122, 38, 10], to: [255, 98, 21] },
};
type Theme = (typeof THEMES)[keyof typeof THEMES];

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

const clamp = (n: number) => Math.min(1, Math.max(0, n));
const easeInOut = (t: number) =>
  t < 0.5 ? 4 * t * t * t : 1 - (2 - 2 * t) ** 3 / 2;
const letter = (seed: number, time: number) =>
  LETTERS[Math.floor(seed * 997 + time / 90) % LETTERS.length];

function mix({ from, to }: Theme, t: number) {
  return `rgb(${from.map((c, i) => Math.round(c + (to[i] - c) * t)).join()})`;
}

/** One grain for every point of a fine grid that falls inside the logo. */
function gather(width: number, height: number, theme: Theme): Grain[] {
  const probe = document.createElement("canvas").getContext("2d")!;
  const logo = new Path2D(LOGO);
  const size = Math.min(width * 0.56, height * 0.42, 340);
  const across = 34;
  const step = LOGO_SIZE / across;
  const scale = size / LOGO_SIZE;
  const grains: Grain[] = [];
  for (let row = 0; row < across; row++) {
    for (let col = 0; col < across; col++) {
      const x = (col + 0.5) * step;
      const y = (row + 0.5) * step;
      if (!probe.isPointInPath(logo, x, y)) continue;
      const angle = Math.random() * Math.PI * 2;
      const far = Math.max(width, height) * (0.12 + Math.random() * 0.46);
      grains.push({
        x: width / 2 + (x - LOGO_SIZE / 2) * scale,
        y: height / 2 + (y - LOGO_SIZE / 2) * scale,
        startX: width / 2 + Math.cos(angle) * far,
        startY: height / 2 + Math.sin(angle) * far,
        bend: (Math.random() - 0.3) * 1.6,
        delay: Math.random() * (1 - FLIGHT),
        color: mix(theme, 1 - y / LOGO_SIZE),
        seed: Math.random(),
      });
    }
  }
  return grains;
}

function createStage() {
  const canvas = document.createElement("canvas");
  const label = document.createElement("p");
  const root = document.createElement("div");
  root.className = "curtain";
  label.className = "curtain-label";
  label.setAttribute("role", "status");
  label.textContent = "Loading Kloter";
  canvas.setAttribute("aria-hidden", "true");
  root.append(canvas, label);
  document.body.append(root);
  const density = Math.min(devicePixelRatio || 1, 2);
  canvas.width = innerWidth * density;
  canvas.height = innerHeight * density;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(density, density);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  return { root, ctx, width: innerWidth, height: innerHeight };
}
type Stage = ReturnType<typeof createStage>;

/** The ground breaks up into tiles, from the logo outwards. */
function paintGround({ ctx, width, height }: Stage, color: string, t: number) {
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = color;
  if (t === 0) return ctx.fillRect(0, 0, width, height);
  const reach = Math.hypot(width, height) / 2;
  for (let y = 0; y < height; y += TILE) {
    for (let x = 0; x < width; x += TILE) {
      const away = Math.hypot(x - width / 2, y - height / 2) / reach;
      const left = clamp((away * 0.75 + 0.25 - t) * 5);
      if (left === 0) continue;
      const size = (TILE + 1) * left;
      const inset = (TILE - size) / 2;
      ctx.fillRect(x + inset, y + inset, size, size);
    }
  }
}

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
  const dark = document.documentElement.dataset.theme !== "light";
  const theme = dark ? THEMES.dark : THEMES.light;
  const stage = createStage();
  const grains = gather(stage.width, stage.height, theme);
  const unit = Math.min(stage.width * 0.56, stage.height * 0.42, 340) / 34;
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
    paintGround(stage, theme.ground, leaving);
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
