"use client";

import { flushSync } from "react-dom";
import { useTheme } from "next-themes";
import { MOTION_MS } from "@/app/lib/motion";
import { blobFrames } from "@/app/lib/theme-blob";

/**
 * Light and dark mode. The new theme spreads out of the button that was pressed.
 * Browsers without view transitions, and people who chose reduced motion, get
 * the new theme at once.
 */
export function useThemeSwitch() {
  const { resolvedTheme, setTheme } = useTheme();
  const isDark = resolvedTheme === "dark";

  const toggle = (button?: Element) => {
    const apply = () => setTheme(isDark ? "light" : "dark");
    if (!document.startViewTransition || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      apply();
      return;
    }
    const root = document.documentElement;
    const viewport = { width: window.innerWidth, height: window.innerHeight };
    const box = button?.getBoundingClientRect();
    const origin = box ? { x: box.left + box.width / 2, y: box.top + box.height / 2 } : { x: viewport.width, y: 0 };

    root.dataset.themeSwitch = "";
    const transition = document.startViewTransition(() => flushSync(apply));
    transition.ready
      .then(() =>
        root.animate(
          { clipPath: blobFrames(origin, viewport) },
          { duration: MOTION_MS.theme, easing: "cubic-bezier(0.65, 0, 0.35, 1)", pseudoElement: "::view-transition-new(root)" },
        ),
      )
      // The browser skips the animation when the tab is hidden; the theme has changed anyway.
      .catch(() => undefined);
    void transition.finished.finally(() => delete root.dataset.themeSwitch);
  };

  return { isDark, toggle };
}
