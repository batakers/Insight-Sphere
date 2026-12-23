"use client";

/**
 * Penjelasan AI (SPEC 4.7, Tahap 6): the forecasts of the demo model and why
 * they went up or down. The model knows a supermarket, not this shop, so that
 * is said on the page at all times.
 */
import { useDeferredValue, useState } from "react";
import Link from "next/link";
import { ChevronDown, Download, Search } from "lucide-react";
import { useBranchScope, usePageOfBranch } from "@/app/hooks/useBranchScope";
import { useForecasts } from "@/app/hooks/useForecasts";
import { useTranslation } from "@/app/i18n";
import { HORIZONS, downloadForecasts, type Horizon } from "@/app/lib/ai-client";
import { AI } from "@/app/lib/ai-ui";
import { TRENDS, familyKey, filterForecasts, forecastKey, formatShare, trendCounts, type TrendTab } from "@/app/lib/ai-view";
import { formatNumber } from "@/app/lib/format";
import { paginate } from "@/app/lib/inventaris-view";
import { formatDateRange } from "@/app/lib/laporan-view";
import { saveBlobAsFile } from "@/app/lib/reporting-client";
import { useBreakpoint } from "@/app/lib/responsive";
import { cn } from "@/app/lib/utils";
import { DockedPanel } from "../DockedPanel";
import { ForecastDetail } from "../ai/ForecastDetail";
import { ForecastRows } from "../ai/ForecastRows";
import { PenggunaPager } from "../pengguna/PenggunaStates";

const ALL = "";

