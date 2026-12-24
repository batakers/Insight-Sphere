"use client";

import { ExternalLink } from "lucide-react";
import { Button } from "@/app/components/ui/button";
import { useTranslation } from "@/app/i18n";
import { AI } from "@/app/lib/ai-ui";
import { formatNumber } from "@/app/lib/format";
import type { BatchRun } from "@/app/lib/mlops-client";
import { formatDay, runMoment, trainedOn } from "@/app/lib/mlops-view";
import { PanelHead, PanelMeta, type PanelFrame } from "../PanelHead";
import { RunStatus, useRunLength } from "./BatchRows";

interface BatchDetailProps extends PanelFrame {
  run: BatchRun;
  onClose: () => void;
}

/** One nightly run: what it read and wrote, or why it stopped. */
export function BatchDetail({ run, onClose, inDialog, titleId }: BatchDetailProps) {
  const { t, lang } = useTranslation();
  const length = useRunLength();
  const start = runMoment(run.started_at, lang);
  const trained = trainedOn(run.model_version, lang);
  const rows: [string, string][] = [
    [t("mlops.col.length"), length(run)],
    [t("mlops.col.trigger"), t(`mlops.trigger.${run.trigger}`)],
    ...(run.replayed_day ? [[t("mlops.fact.replayed"), formatDay(run.replayed_day, lang)] as [string, string]] : []),
    ...(trained ? [[t("mlops.fact.trained"), trained] as [string, string]] : []),
    ...(run.error === null
      ? [
          [t("mlops.col.forecasts"), formatNumber(run.forecasts)] as [string, string],
          [t("mlops.fact.branches"), formatNumber(run.branches)] as [string, string],
        ]
      : []),
  ];

  return (
    <>
      <PanelHead title={t("mlops.run", { day: start.day })} onClose={onClose} inDialog={inDialog} titleId={titleId}>
        <PanelMeta>
          {start.time}–{runMoment(run.finished_at, lang).time} WIB
        </PanelMeta>
        <RunStatus run={run} />
      </PanelHead>

      {run.error !== null ? (
        <div className={AI.box}>
          <h3 className={AI.boxTitle}>{t("mlops.error")}</h3>
          <p className="m-0 font-mono text-small break-words">{run.error}</p>
          <p className={AI.panelMeta}>{t("mlops.error.kept")}</p>
        </div>
      ) : null}

      <dl className="m-0 flex flex-col">
        {rows.map(([label, value]) => (
          <div key={label} className={AI.priceRow}>
            <dt className="shrink-0 text-text-secondary">{label}</dt>
            <dd className={AI.priceValue}>{value}</dd>
          </div>
        ))}
      </dl>

      {run.log_url ? (
        <Button asChild variant="outline">
          <a href={run.log_url} target="_blank" rel="noreferrer">
            <ExternalLink aria-hidden="true" />
            {t("mlops.log")}
          </a>
        </Button>
      ) : null}
    </>
  );
}
