"use client";

import { useCallback, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "@/app/lib/api";
import { classifyServiceError, type LayananFailure } from "@/app/lib/layanan-view";
import {
  createService,
  fetchServices,
  switchService,
  updateService,
  type ServiceItem,
  type ServiceUpdateRequest,
} from "@/app/lib/services-client";

export const SERVICES_KEY = ["services"] as const;

/** Every service with its price tiers; the cashier and Inventaris share one answer. */
export function useServices(enabled: boolean) {
  const [isRetrying, setIsRetrying] = useState(false);
  const query = useQuery({ queryKey: SERVICES_KEY, queryFn: fetchServices, enabled, staleTime: 60_000 });
  const { refetch } = query;
  const retry = useCallback(() => {
    setIsRetrying(true);
    void refetch().finally(() => setIsRetrying(false));
  }, [refetch]);
  return { services: query.data ?? null, isError: enabled && query.isError, isRetrying, retry };
}

export type LayananResult = { ok: true; service: ServiceItem } | { ok: false; failure: LayananFailure };

async function answer(request: Promise<ServiceItem>): Promise<LayananResult> {
  try {
    return { ok: true, service: await request };
  } catch (error) {
    const failure =
      error instanceof ApiError ? classifyServiceError(error.status, error.raw) : classifyServiceError(0, null);
    return { ok: false, failure };
  }
}

/** Changes wait for the server, then the list reloads. */
export function useLayananActions() {
  const queryClient = useQueryClient();
  const settle = useCallback(
    async (request: Promise<ServiceItem>) => {
      const result = await answer(request);
      await queryClient.invalidateQueries({ queryKey: SERVICES_KEY });
      return result;
    },
    [queryClient],
  );
  return {
    save: useCallback(
      (id: string | null, sku: string, body: ServiceUpdateRequest) =>
        settle(id ? updateService(id, body) : createService({ ...body, sku })),
      [settle],
    ),
    setEnabled: useCallback(
      (id: string, storeNbr: number, enabled: boolean) => settle(switchService(id, storeNbr, enabled)),
      [settle],
    ),
  };
}
