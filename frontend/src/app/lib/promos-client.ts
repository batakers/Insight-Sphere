import { api } from "./api";

export type PromoKind = "percent" | "amount";
export type PromoTarget = "product" | "category" | "service";
export type PromoStatus = "scheduled" | "running" | "finished";

/** A promo that runs now in one branch, as the cashier needs it. */
export interface ActivePromo {
  id: string;
  name: string;
  kind: PromoKind;
  /** Percent, or rupiah per unit. */
  value: number;
  product_ids: string[];
  categories: string[];
}

export interface PromoItem {
  id: string;
  name: string;
  kind: PromoKind;
  value: number;
  target: PromoTarget;
  /** In the list only the first one; `fetchPromo` has them all. */
  products: { id: string; name: string; unit: string }[];
  /** In the list only the first one. */
  categories: string[];
  /** How many items, services, or categories there are. */
  target_count: number;
  /** Empty means every branch. */
  store_nbrs: number[];
  starts_at: string;
  ends_at: string;
  status: PromoStatus;
  sold_quantity: number;
  promo_amount: number;
}

export interface PromoRequest {
  name: string;
  kind: PromoKind;
  value: number;
  target: PromoTarget;
  product_ids: string[];
  categories: string[];
  store_nbrs: number[];
  starts_at: string;
  ends_at: string;
}

export function fetchActivePromos(storeNbr: number): Promise<ActivePromo[]> {
  return api<ActivePromo[]>("/promos/active", { query: { store_nbr: storeNbr } });
}

export function fetchPromos(): Promise<{ items: PromoItem[]; month_amount: number }> {
  return api("/promos");
}

/** One promo with everything it is for. */
export function fetchPromo(id: string): Promise<PromoItem> {
  return api<PromoItem>(`/promos/${id}`);
}

export function createPromo(body: PromoRequest): Promise<PromoItem> {
  return api<PromoItem>("/promos", { method: "POST", body });
}

export function updatePromo(id: string, body: PromoRequest): Promise<PromoItem> {
  return api<PromoItem>(`/promos/${id}`, { method: "PUT", body });
}

/** Ends a running promo now, or cancels one that has not started. */
export function stopPromo(id: string): Promise<void> {
  return api<void>(`/promos/${id}/stop`, { method: "POST" });
}
