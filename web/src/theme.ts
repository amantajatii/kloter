import { useState } from "react";

export type Theme = "dark" | "light";
const KEY = "kloter-theme";
const REVEAL = 520;

/** index.html sets the saved theme before the first paint. */
const current = (): Theme =>
  document.documentElement.dataset.theme === "light" ? "light" : "dark";

function apply(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    // The choice still holds for this visit when storage is blocked.
  }
}

/** Opens the new theme as a circle that grows from the button. */
function reveal(theme: Theme, x: number, y: number) {
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (calm || !document.startViewTransition) return apply(theme);
  const reach = Math.hypot(
    Math.max(x, innerWidth - x),
    Math.max(y, innerHeight - y),
  );
  const { ready } = document.startViewTransition(() => apply(theme));
  ready
    .then(() =>
      document.documentElement.animate(
        {
          clipPath: [
            `circle(0 at ${x}px ${y}px)`,
            `circle(${reach}px at ${x}px ${y}px)`,
          ],
        },
        {
          duration: REVEAL,
          easing: "cubic-bezier(0.65, 0, 0.35, 1)",
          pseudoElement: "::view-transition-new(root)",
        },
      ),
    )
    // Skipped when another change interrupts it; the theme is already set.
    .catch(() => undefined);
}

export function useTheme() {
  const [theme, set] = useState(current);
  function toggle(from: Element) {
    const next = theme === "dark" ? "light" : "dark";
    const box = from.getBoundingClientRect();
    set(next);
    reveal(next, box.left + box.width / 2, box.top + box.height / 2);
  }
  return { theme, toggle };
}
