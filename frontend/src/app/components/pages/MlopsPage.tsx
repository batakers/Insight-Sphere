"use client";

/**
 * MLOps (SPEC 4.7, Tahap 6): did the nightly batch run, and how good is the
 * demo model? Every number is measured; the shop's own model comes later.
 */
import { useState } from "react";
import { RevealGroup, RevealItem, RevealTitle } from "@/app/components/motion/Reveal";
import { Badge } from "@/app/components/ui/badge";
import { Button } from "@/app/components/ui/button";
import { Card } from "@/app/components/ui/card";
import { useSortedRows } from "@/app/components/ui/data-table";
import { Skeleton } from "@/app/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/app/components/ui/tabs";
import { useBatches } from "@/app/hooks/useBatches";
import { useNow } from "@/app/hooks/useNow";
import { useTranslation } from "@/app/i18n";
import { AI } from "@/app/lib/ai-ui";
import { formatNumber } from "@/app/lib/format";
import { paginate } from "@/app/lib/inventaris-view";
import { RUN_TABS, filterRuns, isLate, runCounts, trainedOn, type RunTab } from "@/app/lib/mlops-view";
import { useBreakpoint } from "@/app/lib/responsive";
import { cn } from "@/app/lib/utils";
import { DockedPanel } from "../DockedPanel";
import { AccuracyCards } from "../ai/AccuracyCards";
import { BatchDetail } from "../ai/BatchDetail";
import { BatchRows, useBatchColumns } from "../ai/BatchRows";
import { PenggunaPager } from "../pengguna/PenggunaStates";

/** Months of the shop's own sales before its own model can be trained (SPEC 4.7). */
const MONTHS_NEEDED = 6;
const NEWEST_FIRST = { id: "day", desc: true };

export function MlopsPage() {
  const { t, lang } = useTranslation();
  const docked = useBreakpoint("xl");
  const now = useNow();
  const { batches, isError, isRetrying, retry } = useBatches();
  const [tab, setTab] = useState<RunTab>("all");
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const runs = batches?.runs ?? [];
  const accuracy = batches?.accuracy ?? [];
  const counts = runCounts(runs);
  const sorted = useSortedRows(filterRuns(runs, tab), useBatchColumns(), NEWEST_FIRST);
  const slice = paginate(sorted.rows, page);
  const selected = runs.find((run) => run.id === selectedId) ?? null;
  const trained = trainedOn(runs.find((run) => run.model_version)?.model_version ?? null, lang);

  return (
    <div className={AI.page}>
      <div className={cn(AI.layout, docked && selected && AI.layoutWithPanel)}>
        <div className={AI.main}>
          <div className={AI.header}>
            <div className="min-w-0">
              <RevealTitle text={t("mlops.title")} className={AI.title} />
              <p className={AI.facts}>
                {[...(trained ? [t("mlops.trained", { date: trained })] : []), t("mlops.schedule")].join(" · ")}
              </p>
            </div>
            <div className={AI.headEnd}>
              <Badge variant="warning" className="px-3 py-1.5">{t("ai.demo")}</Badge>
            </div>
          </div>

          {isError ? (
            <div role="alert" className={AI.formError}>
              <span className="min-w-0 flex-1">{t("mlops.load_error")}</span>
              <Button variant="outline" onClick={retry} disabled={isRetrying}>
                {t("ai.retry")}
              </Button>
            </div>
          ) : null}
          {isLate(runs, now) ? (
            <p role="status" className={AI.formError}>
              {t("mlops.late")}
            </p>
          ) : null}

          {accuracy.length > 0 ? (
            <>
              <AccuracyCards accuracy={accuracy} />
              <p className={AI.help}>{t("mlops.accuracy.how")}</p>
            </>
          ) : null}

          <Tabs
            value={tab}
            onValueChange={(value) => {
              setTab(value as RunTab);
              setPage(1);
            }}
            className={AI.main}
          >
            {runs.length > 0 ? (
              <TabsList value={tab} aria-label={t("mlops.tabs")}>
                {RUN_TABS.map((value) => (
                  <TabsTrigger key={value} value={value}>
                    {t(`mlops.tab.${value}`)} <span className={AI.tabCount}>{formatNumber(counts[value])}</span>
                  </TabsTrigger>
                ))}
              </TabsList>
            ) : null}

            {batches || !isError ? (
              <TabsContent value={tab} tabIndex={-1}>
                <RevealGroup>
                  <Card aria-label={t("mlops.runs")} className="px-2 pt-2 pb-3 sm:px-2 md:px-4">
                    {!batches ? (
                      <div role="status" aria-label={t("mlops.loading")} className="appear-late flex flex-col gap-3 p-2">
                        {[0, 1, 2, 3].map((row) => (
                          <Skeleton key={row} aria-hidden="true" className="h-11 w-full" />
                        ))}
                      </div>
                    ) : (
                      <RevealGroup>
                        {slice.total === 0 ? (
                          <p role="status" className="m-0 px-2 py-8 text-center text-body text-text-secondary">
                            {t(runs.length > 0 ? "mlops.no_match" : "mlops.empty")}
                          </p>
                        ) : (
                          <>
                            <BatchRows
                              headers={sorted.headers}
                              runs={slice.items}
                              selectedId={selectedId}
                              onSelect={setSelectedId}
                              onSort={() => setPage(1)}
                            />
                            <RevealItem>
                              <PenggunaPager
                                label={t("mlops.runs")}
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

          {batches ? (
            <p className={AI.help}>
              {batches.shop_months === null
                ? t("mlops.shop.demo", { needed: MONTHS_NEEDED })
                : t("mlops.shop", { months: Math.min(batches.shop_months, MONTHS_NEEDED), needed: MONTHS_NEEDED })}
            </p>
          ) : null}
        </div>

        <DockedPanel open={selected != null} docked={docked} onClose={() => setSelectedId(null)}>
          {(frame) =>
            selected ? (
              <BatchDetail key={selected.id} run={selected} onClose={() => setSelectedId(null)} {...frame} />
            ) : null
          }
        </DockedPanel>
      </div>
    </div>
  );
}
