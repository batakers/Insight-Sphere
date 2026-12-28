"use client";

import { useCallback, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "@/app/lib/api";
import { classifyPromoError, type PromoFailure } from "@/app/lib/promo-view";
import {
  createPromo,
  fetchActivePromos,
  fetchPromo,
  fetchPromos,
  stopPromo,
  updatePromo,
  type ActivePromo,
  type PromoItem,
  type PromoRequest,
} from "@/app/lib/promos-client";

/** Every promo query starts with this key, so one change reloads the page and the cashier. */
const PROMOS_KEY = ["promos"] as const;

/** Promos that run now in this branch; null until the server answered. A schedule can start any minute. */
export function useActivePromos(storeNbr: number | null): ActivePromo[] | null {
  const query = useQuery({
    queryKey: [...PROMOS_KEY, "active", storeNbr],
    queryFn: () => fetchActivePromos(storeNbr as number),
    enabled: storeNbr !== null,
    staleTime: 30_000,
    refetchInterval: 60_000,
  });
  return query.data ?? null;
}

export function usePromoList(enabled: boolean) {
  const [isRetrying, setIsRetrying] = useState(false);
  const query = useQuery({
    queryKey: [...PROMOS_KEY, "list"],
    queryFn: fetchPromos,
    enabled,
    staleTime: 30_000,
    refetchInterval: 60_000,
  });
  const { refetch } = query;
  const retry = useCallback(() => {
    setIsRetrying(true);
    void refetch().finally(() => setIsRetrying(false));
  }, [refetch]);
  return { list: query.data ?? null, isError: enabled && query.isError, isRetrying, retry };
}

/** Everything the chosen promo is for; the list only has the first item. */
export function usePromo(id: string | null) {
  const query = useQuery({
    queryKey: [...PROMOS_KEY, "detail", id],
    queryFn: () => fetchPromo(id as string),
    enabled: id !== null,
    staleTime: 30_000,
  });
  return { whole: query.data ?? null, isError: query.isError, isRetrying: query.isRefetching, retry: query.refetch };
}

export type PromoResult<Value> = { ok: true; value: Value } | { ok: false; failure: PromoFailure };

async function answer<Value>(request: Promise<Value>): Promise<PromoResult<Value>> {
  try {
    return { ok: true, value: await request };
  } catch (error) {
    const failure =
      error instanceof ApiError ? classifyPromoError(error.status, error.raw) : classifyPromoError(0, null);
    return { ok: false, failure };
  }
}

/** Changes wait for the server, then the list reloads. */
export function usePromoActions() {
  const queryClient = useQueryClient();
  const settle = useCallback(
    async <Value>(request: Promise<Value>) => {
      const result = await answer(request);
      await queryClient.invalidateQueries({ queryKey: PROMOS_KEY });
      return result;
    },
    [queryClient],
  );
  return {
    save: useCallback(
      (id: string | null, body: PromoRequest): Promise<PromoResult<PromoItem>> =>
        settle(id ? updatePromo(id, body) : createPromo(body)),
      [settle],
    ),
    stop: useCallback((id: string) => settle(stopPromo(id)), [settle]),
  };
}
