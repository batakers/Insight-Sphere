"use client";

import { useCallback, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useDebounce } from "@/app/hooks/useDebounce";
import { isDemoDataEnabled } from "@/app/lib/demo-mode";
import { fetchCashSession } from "@/app/lib/finance-client";
import { RIWAYAT_RULES, type RiwayatFilter } from "@/app/lib/riwayat-view";
import { transactionService, type TransactionHistoryQuery } from "@/app/services/transactionService";
import type { TransactionDetail, TransactionHistoryPage } from "@/app/types/pos";

const MINUTE_MS = 60_000;

/** Sample sales answer in the server's shape, and only when `isDemoDataEnabled()`. */
async function readHistory(query: TransactionHistoryQuery): Promise<TransactionHistoryPage> {
  if (!isDemoDataEnabled()) return transactionService.fetchHistory(query);
  return (await import("@/app/demo/transactions")).demoHistory(query);
}

async function readDetail(id: string): Promise<TransactionDetail> {
  if (!isDemoDataEnabled()) return transactionService.fetchDetail(id);
  return (await import("@/app/demo/transactions")).demoDetail(id);
}

interface RiwayatDataInput {
  day: string;
  today: string;
  /** Every sale of one shift instead of one day. */
  shiftId: string | null;
  /** Signed-in account: keeps one account's sales out of another's screen. */
  selfId: string | null;
  filter: RiwayatFilter;
  page: number;
  enabled: boolean;
}

export interface RiwayatDataState {
  /** null until the first page of this day arrived. */
  data: TransactionHistoryPage | null;
  /** The rows belong to the previous filter or page while the new ones load. */
  isPrevious: boolean;
  isLoading: boolean;
  /** The latest attempt failed. Old rows of the same page stay on screen. */
  isError: boolean;
  /** When the sales on screen arrived (device clock, ms). */
  updatedAt: number | null;
  /** "Coba lagi" is running. */
  isRetrying: boolean;
  retry: () => void;
}

/** One page of Riwayat transaksi, filtered by the server. Today and shifts refresh every minute. */
export function useRiwayatData({
  day,
  today,
  shiftId,
  selfId,
  filter,
  page,
  enabled,
}: RiwayatDataInput): RiwayatDataState {
  const [isRetrying, setIsRetrying] = useState(false);
  const search = useDebounce(filter.query.trim(), RIWAYAT_RULES.searchDelayMs);
  const scope = shiftId ?? day;

  const history = useQuery({
    queryKey: ["riwayat", "list", selfId, scope, { ...filter, query: search, page }],
    queryFn: () =>
      readHistory({
        ...(shiftId ? { cash_session_id: shiftId } : { day }),
        tab: filter.tab,
        query: search || undefined,
        store_nbr: filter.storeNbr ?? undefined,
        cashier_id: filter.cashierId ?? undefined,
        limit: RIWAYAT_RULES.pageSize,
        offset: (page - 1) * RIWAYAT_RULES.pageSize,
      }),
    enabled,
    staleTime: 30_000,
    refetchInterval: shiftId || day === today ? MINUTE_MS : false,
    refetchOnWindowFocus: true,
    // Another filter or page keeps the old rows until the new ones arrive; another day or account does not.
    placeholderData: (previous, previousQuery) =>
      previousQuery?.queryKey[2] === selfId && previousQuery.queryKey[3] === scope ? previous : undefined,
  });

  const { refetch } = history;
  const retry = useCallback(() => {
    setIsRetrying(true);
    void refetch().finally(() => setIsRetrying(false));
  }, [refetch]);

  return {
    data: history.data ?? null,
    isPrevious: history.isPlaceholderData || search !== filter.query.trim(),
    isLoading: enabled && history.isPending,
    isError: history.isError,
    updatedAt: history.dataUpdatedAt || null,
    isRetrying,
    retry,
  };
}

export interface TransactionDetailState {
  detail: TransactionDetail | null;
  isError: boolean;
  isRetrying: boolean;
  retry: () => void;
}

/** The items of the sale in the panel. A recorded sale does not change, so it is asked once. */
export function useTransactionDetail(id: string | null, selfId: string | null): TransactionDetailState {
  const query = useQuery({
    queryKey: ["riwayat", "detail", selfId, id],
    queryFn: () => readDetail(id as string),
    enabled: id != null,
    staleTime: 5 * MINUTE_MS,
  });
  return {
    detail: query.data ?? null,
    isError: query.isError && query.data == null,
    isRetrying: query.isFetching,
    retry: () => void query.refetch(),
  };
}

/** Cashier, branch, and start of the shift named in the address. */
export function useShiftOfAddress(shiftId: string | null, selfId: string | null) {
  return useQuery({
    queryKey: ["riwayat", "shift", selfId, shiftId],
    queryFn: () => fetchCashSession(shiftId as string),
    enabled: shiftId != null && selfId != null,
    staleTime: 5 * MINUTE_MS,
  }).data;
}
