"use client";

import { useTranslation } from "@/app/i18n";

/**
 * In place of a chart whose code did not arrive (no connection, or a new
 * version was put online), so the numbers around it stay on screen. Use it in
 * the `catch` of the import.
 */
export function ChartMissing() {
  const { t } = useTranslation();
  return <p className="m-0 text-body text-text-secondary">{t("chart.missing")}</p>;
}
