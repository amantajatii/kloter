/** The arch and its doorway, drawn in a 32 by 32 box. */
export const LOGO =
  "M1 30V14Q1 6 16 1Q31 6 31 14V30H24V15Q24 10 16 8Q8 10 8 15V30ZM12 30V16L16 12L20 16V30Z";
const BOX = 32;
const LETTERS = "KLOTERUMRAHSTELLAR0123456789+:/";
const THEMES = {
  dark: { ground: "#08090b", from: [255, 98, 21], to: [255, 242, 142] },
  light: { ground: "#faf8f5", from: [122, 38, 10], to: [255, 98, 21] },
};
export type Theme = (typeof THEMES)[keyof typeof THEMES];

export const currentTheme = (): Theme =>
  THEMES[document.documentElement.dataset.theme === "light" ? "light" : "dark"];

/** Some panels stay dark on the light theme, and their dots with them. */
export const themeOf = (element: Element): Theme =>
  getComputedStyle(element).getPropertyValue("--dots") === "day"
    ? { ...THEMES.light, from: THEMES.light.to, to: THEMES.light.from }
    : THEMES.dark;

export const letter = (seed: number, time: number) =>
  LETTERS[Math.floor(seed * 997 + time / 90) % LETTERS.length];

export const shade = ({ from, to }: Theme, t: number) =>
  `rgb(${from.map((c, i) => Math.round(c + (to[i] - c) * t)).join()})`;

/** Points of a grid that fall inside the logo, measured from its centre. */
export function logoDots(size: number, across: number, theme: Theme) {
  const probe = document.createElement("canvas").getContext("2d")!;
  const logo = new Path2D(LOGO);
  const step = BOX / across;
  const cells = Array.from({ length: across * across }, (_, i) => ({
    x: ((i % across) + 0.5) * step,
    y: (Math.floor(i / across) + 0.5) * step,
  }));
  return cells
    .filter(({ x, y }) => probe.isPointInPath(logo, x, y))
    .map(({ x, y }) => ({
      x: (x / BOX - 0.5) * size,
      y: (y / BOX - 0.5) * size,
      color: shade(theme, 1 - y / BOX),
      seed: Math.random(),
    }));
}
