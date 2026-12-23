"use client";

import { useEffect, useState } from "react";
import { RETRY_EVERY_MS, serverState, type ServerState } from "@/app/lib/server-wake";
import { fetchPublicStore, type PublicStore } from "@/app/lib/settings-client";

/**
 * Nama toko dan tanda demo untuk layar masuk. Permintaan pertamanya juga
 * membangunkan server yang tertidur, lalu diulang sampai server menjawab.
 */
export function usePublicStore(): PublicStore & { server: ServerState } {
  const [store, setStore] = useState<PublicStore | null>(null);
  const [waitedMs, setWaitedMs] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let retry: number | undefined;
    const startedAt = Date.now();
    const clock = window.setInterval(() => setWaitedMs(Date.now() - startedAt), 500);
    const ask = async () => {
      const answer = await fetchPublicStore();
      if (cancelled) return;
      if (answer === null) {
        retry = window.setTimeout(() => void ask(), RETRY_EVERY_MS);
        return;
      }
      window.clearInterval(clock);
      setStore(answer);
    };
    void ask();
    return () => {
      cancelled = true;
      window.clearInterval(clock);
      window.clearTimeout(retry);
    };
  }, []);

  return {
    storeName: store?.storeName ?? null,
    isDemo: store?.isDemo ?? false,
    server: serverState({ answered: store !== null, waitedMs }),
  };
}
