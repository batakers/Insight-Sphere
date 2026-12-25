"use client";

/**
 * Penjelasan AI (SPEC 4.7, Tahap 6): the forecasts of the demo model and why
 * they went up or down. The model knows a supermarket, not this shop, so that
 * is said on the page at all times.
 */
import { useDeferredValue, useState } from "react";
import Link from "next/link";
import { Download } from "lucide-react";
import { Badge } from "@/app/components/ui/badge";
import { useSortedRows } from "@/app/components/ui/data-table";
import { SearchInput } from "@/app/components/ui/search-input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/app/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/app/components/ui/toggle-group";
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
import { BranchSelect } from "../BranchSelect";
import { DockedPanel } from "../DockedPanel";
import { ListCard } from "../ListCard";
import { EmptyNote, ErrorNote } from "../Notes";
import { PageFacts } from "../PageFacts";
import { PageHead } from "../PageHead";
import { ForecastDetail } from "../ai/ForecastDetail";
import { ForecastRows, useForecastColumns } from "../ai/ForecastRows";

export function PenjelasanAiPage() {
  const { t, lang } = useTranslation();
  const docked = useBreakpoint("xl");
  const scope = useBranchScope();
  const { canChoose, storeNbr } = scope;
  const [horizon, setHorizon] = useState<Horizon>(7);
  const { forecasts, isError, isRetrying, retry } = useForecasts(horizon, storeNbr, true);
  const [tab, setTab] = useState<TrendTab>("all");
  const [query, setQuery] = useState("");
  const activeQuery = useDeferredValue(query);
  const [page, setPage] = usePageOfBranch(storeNbr);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [download, setDownload] = useState<"idle" | "busy" | "failed">("idle");

  const items = forecasts?.items ?? [];
  const loading = !forecasts && !isError;
  // The tabs and the search are there from the start, so the list does not jump down when it arrives.
  const showFilters = loading || items.length > 0;
  const counts = trendCounts(items);
  const selected = items.find((item) => forecastKey(item) === selectedKey) ?? null;
  // The list keeps the old window on screen while a new one loads, so the dates come with the data.
  const shown = forecasts?.horizon_days ?? horizon;
  const showBranch = canChoose && storeNbr === null;
  const compact = docked && selected !== null;
  const sorted = useSortedRows(
    filterForecasts(items, { tab, query: activeQuery }, (family) => t(familyKey(family))),
    useForecastColumns(shown, showBranch, compact),
  );
  const slice = paginate(sorted.rows, page);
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
      <div className={cn(AI.layout, compact && AI.layoutWithPanel)}>
        <div className={AI.main}>
          <PageHead
            title={t("ai.title")}
            facts={
              <PageFacts sample={loading ? t("ai.facts", { dates: "24–30 Des", families: 33, branches: 10 }) : null}>
                {dates
                  ? t("ai.facts", {
                      dates,
                      families: formatNumber(new Set(items.map((item) => item.family)).size),
                      branches: formatNumber(new Set(items.map((item) => item.store_nbr)).size),
                    })
                  : null}
              </PageFacts>
            }
            marks={<Badge variant="warning" className="px-3 py-1.5">{t("ai.demo")}</Badge>}
            more={
              showFilters
                ? [
                    {
                      label: t("ai.download"),
                      icon: Download,
                      onSelect: () => void handleDownload(),
                      disabled: items.length === 0 || download === "busy",
                    },
                  ]
                : undefined
            }
          />
          <p className={AI.about}>
            {t("ai.about")}{" "}
            {forecasts?.accuracy
              ? `${t("ai.accuracy", {
                  count: shown,
                  wape: formatShare(forecasts.accuracy.wape),
                  usual: formatShare(forecasts.accuracy.usual_wape),
                })} `
              : null}
            {loading ? (
              <span aria-hidden="true" className={AI.aboutPending}>
                {t("ai.accuracy", { count: shown, wape: formatShare(0.5), usual: formatShare(0.5) })}{" "}
              </span>
            ) : null}
            <Link href="/saran-restok" className={AI.aboutLink}>
              {t("ai.about.link")}
            </Link>
          </p>

          {download === "failed" ? (
            <ErrorNote>{t("ai.download_error")}</ErrorNote>
          ) : null}
          {isError ? (
            <ErrorNote onRetry={retry} retrying={isRetrying}>
              {t("ai.load_error")}
            </ErrorNote>
          ) : null}

          <Tabs
            value={tab}
            onValueChange={(value) => {
              setTab(value as TrendTab);
              setPage(1);
            }}
            className={AI.main}
          >
            {showFilters ? (
              <TabsList value={tab} aria-label={t("ai.tabs")}>
                {TRENDS.map((value) => (
                  <TabsTrigger key={value} value={value}>
                    {t(`ai.tab.${value}`)}{" "}
                    {forecasts ? <span className={AI.tabCount}>{formatNumber(counts[value])}</span> : null}
                  </TabsTrigger>
                ))}
              </TabsList>
            ) : null}

            <div className={AI.filters}>
              {showFilters ? (
                <SearchInput
                  label={t("ai.search")}
                  value={query}
                  onChange={(event) => {
                    setQuery(event.target.value);
                    setPage(1);
                  }}
                  className="md:max-w-72"
                />
              ) : null}
              <BranchSelect scope={scope} />
              <ToggleGroup
                aria-label={t("ai.horizon")}
                value={String(horizon)}
                onValueChange={(days) => setHorizon(Number(days) as Horizon)}
                className="w-full md:w-auto"
              >
                {HORIZONS.map((days) => (
                  <ToggleGroupItem key={days} value={String(days)}>
                    {t("ai.days", { count: days })}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </div>

            {forecasts || !isError ? (
              <TabsContent value={tab} tabIndex={-1}>
                <ListCard
                  label={t("ai.title")}
                  loading={forecasts ? null : t("ai.loading")}
                  empty={
                    items.length > 0 ? (
                      <EmptyNote
                        title={t("ai.no_match")}
                        action={{
                          label: t(query.trim() ? "common.clear_filters" : "common.show_all"),
                          onClick: () => {
                            setTab("all");
                            setQuery("");
                            setPage(1);
                          },
                        }}
                      />
                    ) : (
                      t("ai.empty")
                    )
                  }
                  slice={slice}
                  onPage={setPage}
                >
                  <ForecastRows
                    headers={sorted.headers}
                    items={slice.items}
                    selectedKey={selectedKey}
                    onSelect={setSelectedKey}
                    onSort={() => setPage(1)}
                    showBranch={showBranch}
                    compact={compact}
                  />
                </ListCard>
              </TabsContent>
            ) : null}
          </Tabs>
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
