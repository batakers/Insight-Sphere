/**
 * Prediksi Stok sample data — demo mode only
 * ===========================================
 * Shown only when `isDemoDataEnabled()` (NEXT_PUBLIC_ENABLE_DEMO_DATA=true).
 * Moved out of PrediksiStokPage (cek sisa desain lama, 21 Des 2026): the page
 * used to fall back to these supermarket rows whenever the API had no
 * predictions, even with demo data off (SPEC 4.10, AGENTS.md section 4).
 */

import type { CategoryTotal, ForecastRow, WeeklyDemandPoint } from "@/app/lib/prediksi-stok-view";

type Translate = (key: string) => string;

export function demoWeeklyDemand(t: Translate): WeeklyDemandPoint[] {
  return [
    { name: t("day.mon"), prediksi: 450 },
    { name: t("day.tue"), prediksi: 420 },
    { name: t("day.wed"), prediksi: 480 },
    { name: t("day.thu"), prediksi: 510 },
    { name: t("day.fri"), prediksi: 680 },
    { name: t("day.sat"), prediksi: 850 },
    { name: t("day.sun"), prediksi: 790 },
  ];
}

export function demoCategoryTotals(t: Translate): CategoryTotal[] {
  return [
    { name: t("cat.sembako"), next: 5200 },
    { name: t("cat.minuman"), next: 3800 },
    { name: t("cat.snack"), next: 3100 },
    { name: t("cat.dairy"), next: 1900 },
    { name: t("cat.frozen"), next: 850 },
    { name: t("cat.bakery"), next: 1400 },
  ];
}

export function demoForecastRows(t: Translate): ForecastRow[] {
  return [
    { id: "BR123", name: "Beras Premium 5kg", category: t("cat.sembako"), stock: 120, forecast7d: 450, forecast14d: 920, confidence: 96, priority: "Tinggi" as const, deadline: "18 Apr" },
    { id: "ID456", name: "Indomie Goreng Spc", category: t("cat.snack"), stock: 1560, forecast7d: 1200, forecast14d: 2300, confidence: 92, priority: "Rendah" as const, deadline: "25 Apr" },
    { id: "TS789", name: "Teh Botol Sosro", category: t("cat.minuman"), stock: 850, forecast7d: 900, forecast14d: 1850, confidence: 88, priority: "Tinggi" as const, deadline: "17 Apr" },
    { id: "SU012", name: "Susu Ultra 1L", category: t("cat.dairy"), stock: 45, forecast7d: 180, forecast14d: 350, confidence: 94, priority: "Tinggi" as const, deadline: "17 Apr" },
    { id: "CP345", name: "Chitato Original", category: t("cat.snack"), stock: 320, forecast7d: 310, forecast14d: 640, confidence: 85, priority: "Sedang" as const, deadline: "21 Apr" },
    { id: "GG678", name: "Gudang Garam Filter", category: t("cat.sembako"), stock: 110, forecast7d: 500, forecast14d: 950, confidence: 91, priority: "Tinggi" as const, deadline: "17 Apr" },
    { id: "MS910", name: "Minyak SunCo 2L", category: t("cat.sembako"), stock: 15, forecast7d: 120, forecast14d: 250, confidence: 98, priority: "Tinggi" as const, deadline: "16 Apr" },
    { id: "YB134", name: "Yakult Multipack", category: t("cat.dairy"), stock: 1200, forecast7d: 850, forecast14d: 1700, confidence: 89, priority: "Rendah" as const, deadline: "29 Apr" },
  ].map((row) => ({ rowKey: row.id, ...row }));
}

/** "Info Model" panel numbers (demo only; there is no model-info API yet). */
export const DEMO_MODEL_INFO = {
  modelName: "XGBoost Ensemble v3.2",
  accuracy: "94.3%",
  datasetSize: "128.4k",
  categoryCount: 8,
  lastTrained: "14 APR 26",
  nextSchedule: "21 APR 26",
} as const;
