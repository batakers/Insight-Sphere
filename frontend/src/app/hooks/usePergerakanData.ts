"use client";

import { useCallback, useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "@/app/lib/api";
import {
  fetchStockMovements,
  fetchTransferDestinations,
  recordStockMovement,
  recordStockTransfer,
  type StockMovementItem,
  type StockMovementList,
  type StockMovementQuery,
  type StockMovementRequest,
  type StockTransferRequest,
  type TransferDestination,
} from "@/app/lib/inventory-client";
import { classifyMovementError, GERAK_RULES, type MovementFailure } from "@/app/lib/pergerakan-view";

export const MOVEMENTS_KEY = ["stock-movements"] as const;

const MINUTE_MS = 60_000;

export interface PergerakanDataState {
  /** null until this request was answered once. */
  list: StockMovementList | null;
  /** `list` still answers the previous filter or page. */
  isStale: boolean;
  isLoading: boolean;
  /** The latest attempt failed. Old rows stay on screen. */
  isError: boolean;
  /** When the rows on screen arrived (device clock, ms). */
  updatedAt: number | null;
  /** "Coba lagi" is running. */
  isRetrying: boolean;
  retry: () => void;
}

interface PergerakanDataInput {
  query: StockMovementQuery;
  /** Signed-in account: keeps one account's answers out of another's screen. */
  selfId: string | null;
  /** Today refreshes every minute, a past day does not. */
  isToday: boolean;
  enabled: boolean;
}

/** One page of movements, already filtered by the server. */
export function usePergerakanData({ query, selfId, isToday, enabled }: PergerakanDataInput): PergerakanDataState {
  const [isRetrying, setIsRetrying] = useState(false);
  const result = useQuery({
    queryKey: [...MOVEMENTS_KEY, "list", selfId, query],
    queryFn: () => fetchStockMovements(query),
    enabled,
    staleTime: 30_000,
    placeholderData: keepPreviousData,
    refetchInterval: isToday ? MINUTE_MS : false,
    refetchOnWindowFocus: true,
  });

  const { refetch } = result;
  const retry = useCallback(() => {
    setIsRetrying(true);
    void refetch().finally(() => setIsRetrying(false));
  }, [refetch]);

  return {
    list: result.data ?? null,
    isStale: result.isPlaceholderData,
    isLoading: enabled && result.isPending,
    isError: enabled && result.isError,
    updatedAt: result.data !== undefined && result.dataUpdatedAt > 0 ? result.dataUpdatedAt : null,
    isRetrying,
    retry,
  };
}

export interface RecentMovementsState {
  items: StockMovementItem[] | null;
  isError: boolean;
}

/** Last movements of one product, from staff and cashier, for the product panel in Inventaris. */
export function useRecentMovements(
  productId: string | null,
  storeNbr: number | null,
  enabled: boolean,
): RecentMovementsState {
  const wanted = enabled && productId != null;
  const result = useQuery({
    queryKey: [...MOVEMENTS_KEY, "recent", productId, storeNbr ?? "all"],
    queryFn: () =>
      fetchStockMovements({
        product_id: productId ?? undefined,
        store_nbr: storeNbr ?? undefined,
        limit: GERAK_RULES.recentLimit,
      }),
    enabled: wanted,
    staleTime: 30_000,
  });
  return { items: result.data?.items ?? null, isError: wanted && result.isError };
}

export interface TransferDestinationsState {
  /** null until the server answered. */
  branches: TransferDestination[] | null;
  isError: boolean;
  retry: () => void;
}

/** Branches this item can go to. A stock manager has no other branch in the matrix, so the server is asked. */
export function useTransferDestinations(
  productId: string | null,
  fromStore: number | null,
  enabled: boolean,
): TransferDestinationsState {
  const wanted = enabled && productId != null && fromStore != null;
  const result = useQuery({
    queryKey: ["inventory", "transfer-destinations", productId, fromStore],
    queryFn: () => fetchTransferDestinations(productId ?? "", fromStore ?? 0),
    enabled: wanted,
  });
  return {
    branches: wanted ? (result.data ?? null) : null,
    isError: wanted && result.isError,
    retry: () => void result.refetch(),
  };
}

export type RecordResult = { ok: true; data: StockMovementItem } | { ok: false; failure: MovementFailure };
export type RecordMovement = (payload: StockMovementRequest | StockTransferRequest) => Promise<RecordResult>;

/**
 * Sends one record. A result comes back only after the server answered, so the
 * form says "saved" only then. The list and every stock number reload after a
 * record, and after a refusal, because then the stock on screen was old.
 */
export function useRecordMovement(): RecordMovement {
  const queryClient = useQueryClient();
  return useCallback(
    async (payload) => {
      let result: RecordResult;
      try {
        const data = await ("to_store" in payload ? recordStockTransfer(payload) : recordStockMovement(payload));
        result = { ok: true, data };
      } catch (error) {
        const failure =
          error instanceof ApiError ? classifyMovementError(error.status, error.raw) : classifyMovementError(0, null);
        result = { ok: false, failure };
      }
      void queryClient.invalidateQueries({ queryKey: MOVEMENTS_KEY });
      void queryClient.invalidateQueries({ queryKey: ["inventory"] });
      return result;
    },
    [queryClient],
  );
}
