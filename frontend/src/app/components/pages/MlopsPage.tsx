"use client";

/**
 * MLOps (SPEC 4.7, Tahap 6): did the nightly batch run, and how good is the
 * demo model? Every number is measured; the shop's own model comes later.
 */
import { useState } from "react";
import { Badge } from "@/app/components/ui/badge";
import { useSortedRows } from "@/app/components/ui/data-table";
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
import { ListCard } from "../ListCard";
import { EmptyNote, ErrorNote, Note } from "../Notes";
import { PageFacts } from "../PageFacts";
import { PageHead } from "../PageHead";
import { AccuracyCards } from "../ai/AccuracyCards";
import { BatchDetail } from "../ai/BatchDetail";
import { BatchRows, useBatchColumns } from "../ai/BatchRows";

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
          <PageHead
            title={t("mlops.title")}
            facts={
              <PageFacts>
                {[...(trained ? [t("mlops.trained", { date: trained })] : []), t("mlops.schedule")].join(" · ")}
              </PageFacts>
            }
            marks={<Badge variant="warning" className="px-3 py-1.5">{t("ai.demo")}</Badge>}
          />

          {isError ? (
            <ErrorNote onRetry={retry} retrying={isRetrying}>
              {t("mlops.load_error")}
            </ErrorNote>
          ) : null}
          {isLate(runs, now) ? (
            <Note tone="danger">{t("mlops.late")}</Note>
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
                <ListCard
                  label={t("mlops.runs")}
                  loading={batches ? null : t("mlops.loading")}
                  empty={
                    runs.length > 0 ? (
                      <EmptyNote
                        title={t("mlops.no_match")}
                        action={{ label: t("common.show_all"), onClick: () => setTab("all") }}
                      />
                    ) : (
                      t("mlops.empty")
                    )
                  }
                  slice={slice}
                  onPage={setPage}
                >
                  <BatchRows
                    headers={sorted.headers}
                    runs={slice.items}
                    selectedId={selectedId}
                    onSelect={setSelectedId}
                    onSort={() => setPage(1)}
                  />
                </ListCard>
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
