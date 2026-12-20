"use client";

import { useSyncExternalStore } from "react";

function subscribe() {
  return () => {};
}

/**
 * `false` while the server renders and during hydration, `true` after.
 *
 * Use it for values the server cannot know, such as the theme from
 * next-themes: render a neutral placeholder first, then the real value, so
 * the server HTML and the first client render match.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}
