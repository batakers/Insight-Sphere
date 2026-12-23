import { api } from "@/app/lib/api";

export interface ServiceTier {
  /** From this quantity on, for the whole line. */
  min_quantity: number;
  price: number;
}

/** A product without stock (SPEC 4.8). */
export interface ServiceItem {
  id: string;
  sku: string;
  name: string;
  category: string;
  unit: string;
  /** Per unit, below the first tier. */
  price: number;
  /** null for a cashier, and when it is not filled in. */
  cost_price: number | null;
  /** By default this work goes into the queue. */
  needs_waiting: boolean;
  work_minutes: number | null;
  /** From the smallest quantity. */
  tiers: ServiceTier[];
  /** Branches that do not sell it now; branch roles only see their own. */
  off_branches: number[];
}

export interface ServiceUpdateRequest {
  name: string;
  category: string;
  unit: string;
  price: number;
  cost_price: number;
  needs_waiting: boolean;
  work_minutes: number | null;
  tiers: ServiceTier[];
}

export type ServiceCreateRequest = ServiceUpdateRequest & { sku: string };

export const fetchServices = () => api<ServiceItem[]>("/services");

/** Admin and owner only; the price counts in every branch. */
export const createService = (body: ServiceCreateRequest) => api<ServiceItem>("/services", { method: "POST", body });

export const updateService = (id: string, body: ServiceUpdateRequest) =>
  api<ServiceItem>(`/services/${id}`, { method: "PUT", body });

export const switchService = (id: string, storeNbr: number, enabled: boolean) =>
  api<ServiceItem>(`/services/${id}/branches/${storeNbr}`, { method: "PUT", body: { enabled } });
