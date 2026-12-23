"use client";

import { useCallback, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { fetchBatches } from "@/app/lib/mlops-client";

/** The nightly runs and the accuracy of the demo model. */
export function useBatches() {
  const [isRetrying, setIsRetrying] = useState(false);
  const query = useQuery({ queryKey: ["ai-batches"], queryFn: fetchBatches, staleTime: 60_000 });
  const { refetch } = query;
  const retry = useCallback(() => {
    setIsRetrying(true);
    void refetch().finally(() => setIsRetrying(false));
  }, [refetch]);
  return { batches: query.data ?? null, isError: query.isError, isRetrying, retry };
}
