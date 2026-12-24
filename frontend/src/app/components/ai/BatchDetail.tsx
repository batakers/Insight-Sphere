"use client";

import { ExternalLink, X } from "lucide-react";
import { Button } from "@/app/components/ui/button";
import { SheetTitle } from "@/app/components/ui/sheet";
import { useTranslation } from "@/app/i18n";
import { AI } from "@/app/lib/ai-ui";
import { formatNumber } from "@/app/lib/format";
import type { BatchRun } from "@/app/lib/mlops-client";
import { formatDay, runMoment, trainedOn } from "@/app/lib/mlops-view";
import { RunStatus, useRunLength } from "./BatchRows";

interface BatchDetailProps {
  run: BatchRun;
  onClose: () => void;
  inDialog: boolean;
  titleId: string;
}

/** One nightly run: what it read and wrote, or why it stopped. */
export function BatchDetail({ run, onClose, inDialog, titleId }: BatchDetailProps) {
  const { t, lang } = useTranslation();
  const length = useRunLength();
  const start = runMoment(run.started_at, lang);
  const heading = (
    <h2 {...(inDialog ? {} : { id: titleId })} className={AI.panelTitle}>
      {t("mlops.run", { day: start.day })}
    </h2>
  );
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
      <div className={AI.panelHead}>
        <div className="min-w-0">
          {inDialog ? <SheetTitle asChild>{heading}</SheetTitle> : heading}
          <p className={AI.panelMeta}>
            {start.time}–{runMoment(run.finished_at, lang).time} WIB
          </p>
          <p className={AI.chips}>
            <RunStatus run={run} />
          </p>
        </div>
        <Button variant="secondary" size="icon" onClick={onClose} aria-label={t("mlops.close")}>
          <X aria-hidden="true" />
        </Button>
      </div>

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
