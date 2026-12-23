"use client";

import { useCallback, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/app/context/AuthContext";
import { useActiveBranchesQuery } from "@/app/hooks/useBranchName";
import { useBranchScope } from "@/app/hooks/useBranchScope";
import { QUEUE_KEY } from "@/app/hooks/useQueue";
import { fetchQueue } from "@/app/lib/queue-client";
import { hasWindowData, type BerandaAccess, type BerandaSources, type SourceStatus } from "@/app/lib/beranda-view";
import { fetchDashboardBeranda, fetchHasAnyTransaction, fetchStockSummary } from "@/app/lib/dashboard-client";
import { fetchCashSessionsSince } from "@/app/lib/finance-client";

const REFRESH_MS = 60_000;
/**
 * Cash shifts are listed newest `start_time` first. A shift closed today may
 * have started yesterday (a night shift, or one left open overnight), so the
 * window reaches two days back; anything older cannot have closed today
 * unless it was left open for days, which Shift & kas shows on its own.
 */
const CASH_WINDOW_MS = 2 * 24 * 60 * 60 * 1000;

export interface BerandaSourcesState {
  /** null until `GET /dashboard/beranda` answered once. */
  sources: BerandaSources | null;
  /** First load: an enabled source has neither data nor an error yet. */
  isLoading: boolean;
  /** The latest attempt of any enabled source failed. Old data stays. */
  isError: boolean;
  /** Per source, for marking only the panels it feeds (`buildStaleMarks`). */
  status: { beranda: SourceStatus; stock: SourceStatus; cash: SourceStatus; other: SourceStatus };
  /** "Coba lagi" is running. */
  isRetrying: boolean;
  retry: () => void;
}

const statusOf = (query: { isError: boolean; dataUpdatedAt: number; data?: unknown }, enabled: boolean): SourceStatus => ({
  failed: enabled && query.isError,
  updatedAt: query.data !== undefined && query.dataUpdatedAt > 0 ? query.dataUpdatedAt : null,
});

/**
 * Live data for Beranda (R6). Real sources only, each only when the role may
 * see it. The stock summary shares its query key with the sidebar badge
 * (`useStockAlertCount`), so both show the same number from one request.
 * Late answers of an older request are dropped by React Query.
 */
export function useBerandaSources(access: BerandaAccess, enabled: boolean): BerandaSourcesState {
  const { user } = useAuth();
  const storeNbr = useBranchScope().storeNbr ?? undefined;
  const live = enabled && Boolean(user);
  const [isRetrying, setIsRetrying] = useState(false);

  const beranda = useQuery({
    queryKey: ["dashboard", "beranda", storeNbr ?? "all"],
    queryFn: () => fetchDashboardBeranda({ store_nbr: storeNbr }),
    enabled: live,
    refetchInterval: REFRESH_MS,
  });
  const branches = useActiveBranchesQuery(live);
  const stock = useQuery({
    queryKey: ["inventory", "stock-summary", storeNbr ?? "all"],
    queryFn: () => fetchStockSummary(storeNbr),
    enabled: live && access.stock,
    refetchInterval: REFRESH_MS,
  });
  const cash = useQuery({
    queryKey: ["finance", "cash-sessions", "beranda"],
    queryFn: () => fetchCashSessionsSince(Date.now() - CASH_WINDOW_MS),
    enabled: live && access.cash,
    refetchInterval: REFRESH_MS,
  });
  // Same key as the Antrian page, so both show one answer.
  const queue = useQuery({
    queryKey: [...QUEUE_KEY, storeNbr ?? null],
    queryFn: () => fetchQueue(storeNbr ?? null),
    enabled: live,
    refetchInterval: REFRESH_MS,
  });
  // Only when the 35-day window is empty, and only for roles that may list
  // transactions: tells a new store (setup steps) from one with older sales.
  const askHistory = live && access.transactions && beranda.data != null && !hasWindowData(beranda.data);
  const history = useQuery({
    queryKey: ["transactions", "any"],
    queryFn: fetchHasAnyTransaction,
    enabled: askHistory,
    staleTime: 10 * 60_000,
  });

  const active = [
    beranda,
    branches,
    queue,
    ...(access.stock ? [stock] : []),
    ...(access.cash ? [cash] : []),
    ...(askHistory ? [history] : []),
  ];
  const isError = live && active.some((query) => query.isError);
  const isLoading = live && active.some((query) => query.isPending && !query.isError);

  const status = {
    beranda: statusOf(beranda, live),
    stock: statusOf(stock, live && access.stock),
    cash: statusOf(cash, live && access.cash),
    other: {
      failed: live && (branches.isError || queue.isError || (askHistory && history.isError)),
      updatedAt: null,
    },
  };

  const { refetch: refetchBeranda } = beranda;
  const { refetch: refetchBranches } = branches;
  const { refetch: refetchStock } = stock;
  const { refetch: refetchCash } = cash;
  const { refetch: refetchHistory } = history;
  const { refetch: refetchQueue } = queue;
  const retry = useCallback(() => {
    setIsRetrying(true);
    void Promise.allSettled([
      refetchBeranda(),
      refetchBranches(),
      refetchQueue(),
      access.stock ? refetchStock() : Promise.resolve(),
      access.cash ? refetchCash() : Promise.resolve(),
      askHistory ? refetchHistory() : Promise.resolve(),
    ]).finally(() => setIsRetrying(false));
  }, [access.cash, access.stock, askHistory, refetchBeranda, refetchBranches, refetchCash, refetchHistory, refetchQueue, refetchStock]);

  const sources = useMemo<BerandaSources | null>(
    () =>
      beranda.data
        ? {
            beranda: beranda.data,
            branches: branches.data ?? null,
            cashSessions: access.cash ? (cash.data?.items ?? null) : null,
            cashTruncated: access.cash ? (cash.data?.truncated ?? false) : false,
            stock: access.stock ? (stock.data ?? null) : null,
            queue: queue.data?.items ?? null,
            everSold: askHistory ? (history.data ?? null) : null,
          }
        : null,
    [access.cash, access.stock, askHistory, beranda.data, branches.data, cash.data, history.data, queue.data, stock.data],
  );

  return { sources, isLoading, isError, status, isRetrying, retry };
}
