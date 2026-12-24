"use client";

import type { ComponentProps } from "react";
import { RevealItem, RevealRow } from "@/app/components/motion/Reveal";
import { Badge } from "@/app/components/ui/badge";
import { DataTable, type DataColumn } from "@/app/components/ui/data-table";
import { useTranslation } from "@/app/i18n";
import { AI } from "@/app/lib/ai-ui";
import { formatDuration, formatNumber } from "@/app/lib/format";
import type { BatchRun } from "@/app/lib/mlops-client";
import { runMoment, runSeconds } from "@/app/lib/mlops-view";
import { cn } from "@/app/lib/utils";

/** "24 detik" of one run in the chosen language. */
export function useRunLength() {
  const { lang } = useTranslation();
  return (run: BatchRun) => formatDuration(runSeconds(run), lang === "ID" ? "id-ID" : "en-US");
}

export function RunStatus({ run }: { run: BatchRun }) {
  const { t } = useTranslation();
  return (
    <Badge variant={run.error === null ? "muted" : "danger"} className="font-normal">
      {t(run.error === null ? "mlops.status.ok" : "mlops.status.failed")}
    </Badge>
  );
}

/** The columns from 768 px; the newest run first until the user clicks a title. */
export function useBatchColumns(): DataColumn<BatchRun>[] {
  const { t, lang } = useTranslation();
  const length = useRunLength();
  const status = (run: BatchRun) => t(run.error === null ? "mlops.status.ok" : "mlops.status.failed");
  const trigger = (run: BatchRun) => t(`mlops.trigger.${run.trigger}`);
  return [
    {
      id: "day",
      title: t("mlops.col.day"),
      sortBy: (run) => run.started_at,
      cell: (run) => runMoment(run.started_at, lang).day,
    },
    {
      id: "start",
      title: t("mlops.col.start"),
      cell: (run) => <span className="tabular-nums">{runMoment(run.started_at, lang).time}</span>,
    },
    { id: "length", title: t("mlops.col.length"), numeric: true, sortBy: runSeconds, cell: length },
    {
      id: "forecasts",
      title: t("mlops.col.forecasts"),
      numeric: true,
      sortBy: (run) => (run.error === null ? run.forecasts : undefined),
      cell: (run) => (run.error === null ? formatNumber(run.forecasts) : <span className={AI.noValue}>—</span>),
    },
    { id: "status", title: t("mlops.col.status"), sortBy: status, cell: (run) => <RunStatus run={run} /> },
    { id: "trigger", title: t("mlops.col.trigger"), sortBy: trigger, cell: trigger },
  ];
}

interface BatchRowsProps {
  headers: ComponentProps<typeof DataTable<BatchRun>>["headers"];
  runs: BatchRun[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onSort: () => void;
}

/** Table from 768 px, one list row per run on phones. */
export function BatchRows({ headers, runs, selectedId, onSelect, onSort }: BatchRowsProps) {
  const { t, lang } = useTranslation();
  const length = useRunLength();

  return (
    <>
      <RevealItem className="hidden md:block">
        <DataTable
          label={t("mlops.runs")}
          headers={headers}
          rows={runs}
          rowKey={(run) => run.id}
          selectedKey={selectedId}
          onSelect={onSelect}
          onSort={onSort}
          className="min-w-150"
        />
      </RevealItem>

      <ul className={cn(AI.list, "md:hidden")}>
        {runs.map((run) => {
          const moment = runMoment(run.started_at, lang);
          return (
            <RevealRow key={run.id}>
              <button
                type="button"
                aria-pressed={run.id === selectedId}
                onClick={() => onSelect(run.id)}
                className={cn(AI.listItem, "items-start", run.id === selectedId && AI.listItemSelected)}
              >
                <span className={AI.listText}>
                  {moment.day} · {moment.time}
                  <span className={AI.meta}>
                    {t(`mlops.trigger.${run.trigger}`)} · {length(run)}
                  </span>
                </span>
                <span className={AI.listEnd}>
                  <RunStatus run={run} />
                </span>
              </button>
            </RevealRow>
          );
        })}
      </ul>
    </>
  );
}
