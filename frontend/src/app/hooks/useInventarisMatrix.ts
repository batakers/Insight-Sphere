"use client";

import { useCallback, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ApiError } from "@/app/lib/api";
import { shouldFetchMatrix, type InventarisAccess } from "@/app/lib/inventaris-view";
import { fetchStockMatrix, type StockMatrixResponse } from "@/app/lib/inventory-client";

/** Stock changes slowly; focus brings fresh numbers, and a slow poll covers an open tab. */
const REFRESH_MS = 5 * 60_000;

export interface InventarisMatrixState {
  /** null until `GET /inventory/stock/matrix` answered once. */
  matrix: StockMatrixResponse | null;
  /** First load: no data and no error yet. */
  isLoading: boolean;
  /** The latest attempt failed. Old data stays on screen. */
  isError: boolean;
  /** HTTP status of the failed request (403 = not this branch); null for a network error. */
  errorStatus: number | null;
  /** When the data on screen arrived (device clock, ms), for "per 14.12". */
  updatedAt: number | null;
  /** "Coba lagi" is running. */
  isRetrying: boolean;
  retry: () => void;
}

/**
 * Live data for Inventaris (R8): one request for products × branches. The
 * server scopes stock managers to their own branch; a stock manager without a
 * branch is not asked at all (the answer could only be 403). Late answers of an
 * older request are dropped by React Query.
 */
export function useInventarisMatrix(enabled: boolean, access: InventarisAccess): InventarisMatrixState {
  const storeNbr = access.storeNbr ?? undefined;
  const live = enabled && shouldFetchMatrix(access);
  const [isRetrying, setIsRetrying] = useState(false);

  const query = useQuery({
    queryKey: ["inventory", "stock-matrix", storeNbr ?? "all"],
    queryFn: () => fetchStockMatrix(storeNbr),
    enabled: live,
    refetchOnWindowFocus: true,
    refetchInterval: REFRESH_MS,
  });

  const { refetch } = query;
  const retry = useCallback(() => {
    setIsRetrying(true);
    void refetch().finally(() => setIsRetrying(false));
  }, [refetch]);

  const isError = live && query.isError;
  return {
    matrix: query.data ?? null,
    isLoading: live && query.isPending && !query.isError,
    isError,
    errorStatus: isError && query.error instanceof ApiError ? query.error.status : null,
    updatedAt: query.data !== undefined && query.dataUpdatedAt > 0 ? query.dataUpdatedAt : null,
    isRetrying,
    retry,
  };
}
