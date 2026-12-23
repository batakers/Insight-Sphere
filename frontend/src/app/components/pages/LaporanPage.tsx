"use client";

/**
 * Laporan (R7, SPEC 7 Tahap 1R)
 * =============================
 * The page fetches; the components in `components/laporan/` only draw what
 * they receive. Every number is derived in `lib/laporan-view.ts`, which is
 * tested against a fixed payload (tests/ui/laporan-view.test.mjs).
 *
 * Real data only (SPEC 4.10), as one snapshot:
 *   - Every number (KPI cards, omzet per day, per-branch table, payment mix,
 *     Terlaris) comes from one `GET /reporting/sales-overview` answer, counted
 *     up to the server's own "now"; the header shows that `as_of`.
 *   - Unduh laporan: `POST /reporting/export` and `GET /reporting/history`.
 *   - Money uses `formatRupiahKpi`, the Beranda KPI formatter, so the same
 *     amount reads the same on both pages.
 *
 * Hidden, and why (written in SPEC R7 "Hasilnya"):
 *   - Laba kotor card and column: the sale does not record each item's cost,
 *     and today's product cost would rewrite history.
 *   - Tabs Laba rugi and Barang rusak: no on-screen API yet (only exports), so
 *     the page shows Penjualan without a tab bar.
 *   - Bandingkan menu: there is one comparison (the previous period of the same
 *     type at the same calendar position), so it is stated in the header line.
 *   - "Perkiraan isi" and "Unduh lagi" in the download panel: there is no row
 *     estimate API and past files are not stored.
 *
 * Deviations from the board, on purpose:
 *   - The download panel names the export's own range (the last 7/30/90/365
 *     days including today) because `/reporting/export` does not take the
 *     page's calendar period.
 *   - With three KPI cards, Omzet spans the first row on phones.
 */

import { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Download } from "lucide-react";
import { cn } from "@/app/lib/utils";
import { T } from "@/app/lib/typography";
import { useTranslation } from "@/app/i18n";
import { useAuth } from "@/app/context/AuthContext";
import { ROLE_SETS, hasRole } from "@/app/domain/constants";
import { formatNumber, formatRupiah, formatRupiahKpi } from "@/app/lib/format";
import { useBranchScope } from "@/app/hooks/useBranchScope";
import {
  exportReport,
  fetchExportHistory,
  saveBlobAsFile,
  type ExportFormat,
  type ExportPeriod,
  type ExportType,
  type ReportPeriod,
  type SalesOverviewResponse,
} from "@/app/lib/reporting-client";
import {
  EXPORT_DAYS,
  barLabels,
  branchSummary,
  buildBars,
  buildBranchRows,
  buildKpis,
  buildPaymentMix,
  buildServiceMix,
  buildTopProducts,
  exportWindow,
  formatAsOf,
  formatDateRange,
  formatStamp,
  formatTime,
  historyWindow,
  monthName,
  monthShort,
  pluralForm,
  quarterOf,
  screenState,
  showBranchTable,
  wibNow,
  type KpiCard,
  type KpiId,
  type Lang,
} from "@/app/lib/laporan-view";
import { useLaporanData } from "@/app/hooks/useLaporanData";
import { LaporanKpiCards } from "@/app/components/laporan/LaporanKpiCards";
import { OmzetBarChart } from "@/app/components/laporan/OmzetBarChart";
import { BranchTable } from "@/app/components/laporan/BranchTable";
import { MixCard } from "@/app/components/laporan/MixCard";
import { TopProductsCard } from "@/app/components/laporan/TopProductsCard";
import { DownloadPanel, type DownloadHistoryRow } from "@/app/components/laporan/DownloadPanel";
import { LaporanSkeleton } from "@/app/components/laporan/LaporanSkeleton";

const PERIODS: ReportPeriod[] = ["week", "month", "quarter", "year"];
/** Export types with a real file behind them that belong to this page. */
const EXPORT_TYPES: ExportType[] = ["SALES", "PROFIT_LOSS", "WASTAGE"];
const EXPORT_PERIODS: ExportPeriod[] = ["week", "month", "quarter", "year"];

