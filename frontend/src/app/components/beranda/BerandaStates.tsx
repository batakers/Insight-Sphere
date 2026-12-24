"use client";

import { Button } from "@/app/components/ui/button";
import { Skeleton } from "@/app/components/ui/skeleton";
import { useTranslation } from "@/app/i18n";
import { BERANDA } from "@/app/lib/beranda-ui";
import { cn } from "@/app/lib/utils";

interface BerandaErrorNoteProps {
  /** Time of the dashboard numbers still on screen ("14.12"); null when they are fresh or never loaded. */
  lastUpdated: string | null;
  /** Only some sources failed (cash, stock, branches): their panels carry the mark. */
  partial: boolean;
  onRetry: () => void;
  retrying: boolean;
}

/** One note for the whole page, never per card ("Keadaan layar", state 3). */
export function BerandaErrorNote({ lastUpdated, partial, onRetry, retrying }: BerandaErrorNoteProps) {
  const { t } = useTranslation();
  return (
    <div role="alert" className={BERANDA.errorNote}>
      <span aria-hidden="true" className={BERANDA.errorDot} />
      <span className="min-w-0 flex-1">
        <span className="font-medium">{t("beranda.error.title")}</span>
        {lastUpdated ? <> {t("beranda.error.since", { time: lastUpdated })}</> : null}
        {!lastUpdated && partial ? <> {t("beranda.error.partial")}</> : null}
      </span>
      <Button variant="outline" onClick={onRetry} disabled={retrying}>
        {t("beranda.error.retry")}
      </Button>
    </div>
  );
}

/** Grey blocks the size of the final content: no zeros, no big spinner (state 1). */
export function BerandaSkeleton({ kpiCount }: { kpiCount: number }) {
  const { t } = useTranslation();
  return (
    <div role="status" aria-label={t("beranda.loading")} className="appear-late flex flex-col gap-3 md:gap-3.5">
      <div className={BERANDA.kpiGrid}>
        {Array.from({ length: kpiCount }, (_, index) => (
          <div key={index} className={cn(BERANDA.blank, BERANDA.kpi)}>
            <Skeleton aria-hidden="true" className="h-3 w-1/2" />
            <Skeleton aria-hidden="true" className="h-7 w-4/5" />
            <Skeleton aria-hidden="true" className="h-3 w-2/3" />
          </div>
        ))}
      </div>
      <div className={cn(BERANDA.blank, "flex flex-col gap-3 p-4 md:p-5")}>
        <Skeleton aria-hidden="true" className="h-5 w-40" />
        {Array.from({ length: 6 }, (_, row) => (
          <div key={row} className="flex items-center gap-2">
            <Skeleton aria-hidden="true" className="h-5 w-1/5" />
            {Array.from({ length: 7 }, (_, cell) => (
              <Skeleton key={cell} aria-hidden="true" className="h-6 flex-1 rounded-full" />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
