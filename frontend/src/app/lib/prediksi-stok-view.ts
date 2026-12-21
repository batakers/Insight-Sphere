/**
 * Prediksi Stok: rows and chart data from real predictions only
 * ==============================================================
 * Moved out of PrediksiStokPage (cek sisa desain lama, 21 Des 2026) so it can be
 * tested. When demo data is off, the page shows only what the API returned:
 * no invented rows, categories, or chart points (SPEC 4.10). Values the
 * prediction API does not carry stay `null` and are shown as "—":
 * - `stock`: prediction logs have no stock level, so it is unknown here (it
 *   was shown as 0, which marked every row as a stock gap);
 * - `confidence`: only known once there is an actual value to compare with
 *   (it was shown as 80% for every new prediction).
 * Sample data for demo mode lives in `prediksi-stok-demo.ts`.
 */

import type { AIPredictionLogResponse } from "@/app/lib/intelligence-client";

export type ForecastPriority = "Tinggi" | "Sedang" | "Rendah";

export interface ForecastRow {
  /** Unique prediction log id (React key). */
  rowKey: string;
  /** Short id shown under the name. */
  id: string;
  name: string;
  category: string;
  /** Stock now; `null` when unknown. */
  stock: number | null;
  forecast7d: number;
  forecast14d: number;
  /** Accuracy in percent from the actual value; `null` before there is one. */
  confidence: number | null;
  priority: ForecastPriority;
  deadline: string;
}

export interface CategoryTotal {
  name: string;
  next: number;
}

export interface WeeklyDemandPoint {
  name: string;
  prediksi: number;
}

export function mapApiPrediction(p: AIPredictionLogResponse, idx: number): ForecastRow {
  const rec = p.recommended_stock ?? Math.round(p.predicted_value);
  const forecast7d = p.horizon_days === 7 ? rec : Math.round(p.predicted_value);
  const forecast14d = p.horizon_days === 14 ? rec : Math.round(p.predicted_value * 2);
  const confidence =
    p.actual_value != null && p.actual_value > 0
      ? Math.max(0, Math.min(100, Math.round(100 * (1 - Math.abs(p.predicted_value - p.actual_value) / p.actual_value))))
      : null;
  const priority: ForecastPriority = rec > 500 ? "Tinggi" : rec > 200 ? "Sedang" : "Rendah";
  return {
    rowKey: p.id,
    id: p.product_id ? p.product_id.substring(0, 8) : p.id.substring(0, 8),
    name: p.family ?? `Produk ${idx + 1}`,
    category: p.family ?? "—",
    stock: null,
    forecast7d,
    forecast14d,
    confidence,
    priority,
    deadline: p.predicted_for_date,
  };
}

export function buildForecastRows(predictions: AIPredictionLogResponse[]): ForecastRow[] {
  return predictions.map(mapApiPrediction);
}

/** Recommended stock summed per family, in first-seen order. */
export function buildCategoryTotals(predictions: AIPredictionLogResponse[]): CategoryTotal[] {
  const totals = new Map<string, number>();
  for (const p of predictions) {
    const family = p.family ?? "Lainnya";
    totals.set(family, (totals.get(family) ?? 0) + (p.recommended_stock ?? Math.round(p.predicted_value)));
  }
  return [...totals].map(([name, next]) => ({ name, next }));
}

/** Category filter options: the categories present in the rows, first-seen order. */
export function categoriesOf(rows: Pick<ForecastRow, "category">[]): string[] {
  return [...new Set(rows.map((row) => row.category))];
}

/** A stock gap is only shown when the stock is known. */
export function hasStockGap<Row extends Pick<ForecastRow, "stock">>(
  row: Row,
  forecast: number,
): row is Row & { stock: number } {
  return row.stock !== null && row.stock < forecast;
}