export function PenjelasanAiPage() {
  const { t, lang } = useTranslation();
  const docked = useBreakpoint("xl");
  const { canChoose, picked, storeNbr, branches, choose } = useBranchScope();
  const [horizon, setHorizon] = useState<Horizon>(7);
  const { forecasts, isError, isRetrying, retry } = useForecasts(horizon, storeNbr, true);
  const [tab, setTab] = useState<TrendTab>("all");
  const [query, setQuery] = useState("");
  const activeQuery = useDeferredValue(query);
  const [page, setPage] = usePageOfBranch(storeNbr);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [download, setDownload] = useState<"idle" | "busy" | "failed">("idle");

  const items = forecasts?.items ?? [];
  const counts = trendCounts(items);
  const slice = paginate(filterForecasts(items, { tab, query: activeQuery }, (family) => t(familyKey(family))), page);
  const selected = items.find((item) => forecastKey(item) === selectedKey) ?? null;
  // The list keeps the old window on screen while a new one loads, so the dates come with the data.
  const shown = forecasts?.horizon_days ?? horizon;
  const dates =
    forecasts?.date_from && forecasts.date_to ? formatDateRange(forecasts.date_from, forecasts.date_to, lang) : null;

  const handleDownload = async () => {
    setDownload("busy");
    try {
      saveBlobAsFile(await downloadForecasts(horizon, storeNbr), `perkiraan-demo-${horizon}-hari.xlsx`);
      setDownload("idle");
    } catch {
      setDownload("failed");
    }
  };

  return (
    <div className={AI.page}>
      <div className={cn(AI.layout, docked && selected && AI.layoutWithPanel)}>
        <div className={AI.main}>
          <div className={AI.header}>
            <div className="min-w-0">
              <h1 className={AI.title}>{t("ai.title")}</h1>
              {dates ? (
                <p className={AI.facts}>
                  {t("ai.facts", {
                    dates,
                    families: formatNumber(new Set(items.map((item) => item.family)).size),
                    branches: formatNumber(new Set(items.map((item) => item.store_nbr)).size),
                  })}
                </p>
              ) : null}
            </div>
            <div className={AI.headEnd}>
              <span className={AI.demo}>{t("ai.demo")}</span>
              {items.length > 0 ? (
                <button
                  type="button"
                  onClick={() => void handleDownload()}
                  disabled={download === "busy"}
                  className={AI.outlineButton}
                >
                  <Download className="size-4" aria-hidden="true" />
                  {t("ai.download")}
                </button>
              ) : null}
            </div>
          </div>
          <p className={AI.about}>
            {t("ai.about")}{" "}
            {forecasts?.accuracy
              ? `${t("ai.accuracy", {
                  count: shown,
                  wape: formatShare(forecasts.accuracy.wape),
                  usual: formatShare(forecasts.accuracy.usual_wape),
                })} `
              : null}
            <Link href="/saran-restok" className={AI.aboutLink}>
              {t("ai.about.link")}
            </Link>
          </p>

          {download === "failed" ? (
            <p role="alert" className={AI.formError}>
              {t("ai.download_error")}
            </p>
          ) : null}
          {isError ? (
            <div role="alert" className={AI.formError}>
              <span className="min-w-0 flex-1">{t("ai.load_error")}</span>
              <button type="button" onClick={retry} disabled={isRetrying} className={AI.outlineButton}>
                {t("ai.retry")}
              </button>
            </div>
          ) : null}

          {items.length > 0 ? (
            <div role="group" aria-label={t("ai.tabs")} className={AI.tabs}>
              {TRENDS.map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={tab === value}
                  onClick={() => {
                    setTab(value);
                    setPage(1);
                  }}
                  className={cn(AI.tab, tab === value && AI.tabActive)}
                >
                  {t(`ai.tab.${value}`)} <span className={AI.tabCount}>{formatNumber(counts[value])}</span>
                </button>
              ))}
            </div>
          ) : null}

          <div className={AI.filters}>
            {items.length > 0 ? (
              <label className={AI.search}>
                <Search className="size-4 shrink-0" aria-hidden="true" />
                <span className="sr-only">{t("ai.search")}</span>
                <input
                  type="search"
                  value={query}
                  onChange={(event) => {
                    setQuery(event.target.value);
                    setPage(1);
                  }}
                  placeholder={t("ai.search")}
                  enterKeyHint="search"
                  autoComplete="off"
                  className={AI.searchInput}
                />
              </label>
            ) : null}
            {canChoose && branches && branches.length > 1 ? (
              <label className={AI.selectPill}>
                <span className={AI.selectLabel}>{t("ai.col.branch")}</span>
                <select
                  value={picked ?? ALL}
                  onChange={(event) => choose(event.target.value === ALL ? null : Number(event.target.value))}
                  className={AI.select}
                >
                  <option value={ALL}>{t("ai.every_branch")}</option>
                  {branches.map((branch) => (
                    <option key={branch.store_nbr} value={branch.store_nbr}>
                      {branch.name}
                    </option>
                  ))}
                </select>
                <ChevronDown className={AI.selectIcon} aria-hidden="true" />
              </label>
            ) : null}
            <div role="group" aria-label={t("ai.horizon")} className={AI.segment}>
              {HORIZONS.map((days) => (
                <button
                  key={days}
                  type="button"
                  aria-pressed={horizon === days}
                  onClick={() => setHorizon(days)}
                  className={cn(AI.segmentButton, horizon === days && AI.segmentActive)}
                >
                  {t("ai.days", { count: days })}
                </button>
              ))}
            </div>
          </div>

          {forecasts || !isError ? (
            <section aria-label={t("ai.title")} className={AI.card}>
              {!forecasts ? (
                <div role="status" aria-label={t("ai.loading")} className="flex flex-col gap-3 p-2">
                  {[0, 1, 2, 3].map((row) => (
                    <span key={row} aria-hidden="true" className={cn(AI.skeletonBlock, "h-11 w-full")} />
                  ))}
                </div>
              ) : slice.total === 0 ? (
                <p role="status" className="m-0 px-2 py-8 text-center text-body text-text-secondary">
                  {t(items.length > 0 ? "ai.no_match" : "ai.empty")}
                </p>
              ) : (
                <>
                  <ForecastRows
                    items={slice.items}
                    horizon={shown}
                    selectedKey={selectedKey}
                    onSelect={setSelectedKey}
                    showBranch={canChoose && storeNbr === null}
                  />
                  <PenggunaPager
                    label={t("ai.title")}
                    from={slice.from}
                    to={slice.to}
                    total={slice.total}
                    page={slice.page}
                    pageCount={slice.pageCount}
                    onPage={setPage}
                  />
                </>
              )}
            </section>
          ) : null}
          {items.length > 0 ? <p className={AI.help}>{t("ai.help")}</p> : null}
        </div>

        <DockedPanel open={selected != null} docked={docked} onClose={() => setSelectedKey(null)}>
          {(frame) =>
            selected && forecasts?.date_from && dates ? (
              <ForecastDetail
                key={selectedKey}
                item={selected}
                dateFrom={forecasts.date_from}
                dates={dates}
                horizon={shown}
                onClose={() => setSelectedKey(null)}
                {...frame}
              />
            ) : null
          }
        </DockedPanel>
      </div>
    </div>
  );
}
