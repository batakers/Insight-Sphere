"use client";

import { useCallback, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { fetchForecasts, type Horizon } from "@/app/lib/ai-client";

/** The demo forecasts for one branch, or every branch (null). They change once a night. */
export function useForecasts(horizon: Horizon, storeNbr: number | null, enabled: boolean) {
  const [isRetrying, setIsRetrying] = useState(false);
  const query = useQuery({
    queryKey: ["ai-forecasts", horizon, storeNbr],
    queryFn: () => fetchForecasts(horizon, storeNbr),
    enabled,
    staleTime: 10 * 60_000,
    placeholderData: keepPreviousData,
  });
  const { refetch } = query;
  const retry = useCallback(() => {
    setIsRetrying(true);
    void refetch().finally(() => setIsRetrying(false));
  }, [refetch]);
  return { forecasts: query.data ?? null, isError: enabled && query.isError, isRetrying, retry };
}
