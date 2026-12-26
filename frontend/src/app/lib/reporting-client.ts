/**
 * Reporting Client — typed helpers untuk Reporting / Export API.
 *
 * Backend endpoints:
 *   GET  /reporting/templates
 *   GET  /reporting/dashboard-stats
 *   GET  /reporting/sales-overview   (R7: omzet per cabang dan terlaris per periode)
 *   POST /reporting/export
 *   GET  /reporting/history
 */
import { api, toQuery } from "@/app/lib/api";

export type ExportType = "SALES" | "PREDICTION" | "PROFIT_LOSS" | "WASTAGE";
export type ExportFormat = "CSV" | "XLSX";
export type ExportPeriod = "week" | "month" | "quarter" | "year";

/** Periode kalender WIB untuk halaman Laporan. Minggu dimulai Senin. */
export type ReportPeriod = ExportPeriod;

/** Rentang tanggal WIB inklusif; `until` = jam terakhir yang dihitung pada `date_to` (null = sehari penuh). */
export interface SalesWindow {
  date_from: string;
  date_to: string;
  until: string | null;
}

export interface SalesFigures {
  revenue: number;
  transactions: number;
  /** revenue / transactions; null kalau belum ada transaksi. */
  average_ticket: number | null;
}

export interface SalesBranchRow {
  store_nbr: number;
  name: string;
  /** False untuk cabang nonaktif yang masih punya penjualan di jendela ini. */
  is_active: boolean;
  current: SalesFigures;
  compare: SalesFigures;
}

export interface SalesTopProduct {
  product_id: string;
  name: string;
  revenue: number;
  quantity: number;
  /** revenue / omzet barang nomor 1. */
  share_of_top: number;
}

/** One bar: a day (week, month, quarter) or a month (year). */
export interface SalesSeriesPoint {
  /** "2026-12-18" for a day, "2026-12" for a month. */
  key: string;
  date_from: string;
  revenue: number;
  transactions: number;
  /** Today or this month: counted up to `as_of`, not finished. */
  is_partial: boolean;
}

export interface SalesPaymentMethod {
  /** Method text as stored on the sale (CASH, QRIS, ...). */
  method: string;
  revenue: number;
  transactions: number;
}

export interface SalesOverviewResponse {
  /** The server's "now" (WIB). Every number of the current period is counted up to it. */
  as_of: string;
  period: ReportPeriod;
  windows: {
    /** Periode berjalan sampai `as_of`. */
    current: SalesWindow;
    /** Periode sebelumnya yang sejenis, sepanjang waktu yang sudah berjalan. */
    compare: SalesWindow;
    /** Seluruh periode sebelumnya (untuk rata-rata per hari atau per bulan). */
    previous: SalesWindow;
  };
  totals: {
    current: SalesFigures;
    compare: SalesFigures;
    previous: SalesFigures;
  };
  /** Urut nomor cabang. */
  branches: SalesBranchRow[];
  /** The part of `totals.current.revenue` that came from services; the rest is goods. */
  services_revenue: number;
  /** 5 barang dengan omzet terbesar di periode berjalan. */
  top_products: SalesTopProduct[];
  /** "day" for week, month, quarter; "month" for year. */
  series_unit: "day" | "month";
  /** Every day (or month) of the current period, empty ones included; the last is partial. */
  series: SalesSeriesPoint[];
  /** Revenue per payment method in the current period, largest first. */
  payment_methods: SalesPaymentMethod[];
  /** A stock manager waits until every drawer of the branch is counted (SPEC 4.3). */
  payment_methods_hidden?: boolean;
}

/**
 * One snapshot of the Laporan page. No `as_of`: the server counts up to its own
 * "now" and returns it, so every number on the page shares one cutoff.
 */
export const fetchSalesOverview = (
  params: { period: ReportPeriod; store_nbr?: number },
  options: { signal?: AbortSignal } = {},
): Promise<SalesOverviewResponse> =>
  api<SalesOverviewResponse>("/reporting/sales-overview", {
    query: toQuery(params),
    signal: options.signal,
  });

export interface TemplateInfo {
  export_type: ExportType;
  label: string;
  description: string;
  columns: string[];
}

export interface ExportHistoryItem {
  id: string;
  requested_by: string | null;
  export_type: ExportType;
  export_format: ExportFormat;
  period: ExportPeriod;
  store_nbr: number | null;
  row_count: number;
  filename: string;
  created_at: string;
}

export interface ExportRequestPayload {
  export_type: ExportType;
  period: ExportPeriod;
  export_format: ExportFormat;
  store_nbr?: number;
}

export interface ExportDownloadResult {
  blob: Blob;
  filename: string;
  rowCount: number;
}

export interface ReportingDashboardStatsResponse {
  revenue: number;
  transactions: number;
  average_order_value: number;
  gross_margin: number;
  inventory_value: number;
  low_stock_count: number;
}

const parseFilename = (contentDisposition: string | null, fallback: string) => {
  if (!contentDisposition) return fallback;

  const match = /filename="?([^";]+)"?/i.exec(contentDisposition);
  return match?.[1] ?? fallback;
};

export const fetchReportTemplates = (): Promise<TemplateInfo[]> =>
  api<TemplateInfo[]>("/reporting/templates");

export const fetchExportHistory = (limit = 20): Promise<ExportHistoryItem[]> =>
  api<ExportHistoryItem[]>("/reporting/history", {
    query: toQuery({ limit }),
  });

export const fetchReportingDashboardStats = (params?: {
  period?: ExportPeriod;
  store_nbr?: number;
}): Promise<ReportingDashboardStatsResponse> =>
  api<ReportingDashboardStatsResponse>("/reporting/dashboard-stats", {
    query: toQuery(params ?? {}),
  });

export const exportReport = async (payload: ExportRequestPayload): Promise<ExportDownloadResult> => {
  const response = await api.raw<Blob, "blob">("/reporting/export", {
    method: "POST",
    headers: {
      Accept: "*/*",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
    responseType: "blob",
    timeout: 60_000,
  });

  const blob = response._data;
  if (!blob) throw new Error("Export failed: empty response body");
  const filename = parseFilename(
    response.headers.get("Content-Disposition"),
    `${payload.export_type.toLowerCase()}_${payload.period}.${payload.export_format.toLowerCase()}`,
  );
  const rowCount = Number(response.headers.get("X-Row-Count") ?? 0);

  return { blob, filename, rowCount };
};

export const saveBlobAsFile = (blob: Blob, filename: string) => {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
};
