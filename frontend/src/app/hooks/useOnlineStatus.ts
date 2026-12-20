"use client";

import { useSyncExternalStore } from "react";

function subscribe(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

/**
 * Status koneksi internet perangkat ini, dari `navigator.onLine` dan event
 * `online`/`offline` browser. Di server dianggap tersambung.
 *
 * Ini satu-satunya status yang nyata saat ini. Status sinkron per cabang
 * menunggu fitur jualan offline (SPEC 3 dan 4.9).
 */
export function useOnlineStatus(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
}
