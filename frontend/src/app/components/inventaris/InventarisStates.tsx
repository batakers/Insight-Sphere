"use client";

import { useTranslation } from "@/app/i18n";
import { INVENTARIS } from "@/app/lib/inventaris-ui";
import type { InventarisEmptyKind } from "@/app/lib/inventaris-view";
import { cn } from "@/app/lib/utils";

interface InventarisErrorNoteProps {
  /** Time of the stock still on screen ("14.12"); null when nothing was loaded yet. */
  lastUpdated: string | null;
  onRetry: () => void;
  retrying: boolean;
}

/** One note for the whole page, never per card ("Keadaan layar", state 3). */
export function InventarisErrorNote({ lastUpdated, onRetry, retrying }: InventarisErrorNoteProps) {
  const { t } = useTranslation();
  return (
    <div role="alert" className={INVENTARIS.errorNote}>
      <span aria-hidden="true" className={INVENTARIS.errorDot} />
      <span className="min-w-0 flex-1">
        <span className="font-medium">{t("inventaris.error.title")}</span>
        {lastUpdated ? <> {t("inventaris.error.since", { time: lastUpdated })}</> : null}
      </span>
      <button type="button" onClick={onRetry} disabled={retrying} className={INVENTARIS.outlineButton}>
        {t("inventaris.error.retry")}
      </button>
    </div>
  );
}

/** Grey blocks the size of the final content: no zeros, no big spinner (state 1). */
export function InventarisSkeleton() {
  const { t } = useTranslation();
  return (
    <div role="status" aria-label={t("inventaris.loading")} className="flex flex-col gap-3 md:gap-3.5">
      <div className="flex gap-5.5">
        <span aria-hidden="true" className={cn(INVENTARIS.skeletonBlock, "h-6 w-20")} />
        <span aria-hidden="true" className={cn(INVENTARIS.skeletonBlock, "h-6 w-28")} />
      </div>
      <div className="flex flex-wrap gap-2">
        <span aria-hidden="true" className={cn(INVENTARIS.skeletonBlock, "h-11 w-56 rounded-full")} />
        <span aria-hidden="true" className={cn(INVENTARIS.skeletonBlock, "h-11 w-36 rounded-full")} />
        <span aria-hidden="true" className={cn(INVENTARIS.skeletonBlock, "h-11 w-40 rounded-full")} />
      </div>
      <div className={cn(INVENTARIS.card, "flex flex-col gap-2.5 px-4 py-4")}>
        {Array.from({ length: 8 }, (_, row) => (
          <div key={row} className="flex items-center gap-2">
            <span aria-hidden="true" className={cn(INVENTARIS.skeletonBlock, "h-8 w-2/5 md:w-1/5")} />
            {Array.from({ length: 6 }, (_, cell) => (
              <span
                key={cell}
                aria-hidden="true"
                className={cn(INVENTARIS.skeletonBlock, "h-6 flex-1 rounded-full", cell > 1 && "hidden md:block")}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

interface InventarisEmptyProps {
  kind: InventarisEmptyKind;
  /** Short summary of the active filters, e.g. "“hvs” · Kertas". */
  filterSummary: string | null;
  onClearFilters: () => void;
  onShowAll: () => void;
}

/** One short sentence and at most one real button (state 6). */
export function InventarisEmpty({ kind, filterSummary, onClearFilters, onShowAll }: InventarisEmptyProps) {
  const { t } = useTranslation();
  const title =
    kind === "store"
      ? t("inventaris.empty.store")
      : kind === "no_branches"
        ? t("inventaris.empty.no_branches")
        : kind === "filter"
          ? t("inventaris.empty.filter")
          : t("inventaris.empty.restock");

  return (
    <div role="status" className={INVENTARIS.empty}>
      <p className={INVENTARIS.emptyTitle}>{title}</p>
      {kind === "filter" && filterSummary ? <p className={INVENTARIS.emptyDetail}>{filterSummary}</p> : null}
      {kind === "filter" ? (
        <button type="button" onClick={onClearFilters} className={INVENTARIS.outlineButton}>
          {t("inventaris.empty.clear")}
        </button>
      ) : null}
      {kind === "restock_none" ? (
        <button type="button" onClick={onShowAll} className={INVENTARIS.outlineButton}>
          {t("inventaris.empty.show_all")}
        </button>
      ) : null}
    </div>
  );
}
