/**
 * Dashboard Client — typed helpers untuk Dashboard Aggregat API.
 *
 * Backend endpoints:
 *   GET /dashboard/overview           →  DashboardOverviewResponse
 *   GET /dashboard/beranda            →  DashboardBerandaResponse (R5, Beranda)
 *   GET /inventory/stock/summary       →  StockSummaryResponse
 *   GET /inventory/stock               →  InventoryStockItem[] (filter LOW/CRITICAL client-side)
 *   GET /transactions/summary/today    →  TodaySummaryResponse
 */
import { api, toQuery } from "@/app/lib/api";

export interface StockSummaryResponse {
  total_products: number;
  safe: number;
  low: number;
  critical: number;
  overstock: number;
  out_of_stock: number;
  /** null for a cashier (SPEC 4.6). */
  total_inventory_value: number | null;
}

export interface TodaySummaryResponse {
  date: string;
  /** Filter cabang; "GLOBAL" bila tanpa filter cabang. */
  branch_id: string;
  /** Filter toko; role cabang selalu tokonya sendiri, null = semua toko (admin/owner). */
  store_nbr: number | null;
  total_transactions: number;
  total_revenue: number;
}

export interface DashboardOverviewResponse {
  today: {
    revenue: number;
    transactions: number;
    items_sold: number;
  };
  inventory: StockSummaryResponse;
  model: {
    accuracy: number | null;
    metric_source: string | null;
  };
  branch_comparison: Array<{
    store_nbr: number;
    name: string;
    revenue: number;
    transactions: number;
    stock_health: number;
  }>;
  period_kpis: Array<{
    period: "today" | "week" | "month" | string;
    revenue: number;
    transactions: number;
  }>;
}

/* -------------------------------------------------------------------------
 * GET /dashboard/beranda (R5). Raw numbers; Beranda formats them
 * (`src/app/lib/beranda-view.ts`). Mirrors `backend/domains/dashboard/schemas.py`.
 * -----------------------------------------------------------------------*/

export interface BerandaHourBucket {
  hour: number;
  revenue: number;
  transactions: number;
  /** Yesterday in the same hour; the running hour only up to the same minute. */
  yesterday_revenue: number;
  /** The running hour (not finished yet). */
  is_partial: boolean;
}

export interface BerandaHourly {
  current_hour: number;
  /** From the earliest opening hour (or an earlier first sale) to the running hour. */
  buckets: BerandaHourBucket[];
  today_total: number;
  today_transactions: number;
  yesterday_same_time_total: number;
  /** Yesterday's transactions up to the same hour and minute (R6). */
  yesterday_same_time_transactions: number;
  /** today_total / yesterday_same_time_total - 1; null when yesterday is 0. */
  change_vs_yesterday: number | null;
}

export interface BerandaBranchDay {
  /** YYYY-MM-DD (WIB). */
  date: string;
  revenue: number;
  /** Median of the 4 previous same weekdays up to the same time; null below 4 days with data. */
  usual: number | null;
  /** revenue / usual; null when usual is null or 0. Shown as "—", never 0 %. */
  ratio: number | null;
  reference_days: number;
  is_today: boolean;
}

export interface BerandaBranchRow {
  store_nbr: number;
  name: string;
  today_revenue: number;
  /** Last sale today (ISO, WIB offset); null when none yet. */
  last_sale_at: string | null;
  days: BerandaBranchDay[];
}

export interface BerandaBranches7d {
  /** Six closed days and today, oldest first. */
  dates: string[];
  branches: BerandaBranchRow[];
  today_total: number;
}

export interface BerandaTopProduct {
  product_id: string;
  name: string;
  revenue: number;
  quantity: number;
  /** revenue / revenue of product number 1. */
  share_of_top: number;
}

export interface DashboardBerandaResponse {
  /** Reference time (ISO, WIB offset). */
  as_of: string;
  /** YYYY-MM-DD (WIB). */
  date: string;
  hourly: BerandaHourly;
  branches_7d: BerandaBranches7d;
  top_products_today: BerandaTopProduct[];
}

export interface InventoryStockItem {
  id: string;
  product_id: string;
  store_nbr: number;
  current_stock: number;
  min_stock: number;
  max_stock: number;
  reorder_point: number;
  location: string | null;
  status: string | null;
  product_name: string | null;
  product_sku: string | null;
  product_unit: string | null;
}

export const fetchStockSummary = (storeNbr?: number): Promise<StockSummaryResponse> =>
  api<StockSummaryResponse>("/inventory/stock/summary", {
    query: toQuery({ store_nbr: storeNbr }),
  });

export const fetchTodaySummary = (): Promise<TodaySummaryResponse> =>
  api<TodaySummaryResponse>("/transactions/summary/today");

export const fetchDashboardOverview = (params?: { store_nbr?: number }): Promise<DashboardOverviewResponse> =>
  api<DashboardOverviewResponse>("/dashboard/overview", {
    query: toQuery(params ?? {}),
  });

export const fetchDashboardBeranda = (params?: { store_nbr?: number }): Promise<DashboardBerandaResponse> =>
  api<DashboardBerandaResponse>("/dashboard/beranda", {
    query: toQuery(params ?? {}),
  });

/**
 * Has the store ever had a transaction? `GET /transactions/?limit=1` returns
 * the newest one (admin and owner only), so this is one indexed row, not a
 * scan. Beranda asks only when its 35-day window is empty, to tell a new store
 * (setup steps) from a store with older sales.
 */
export const fetchHasAnyTransaction = async (): Promise<boolean> => {
  const latest = await api<Array<{ id: string }>>("/transactions/", { query: toQuery({ limit: 1 }) });
  return latest.length > 0;
};

export const fetchLowStockAlerts = async (
  storeNbr?: number,
  limit = 100,
): Promise<InventoryStockItem[]> => {
  const items = await api<InventoryStockItem[]>("/inventory/stock", {
    query: toQuery({ store_nbr: storeNbr, limit }),
  });
  return items.filter((i) => i.status === "LOW" || i.status === "CRITICAL");
};