type Translate = (key: string, params?: Record<string, string | number>) => string;

const numberLocale = (lang: Lang) => (lang === "EN" ? "en-US" : "id-ID");

const dayMonth = (day: string, lang: Lang) => `${Number(day.slice(8, 10))} ${monthShort(day, lang)}`;

/** "Desember 2026", "Kuartal 4 2026", "2026", "Minggu mulai 14 Des". */
function periodTitle(overview: SalesOverviewResponse, lang: Lang, t: Translate): string {
  const from = overview.windows.current.date_from;
  if (overview.period === "week") return t("lap.period_title.week", { date: dayMonth(from, lang) });
  if (overview.period === "month") return monthName(from, lang);
  if (overview.period === "quarter") return t("lap.period_title.quarter", { q: quarterOf(from), year: from.slice(0, 4) });
  return from.slice(0, 4);
}

/** One or two words for the comparison period: "Nov", "minggu lalu", "kuartal 3", "2025". */
function compareShort(overview: SalesOverviewResponse, lang: Lang, t: Translate): string {
  const from = overview.windows.compare.date_from;
  if (overview.period === "week") return t("lap.compare.week");
  if (overview.period === "month") return monthShort(from, lang);
  if (overview.period === "quarter") return t("lap.compare.quarter", { q: quarterOf(from) });
  return from.slice(0, 4);
}

