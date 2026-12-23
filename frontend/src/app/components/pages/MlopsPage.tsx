"use client";

/**
 * MLOps (SPEC 4.7, Tahap 6): did the nightly batch run, and how good is the
 * demo model? Every number is measured; the shop's own model comes later.
 */
import { useState } from "react";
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
import { BatchRows } from "../ai/BatchRows";
import { PenggunaPager } from "../pengguna/PenggunaStates";

/** Months of the shop's own sales before its own model can be trained (SPEC 4.7). */
const MONTHS_NEEDED = 6;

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
  const slice = paginate(filterRuns(runs, tab), page);
  const selected = runs.find((run) => run.id === selectedId) ?? null;
  const trained = trainedOn(runs.find((run) => run.model_version)?.model_version ?? null, lang);

  return (
    <div className={AI.page}>
      <div className={cn(AI.layout, docked && selected && AI.layoutWithPanel)}>
        <div className={AI.main}>
          <div className={AI.header}>
            <div className="min-w-0">
              <h1 className={AI.title}>{t("mlops.title")}</h1>
              <p className={AI.facts}>
                {[...(trained ? [t("mlops.trained", { date: trained })] : []), t("mlops.schedule")].join(" · ")}
              </p>
            </div>
            <div className={AI.headEnd}>
              <span className={AI.demo}>{t("ai.demo")}</span>
            </div>
          </div>

          {isError ? (
            <div role="alert" className={AI.formError}>
              <span className="min-w-0 flex-1">{t("mlops.load_error")}</span>
              <button type="button" onClick={retry} disabled={isRetrying} className={AI.outlineButton}>
                {t("ai.retry")}
              </button>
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

          {runs.length > 0 ? (
            <div role="group" aria-label={t("mlops.tabs")} className={AI.tabs}>
              {RUN_TABS.map((value) => (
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
                  {t(`mlops.tab.${value}`)} <span className={AI.tabCount}>{formatNumber(counts[value])}</span>
                </button>
              ))}
            </div>
          ) : null}

          {batches || !isError ? (
            <section aria-label={t("mlops.runs")} className={AI.card}>
              {!batches ? (
                <div role="status" aria-label={t("mlops.loading")} className="flex flex-col gap-3 p-2">
                  {[0, 1, 2, 3].map((row) => (
                    <span key={row} aria-hidden="true" className={cn(AI.skeletonBlock, "h-11 w-full")} />
                  ))}
                </div>
              ) : slice.total === 0 ? (
                <p role="status" className="m-0 px-2 py-8 text-center text-body text-text-secondary">
                  {t(runs.length > 0 ? "mlops.no_match" : "mlops.empty")}
                </p>
              ) : (
                <>
                  <BatchRows runs={slice.items} selectedId={selectedId} onSelect={setSelectedId} />
                  <PenggunaPager
                    label={t("mlops.runs")}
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
