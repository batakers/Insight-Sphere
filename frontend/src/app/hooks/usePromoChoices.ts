"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServices } from "@/app/hooks/useLayanan";
import { api } from "@/app/lib/api";
import { fetchAllPages } from "@/app/lib/paging";
import type { PromoTarget } from "@/app/lib/promos-client";

/** Something a promo can be for, with a price for the preview. */
export interface PromoOption {
  id: string;
  label: string;
  category: string;
  price: number;
}

interface ProductRow {
  id: string;
  name: string;
  category?: string | null;
  base_price: number;
}

const PAGE_SIZE = 500;

function fetchGoods(): Promise<ProductRow[]> {
  return fetchAllPages(
    (skip, limit) => api<ProductRow[]>("/inventory/products", { query: { is_active: true, skip, limit } }),
    PAGE_SIZE,
  );
}

/** Goods and services for the picker of the promo form; null while loading. */
export function usePromoChoices(enabled: boolean): Record<Exclude<PromoTarget, "category">, PromoOption[]> | null {
  const goods = useQuery({ queryKey: ["promo-goods"], queryFn: fetchGoods, enabled, staleTime: 60_000 });
  const { services } = useServices(enabled);
  return useMemo(
    () =>
      goods.data && services
        ? {
            product: goods.data.map((row) => ({
              id: row.id,
              label: row.name,
              category: row.category ?? "",
              price: row.base_price,
            })),
            service: services.map((row) => ({
              id: row.id,
              label: row.name,
              category: row.category,
              price: row.price,
            })),
          }
        : null,
    [goods.data, services],
  );
}
