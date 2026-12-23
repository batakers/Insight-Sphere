"use client";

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
    <span className={run.error === null ? AI.runStatus.ok : AI.runStatus.failed}>
      {t(run.error === null ? "mlops.status.ok" : "mlops.status.failed")}
    </span>
  );
}

interface BatchRowsProps {
  runs: readonly BatchRun[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}

/** Table from 768 px, one list row per run on phones; newest first. */
export function BatchRows({ runs, selectedId, onSelect }: BatchRowsProps) {
  const { t, lang } = useTranslation();
  const length = useRunLength();

  return (
    <>
      <div className={cn(AI.scroller, "hidden md:block")}>
        <table className={AI.table}>
          <thead>
            <tr>
              <th scope="col" className={AI.th}>{t("mlops.col.day")}</th>
              <th scope="col" className={AI.th}>{t("mlops.col.start")}</th>
              <th scope="col" className={cn(AI.th, AI.thEnd)}>{t("mlops.col.length")}</th>
              <th scope="col" className={cn(AI.th, AI.thEnd)}>{t("mlops.col.forecasts")}</th>
              <th scope="col" className={AI.th}>{t("mlops.col.status")}</th>
              <th scope="col" className={AI.th}>{t("mlops.col.trigger")}</th>
            </tr>
          </thead>
          <tbody>
            {runs.map((run, index) => {
              const moment = runMoment(run.started_at, lang);
              const selected = run.id === selectedId;
              const cell = cn(AI.td, selected && AI.cellSelected);
              return (
                <tr
                  key={run.id}
                  onClick={() => onSelect(run.id)}
                  className={cn(AI.row, index === runs.length - 1 && AI.lastRow)}
                >
                  <td className={cell}>
                    <button type="button" aria-pressed={selected} className={AI.rowButton}>
                      {moment.day}
                    </button>
                  </td>
                  <td className={cn(cell, "tabular-nums")}>{moment.time}</td>
                  <td className={cn(cell, AI.number)}>{length(run)}</td>
                  <td className={cn(cell, AI.number)}>
                    {run.error === null ? formatNumber(run.forecasts) : <span className={AI.noValue}>—</span>}
                  </td>
                  <td className={cell}>
                    <RunStatus run={run} />
                  </td>
                  <td className={cell}>{t(`mlops.trigger.${run.trigger}`)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <ul className={cn(AI.list, "md:hidden")}>
        {runs.map((run) => {
          const moment = runMoment(run.started_at, lang);
          return (
            <li key={run.id}>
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
            </li>
          );
        })}
      </ul>
    </>
  );
}
