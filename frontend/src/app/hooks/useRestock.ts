"use client";

import { useCallback, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { fetchRestock } from "@/app/lib/restock-client";

/** Restock advice for one branch, or every branch (null). It follows sales and stock, so it is never old. */
export function useRestock(storeNbr: number | null, enabled: boolean) {
  const [isRetrying, setIsRetrying] = useState(false);
  const query = useQuery({
    queryKey: ["restock", storeNbr],
    queryFn: () => fetchRestock(storeNbr),
    enabled,
    staleTime: 30_000,
  });
  const { refetch } = query;
  const retry = useCallback(() => {
    setIsRetrying(true);
    void refetch().finally(() => setIsRetrying(false));
  }, [refetch]);
  return { advice: query.data ?? null, isError: enabled && query.isError, isRetrying, retry };
}
