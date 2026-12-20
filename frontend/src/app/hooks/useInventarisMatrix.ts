"use client";

import { useCallback, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/app/context/AuthContext";
import { fetchStockMatrix, type StockMatrixResponse } from "@/app/lib/inventory-client";

const REFRESH_MS = 60_000;

export interface InventarisMatrixState {
  /** null until `GET /inventory/stock/matrix` answered once. */
  matrix: StockMatrixResponse | null;
  /** First load: no data and no error yet. */
  isLoading: boolean;
  /** The latest attempt failed. Old data stays on screen. */
  isError: boolean;
  /** When the data on screen arrived (device clock, ms), for "per 14.12". */
  updatedAt: number | null;
  /** "Coba lagi" is running. */
  isRetrying: boolean;
  retry: () => void;
}

/**
 * Live data for Inventaris (R8): one request for products × branches. The
 * server scopes branch roles to their own branch. Late answers of an older
 * request are dropped by React Query.
 */
export function useInventarisMatrix(enabled: boolean): InventarisMatrixState {
  const { user } = useAuth();
  const storeNbr = user?.storeNbr ?? undefined;
  const live = enabled && Boolean(user);
  const [isRetrying, setIsRetrying] = useState(false);

  const query = useQuery({
    queryKey: ["inventory", "stock-matrix", storeNbr ?? "all"],
    queryFn: () => fetchStockMatrix(storeNbr),
    enabled: live,
    refetchInterval: REFRESH_MS,
  });

  const { refetch } = query;
  const retry = useCallback(() => {
    setIsRetrying(true);
    void refetch().finally(() => setIsRetrying(false));
  }, [refetch]);

  return {
    matrix: query.data ?? null,
    isLoading: live && query.isPending && !query.isError,
    isError: live && query.isError,
    updatedAt: query.data !== undefined && query.dataUpdatedAt > 0 ? query.dataUpdatedAt : null,
    isRetrying,
    retry,
  };
}
