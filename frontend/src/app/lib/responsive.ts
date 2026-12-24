import { useSyncExternalStore } from "react";

/** Tailwind's breakpoints as media queries. */
export const MEDIA = {
  sm: "(min-width: 640px)",
  md: "(min-width: 768px)",
  lg: "(min-width: 1024px)",
  xl: "(min-width: 1280px)",
} as const;

/** True from this width up; false on the server. */
export function useBreakpoint(breakpoint: keyof typeof MEDIA): boolean {
  const query = MEDIA[breakpoint];
  return useSyncExternalStore(
    (onChange) => {
      const media = window.matchMedia(query);
      media.addEventListener("change", onChange);
      return () => media.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}
