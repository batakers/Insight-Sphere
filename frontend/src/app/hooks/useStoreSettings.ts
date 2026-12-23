"use client";

import { useCallback, useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "@/app/lib/api";
import {
  fetchPublicStoreName,
  fetchStoreSettings,
  saveStoreSettings,
  type StoreSettings,
  type StoreSettingsValues,
} from "@/app/lib/settings-client";

const SETTINGS_KEY = ["store-settings"] as const;

/** Store and receipt settings; they change rarely, so every page shares one answer. */
export function useStoreSettings(enabled = true) {
  const query = useQuery({
    queryKey: SETTINGS_KEY,
    queryFn: fetchStoreSettings,
    enabled,
    staleTime: 5 * 60_000,
  });
  return { settings: query.data ?? null, isError: query.isError, retry: () => void query.refetch() };
}

export type SaveSettingsResult =
  | { ok: true; settings: StoreSettings }
  | { ok: false; reason: "forbidden" | "session" | "network" | "server" };

export function useSaveStoreSettings() {
  const queryClient = useQueryClient();
  return useCallback(
    async (values: StoreSettingsValues): Promise<SaveSettingsResult> => {
      try {
        const settings = await saveStoreSettings(values);
        queryClient.setQueryData(SETTINGS_KEY, settings);
        return { ok: true, settings };
      } catch (error) {
        const status = error instanceof ApiError ? error.status : 0;
        if (status === 401) return { ok: false, reason: "session" };
        if (status === 403) return { ok: false, reason: "forbidden" };
        return { ok: false, reason: status === 0 || status >= 502 ? "network" : "server" };
      }
    },
    [queryClient],
  );
}

/** The store name on the sign-in page. It appears when the server answers and never holds the form back. */
export function usePublicStoreName(): string | null {
  const [name, setName] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    void fetchPublicStoreName().then((next) => {
      if (!cancelled) setName(next);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return name;
}
