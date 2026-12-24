"use client";

/**
 * Penjelasan AI (SPEC 4.7, Tahap 6): the forecasts of the demo model and why
 * they went up or down. The model knows a supermarket, not this shop, so that
 * is said on the page at all times.
 */
import { useDeferredValue, useState } from "react";
import Link from "next/link";
import { Download } from "lucide-react";
import { RevealGroup, RevealItem, RevealTitle } from "@/app/components/motion/Reveal";
import { Badge } from "@/app/components/ui/badge";
import { Button } from "@/app/components/ui/button";
import { Card } from "@/app/components/ui/card";
import { useSortedRows } from "@/app/components/ui/data-table";
import { NativeSelect } from "@/app/components/ui/native-select";
import { SearchInput } from "@/app/components/ui/search-input";
import { Skeleton } from "@/app/components/ui/skeleton";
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
import { DockedPanel } from "../DockedPanel";
import { ForecastDetail } from "../ai/ForecastDetail";
import { ForecastRows, useForecastColumns } from "../ai/ForecastRows";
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
  const selected = items.find((item) => forecastKey(item) === selectedKey) ?? null;
  // The list keeps the old window on screen while a new one loads, so the dates come with the data.
  const shown = forecasts?.horizon_days ?? horizon;
  const showBranch = canChoose && storeNbr === null;
  const sorted = useSortedRows(
    filterForecasts(items, { tab, query: activeQuery }, (family) => t(familyKey(family))),
    useForecastColumns(shown, showBranch),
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
      <div className={cn(AI.layout, docked && selected && AI.layoutWithPanel)}>
        <div className={AI.main}>
          <div className={AI.header}>
            <div className="min-w-0">
              <RevealTitle text={t("ai.title")} className={AI.title} />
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
              <Badge variant="warning" className="px-3 py-1.5">{t("ai.demo")}</Badge>
              {items.length > 0 ? (
                <Button variant="outline" onClick={() => void handleDownload()} disabled={download === "busy"}>
                  <Download aria-hidden="true" />
                  {t("ai.download")}
                </Button>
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
              <Button variant="outline" onClick={retry} disabled={isRetrying}>
                {t("ai.retry")}
              </Button>
            </div>
          ) : null}

          <Tabs
            value={tab}
            onValueChange={(value) => {
              setTab(value as TrendTab);
              setPage(1);
            }}
            className={AI.main}
          >
            {items.length > 0 ? (
              <TabsList value={tab} aria-label={t("ai.tabs")}>
                {TRENDS.map((value) => (
                  <TabsTrigger key={value} value={value}>
                    {t(`ai.tab.${value}`)} <span className={AI.tabCount}>{formatNumber(counts[value])}</span>
                  </TabsTrigger>
                ))}
              </TabsList>
            ) : null}

            <div className={AI.filters}>
              {items.length > 0 ? (
                <SearchInput
                  label={t("ai.search")}
                  value={query}
                  onChange={(event) => {
                    setQuery(event.target.value);
                    setPage(1);
                  }}
                  enterKeyHint="search"
                  className="md:max-w-72"
                />
              ) : null}
              {canChoose && branches && branches.length > 1 ? (
                <NativeSelect
                  label={t("ai.col.branch")}
                  value={picked ?? ALL}
                  onChange={(event) => choose(event.target.value === ALL ? null : Number(event.target.value))}
                  className="flex-auto md:flex-none"
                >
                  <option value={ALL}>{t("ai.every_branch")}</option>
                  {branches.map((branch) => (
                    <option key={branch.store_nbr} value={branch.store_nbr}>
                      {branch.name}
                    </option>
                  ))}
                </NativeSelect>
              ) : null}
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
                <RevealGroup>
                  <Card aria-label={t("ai.title")} className="px-2 pt-2 pb-3 sm:px-2 md:px-4">
                    {!forecasts ? (
                      <div role="status" aria-label={t("ai.loading")} className="appear-late flex flex-col gap-3 p-2">
                        {[0, 1, 2, 3].map((row) => (
                          <Skeleton key={row} aria-hidden="true" className="h-11 w-full" />
                        ))}
                      </div>
                    ) : (
                      <RevealGroup>
                        {slice.total === 0 ? (
                          <p role="status" className="m-0 px-2 py-8 text-center text-body text-text-secondary">
                            {t(items.length > 0 ? "ai.no_match" : "ai.empty")}
                          </p>
                        ) : (
                          <>
                            <ForecastRows
                              headers={sorted.headers}
                              items={slice.items}
                              selectedKey={selectedKey}
                              onSelect={setSelectedKey}
                              onSort={() => setPage(1)}
                              showBranch={showBranch}
                            />
                            <RevealItem>
                              <PenggunaPager
                                label={t("ai.title")}
                                from={slice.from}
                                to={slice.to}
                                total={slice.total}
                                page={slice.page}
                                pageCount={slice.pageCount}
                                onPage={setPage}
                              />
                            </RevealItem>
                          </>
                        )}
                      </RevealGroup>
                    )}
                  </Card>
                </RevealGroup>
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