export function LaporanPage() {
  const { t, lang } = useTranslation();
  const { role } = useAuth();
  const queryClient = useQueryClient();
  const canPickBranch = hasRole(ROLE_SETS.adminOwner, role);
  const canOpenKasir = hasRole(ROLE_SETS.operational, role);

  const [period, setPeriod] = useState<ReportPeriod>("month");
  const { picked: branchFilter, choose: setBranchFilter, branches } = useBranchScope();
  const storeNbr = branchFilter ?? undefined;
  const { data: overview, loading, error, retry } = useLaporanData(period, storeNbr);
  const state = screenState({ data: overview, loading, error });

  const historyQuery = useQuery({
    queryKey: ["reporting", "history", 5],
    queryFn: () => fetchExportHistory(5),
  });

  const [panelOpen, setPanelOpen] = useState(true);
  const [exportType, setExportType] = useState<ExportType>("SALES");
  const [exportFormat, setExportFormat] = useState<ExportFormat>("XLSX");
  /** null = follow the page's period preset. */
  const [exportPeriodChoice, setExportPeriodChoice] = useState<ExportPeriod | null>(null);
  const exportPeriod = exportPeriodChoice ?? period;
  const [exportBusy, setExportBusy] = useState(false);
  const [exportStatus, setExportStatus] = useState<{ kind: "done" | "error"; text: string } | null>(null);
  const [openedOn] = useState(() => wibNow(new Date()).date);

  /** Shown amounts: the Beranda KPI formatter ("Rp 85.500", "Rp 1,32 jt"). */
  const money = (value: number) => formatRupiahKpi(value);
  /** Exact amount, for the bar readout and tooltips. */
  const exact = (value: number) => formatRupiah(value);
  const count = (value: number) => formatNumber(value, { locale: numberLocale(lang) });
  /** "1 transaction" / "2 transactions": the key ends in `.one` or `.other`. */
  const plural = (key: string, value: number) => t(`${key}.${pluralForm(value)}`, { count: count(value) });

  const branchOptions = branches ?? [];
  const selectedBranch = branchOptions.find((branch) => branch.store_nbr === branchFilter);

  /* ---------- Header line: from the loaded payload, not from the filter ---------- */
  const branchText = (() => {
    if (!overview) return null;
    const summary = branchSummary(overview.branches);
    if (summary.kind === "one") return summary.name;
    if (summary.kind === "many") return t(`lap.header.branches.${pluralForm(summary.count)}`, { count: summary.count });
    return null;
  })();
  const headerLine = overview
    ? [
        t("lap.header.until", { period: periodTitle(overview, lang, t), asOf: formatAsOf(overview.as_of, lang) }),
        branchText,
        t("lap.header.compare", {
          range: formatDateRange(
            overview.windows.compare.date_from,
            overview.windows.compare.date_to,
            lang,
            Number(overview.windows.current.date_from.slice(0, 4)),
          ),
        }),
      ]
        .filter(Boolean)
        .join(" · ")
    : null;

  /* ---------- Content ---------- */
  const compareLabel = overview ? compareShort(overview, lang, t) : "";
  const kpis = overview ? buildKpis(overview) : [];
  const formatKpi = (id: KpiId, value: number) => (id === "transactions" ? count(value) : money(value));
  const kpiCompareTitle = (card: KpiCard) => {
    if (!overview || card.compare === null) return undefined;
    const window = overview.windows.compare;
    const range = formatDateRange(window.date_from, window.date_to, lang, Number(overview.windows.current.date_from.slice(0, 4)));
    const value = formatKpi(card.id, card.compare);
    return window.until
      ? t("lap.kpi.compare_title", { range, time: formatTime(window.until, lang), value })
      : t("lap.kpi.compare_title_full", { range, value });
  };

  const chart = overview ? buildBars(overview) : null;
  const labels = chart && overview ? barLabels(chart, overview.period, lang) : [];
  const labelOf = (key: string) => labels.find((label) => label.key === key);
  const peakName = (key: string) => {
    const label = labelOf(key);
    if (!label) return key;
    if (chart?.unit === "month") return label.text;
    // "Sab 12" within a week or month; a quarter also names the month ("Sab 31 Okt").
    return overview?.period === "quarter" ? label.long.replace(",", "") : `${label.long.split(",")[0]} ${Number(key.slice(8, 10))}`;
  };
  const untilTime = overview?.windows.current.until ? formatTime(overview.windows.current.until, lang) : "";
  // `fullAverage` is null until a finished day has sales: no "Rata-rata Rp 0" (SPEC 4.11).
  const chartFacts =
    chart && chart.fullAverage !== null
      ? [
          t(chart.unit === "month" ? "lap.chart.avg_month" : "lap.chart.avg_day", { value: money(chart.fullAverage) }),
          chart.peak ? t("lap.chart.peak", { label: peakName(chart.peak.key), value: money(chart.peak.revenue) }) : null,
        ]
          .filter(Boolean)
          .join(" · ")
      : null;
  const partialBucket = chart?.buckets[chart.buckets.length - 1];
  const chartSummary =
    chart && overview
      ? [
          t("lap.chart.aria.base", {
            title: t(chart.unit === "month" ? "lap.chart.title_month" : "lap.chart.title_day"),
            range: formatDateRange(overview.windows.current.date_from, overview.windows.current.date_to, lang),
          }),
          chart.peak && chart.lowest
            ? t("lap.chart.aria.peak", {
                peak: `${labelOf(chart.peak.key)?.long ?? chart.peak.key} ${money(chart.peak.revenue)}`,
                low: `${labelOf(chart.lowest.key)?.long ?? chart.lowest.key} ${money(chart.lowest.revenue)}`,
              })
            : null,
          chart.compareAverage !== null
            ? t("lap.chart.compare", { label: compareLabel, value: money(chart.compareAverage) })
            : null,
          partialBucket
            ? t(chart.unit === "month" ? "lap.chart.partial_month" : "lap.chart.partial_day", {
                value: money(partialBucket.revenue),
                time: untilTime,
              })
            : null,
        ]
          .filter(Boolean)
          .join(". ")
      : "";
  const chartEmpty =
    overview && chart && overview.totals.current.transactions === 0 && chart.compareAverage === null
      ? t("lap.chart.empty")
      : null;

  const branchRows = overview ? buildBranchRows(overview.branches) : [];
  const paymentMix = overview ? buildPaymentMix(overview.payment_methods) : [];
  const serviceMix = overview ? buildServiceMix(overview.totals.current.revenue, overview.services_revenue) : [];
  const topProducts = overview ? buildTopProducts(overview.top_products) : [];
  const isEmpty = state === "empty";
  const isStale = state === "stale";
  const lastTime = overview ? formatTime(wibNow(new Date(overview.as_of)).time, lang) : "";

  /* ---------- Download ---------- */
  const exportToday = overview ? wibNow(new Date(overview.as_of)).date : openedOn;
  const exportRange = exportWindow(exportPeriod, exportToday);
  const typeLabel = (type: ExportType) => t(`lap.dl.type.${type}`);
  const history: DownloadHistoryRow[] | null = historyQuery.data
    ? historyQuery.data.map((item) => {
        const window = historyWindow(item.period, item.created_at);
        return {
          id: item.id,
          format: item.export_format,
          title: `${typeLabel(item.export_type)} · ${formatDateRange(window.date_from, window.date_to, lang)}`,
          detail: `${plural("lap.dl.history_rows", item.row_count)} · ${formatStamp(item.created_at, lang)}`,
        };
      })
    : historyQuery.isError
      ? []
      : null;

  const handleDownload = async () => {
    setExportBusy(true);
    setExportStatus(null);
    try {
      const result = await exportReport({
        export_type: exportType,
        period: exportPeriod,
        export_format: exportFormat,
        store_nbr: storeNbr,
      });
      saveBlobAsFile(result.blob, result.filename);
      setExportStatus({ kind: "done", text: plural("lap.dl.done", result.rowCount) });
      void queryClient.invalidateQueries({ queryKey: ["reporting", "history"] });
    } catch {
      setExportStatus({ kind: "error", text: t("lap.dl.failed") });
    } finally {
      setExportBusy(false);
    }
  };

  const openPanel = () => {
    setPanelOpen(true);
    window.requestAnimationFrame(() => {
      document.getElementById("lap-dl-title")?.scrollIntoView({ block: "start" });
    });
  };

  const branchOptionText = selectedBranch?.name ?? t("lap.dl.branch_all");
  const exportBranchText = canPickBranch ? branchOptionText : (branchText ?? t("lap.header.own_branch"));

  return (
    <div className="flex flex-col gap-4">
      {/* Header: title, one line of facts, and the download button when the panel is closed. */}
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
        <div className="min-w-0">
          <h1 className={cn(T.pageTitle, "m-0 text-text-primary")}>{t("lap.title")}</h1>
          {headerLine ? (
            <p className={cn(T.body, "m-0 mt-1.5 tabular-nums text-text-secondary")}>{headerLine}</p>
          ) : state === "loading" ? (
            <span aria-hidden="true" className="mt-2.5 block h-4 w-72 max-w-full animate-pulse rounded-xl bg-bg-muted" />
          ) : null}
        </div>
        {!panelOpen && (
          <button
            type="button"
            onClick={openPanel}
            className={cn(
              T.body,
              "pressable flex min-h-11 items-center gap-2 rounded-full border border-border-control bg-bg-field px-4 text-text-primary hover:bg-bg-muted",
            )}
          >
            <Download className="size-4" strokeWidth={1.8} aria-hidden="true" />
            {t("lap.dl.open")}
          </button>
        )}
      </div>

      {/* Filters: period presets and, for admin and owner, the branch. */}
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label={t("lap.aria.period")} className="flex w-full gap-1 rounded-full bg-bg-muted p-1 sm:w-auto">
          {PERIODS.map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={item === period}
              onClick={() => {
                setPeriod(item);
                setExportStatus(null);
              }}
              className={cn(
                T.small,
                "pressable min-h-11 min-w-0 flex-auto truncate rounded-full px-2.5 sm:flex-none sm:px-3.5",
                item === period
                  ? "bg-bg-panel text-text-primary shadow-[0_0_0_1px_var(--ritma-border-control)]"
                  : "text-text-strong hover:text-text-primary",
              )}
            >
              {t(`lap.preset.${item}`)}
            </button>
          ))}
        </div>
        {canPickBranch && (
          <label className="relative flex min-h-11 items-center gap-2 rounded-full border border-border-control bg-bg-field pr-9 pl-4">
            <span className={cn(T.small, "text-text-secondary")}>{t("lap.filter.branch")}</span>
            <select
              value={branchFilter ?? ""}
              onChange={(event) => setBranchFilter(event.target.value === "" ? null : Number(event.target.value))}
              className={cn(T.input, "min-h-11 max-w-48 cursor-pointer appearance-none truncate bg-transparent text-text-primary outline-none")}
            >
              <option value="">{t("lap.filter.all_branches")}</option>
              {branchOptions.map((branch) => (
                <option key={branch.store_nbr} value={branch.store_nbr}>
                  {branch.name}
                </option>
              ))}
            </select>
            <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-3.5 size-3.5 text-text-strong" strokeWidth={1.8} />
          </label>
        )}
        {isStale && (
          <span role="status" className={cn(T.caption, "flex items-center gap-2 rounded-full bg-bg-muted px-3 py-1.5 text-text-primary")}>
            <span aria-hidden="true" className="size-2 rounded-full bg-action-ink shadow-[0_0_0_3px_var(--ritma-brand-lime)]" />
            {t("lap.status.loading", { period: t(`lap.preset.${period}`) })}
          </span>
        )}
      </div>

      {/* Keadaan "Gagal tersambung": one note for the whole page. */}
      {error && (
        <div role="alert" className="flex items-center gap-3 rounded-2xl bg-danger-bg py-2 pr-2 pl-4">
          <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-danger-text" />
          <p className={cn(T.body, "m-0 min-w-0 flex-1 text-text-primary")}>
            <span className="font-medium">{t(`lap.error.${error}`)}</span>
            {overview && <> {t("lap.error.since", { time: lastTime })}</>}
          </p>
          <button
            type="button"
            onClick={retry}
            className={cn(T.small, "pressable min-h-11 shrink-0 rounded-full border border-border-control bg-bg-panel px-3.5 font-medium text-text-primary")}
          >
            {t("lap.error.retry")}
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-start gap-4">
        <div
          aria-busy={isStale || state === "loading"}
          className={cn(
            "flex min-w-0 flex-[999_1_37.5rem] flex-col gap-4 transition-opacity",
            isStale && "pointer-events-none opacity-40",
          )}
        >
          {state === "loading" && <LaporanSkeleton label={t("lap.status.loading", { period: t(`lap.preset.${period}`) })} />}

          {overview && chart && (
            <>
              <LaporanKpiCards
                cards={kpis}
                lang={lang}
                labels={{
                  revenue: t("lap.kpi.revenue"),
                  transactions: t("lap.kpi.transactions"),
                  average_ticket: t("lap.kpi.average_ticket"),
                }}
                formatValue={formatKpi}
                compareLabel={compareLabel}
                versusLabel={t("lap.kpi.vs", { label: compareLabel })}
                compareTitle={kpiCompareTitle}
                srUp={t("lap.delta.up")}
                srDown={t("lap.delta.down")}
                emptyLine={isEmpty ? t("lap.kpi.no_sales") : undefined}
                staleLine={state === "error-with-data" ? t("lap.kpi.as_of", { time: lastTime }) : undefined}
              />

              <OmzetBarChart
                chart={chart}
                labels={labels}
                title={t(chart.unit === "month" ? "lap.chart.title_month" : "lap.chart.title_day")}
                facts={chartFacts}
                compareLegend={
                  chart.compareAverage !== null
                    ? t("lap.chart.compare", { label: compareLabel, value: money(chart.compareAverage) })
                    : null
                }
                partialChip={t(chart.unit === "month" ? "lap.chart.partial_month" : "lap.chart.partial_day", {
                  value: money(partialBucket?.revenue ?? 0),
                  time: untilTime,
                })}
                barText={(index) => {
                  const bucket = chart.buckets[index];
                  const parts = [labels[index]?.long ?? bucket.key, exact(bucket.revenue)];
                  if (bucket.isEmpty) parts.push(t("lap.chart.no_sales"));
                  if (bucket.isPartial) parts.push(t("lap.chart.until", { time: untilTime }));
                  return parts.join(" · ");
                }}
                summary={chartSummary}
                emptyText={chartEmpty}
                emptyAction={
                  chartEmpty && canOpenKasir ? (
                    <Link
                      href="/kasir"
                      className={cn(T.small, "pressable flex min-h-11 items-center rounded-full border border-border-control px-3.5 font-medium text-text-primary hover:bg-bg-muted")}
                    >
                      {t("lap.empty.open_pos")}
                    </Link>
                  ) : undefined
                }
              />

              {!isEmpty && showBranchTable(branchRows) && (
                <BranchTable
                  rows={branchRows}
                  lang={lang}
                  title={t("lap.branch.title")}
                  sortedLabel={t("lap.branch.sorted")}
                  columns={{
                    branch: t("lap.branch.col.branch"),
                    revenue: t("lap.branch.col.revenue"),
                    versus: t("lap.branch.col.versus", {
                      range: formatDateRange(
                        overview.windows.compare.date_from,
                        overview.windows.compare.date_to,
                        lang,
                        Number(overview.windows.current.date_from.slice(0, 4)),
                      ),
                    }),
                    transactions: t("lap.branch.col.transactions"),
                    average: t("lap.branch.col.average"),
                  }}
                  inactiveLabel={t("lap.branch.inactive")}
                  compareLabel={compareLabel}
                  formatMoney={money}
                  formatMoneyCompact={money}
                  formatCount={count}
                  transactionsText={(value) => plural("lap.branch.transactions_count", value)}
                  averageText={(value) => t("lap.branch.average", { value })}
                  srUp={t("lap.delta.up")}
                  srDown={t("lap.delta.down")}
                />
              )}

              <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-2">
                <div className="grid gap-3">
                  <MixCard
                    titleId="lap-pay-title"
                    mix={paymentMix}
                    title={t("lap.pay.title")}
                    labels={{ cash: t("lap.pay.cash"), qris: t("lap.pay.qris"), other: t("lap.pay.other") }}
                    formatMoney={money}
                    countText={(value) => plural("lap.branch.transactions_count", value)}
                    emptyText={t("lap.pay.empty")}
                  />
                  <MixCard
                    titleId="lap-kind-title"
                    mix={serviceMix}
                    title={t("lap.kind.title")}
                    labels={{ services: t("lap.kind.services"), goods: t("lap.kind.goods") }}
                    formatMoney={money}
                    emptyText={t("lap.pay.empty")}
                  />
                </div>
                <TopProductsCard
                  rows={topProducts}
                  title={t("lap.top.title")}
                  formatMoney={money}
                  soldText={(value) => t("lap.top.sold", { count: count(value) })}
                  emptyText={t("lap.top.empty")}
                />
              </div>
            </>
          )}
        </div>

        {panelOpen && (
          <div className="min-w-0 flex-[1_1_21.25rem]">
            <DownloadPanel
              types={EXPORT_TYPES.map((type) => ({
                type,
                label: typeLabel(type),
                description: t(`lap.dl.type_desc.${type}`),
              }))}
              selectedType={exportType}
              onTypeChange={(type) => {
                setExportType(type);
                setExportStatus(null);
              }}
              periods={EXPORT_PERIODS.map((item) => ({
                period: item,
                label: count(EXPORT_DAYS[item]),
                ariaLabel: t("lap.dl.range_days", { count: count(EXPORT_DAYS[item]) }),
              }))}
              selectedPeriod={exportPeriod}
              onPeriodChange={(item) => {
                setExportPeriodChoice(item);
                setExportStatus(null);
              }}
              format={exportFormat}
              onFormatChange={(item) => {
                setExportFormat(item);
                setExportStatus(null);
              }}
              rangeText={formatDateRange(exportRange.date_from, exportRange.date_to, lang, 0)}
              branchText={exportBranchText}
              busy={exportBusy}
              status={exportStatus}
              onDownload={() => void handleDownload()}
              onClose={() => setPanelOpen(false)}
              history={history}
              historyError={historyQuery.isError ? t("lap.dl.history_error") : null}
              labels={{
                title: t("lap.dl.open"),
                subtitle: t("lap.dl.subtitle"),
                close: t("lap.dl.close"),
                type: t("lap.dl.type"),
                range: t("lap.dl.range"),
                period: t("lap.dl.period"),
                branch: t("lap.dl.branch"),
                format: t("lap.dl.format"),
                xlsx: t("lap.dl.xlsx"),
                submit: t("lap.dl.submit", { format: exportFormat }),
                busy: t("lap.dl.busy"),
                history: t("lap.dl.history"),
                historyEmpty: t("lap.dl.history_empty"),
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
