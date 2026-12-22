"use client";

import { useTranslation } from "@/app/i18n";
import { RIWAYAT } from "@/app/lib/riwayat-ui";
import type { RiwayatEmptyKind, RiwayatTab } from "@/app/lib/riwayat-view";
import { cn } from "@/app/lib/utils";

/** Grey rows the size of the final list: no zeros, no big spinner. */
export function RiwayatSkeleton() {
  const { t } = useTranslation();
  return (
    <div role="status" aria-label={t("riwayat.loading")} className="flex flex-col gap-3 px-2 py-2">
      {Array.from({ length: 8 }, (_, row) => (
        <div key={row} aria-hidden="true" className="flex items-center gap-3">
          <span className={cn(RIWAYAT.skeletonBlock, "h-5 w-11 shrink-0")} />
          <span className={cn(RIWAYAT.skeletonBlock, "h-8 w-2/5 md:w-1/6")} />
          <span className={cn(RIWAYAT.skeletonBlock, "hidden h-5 flex-1 md:block")} />
          <span className={cn(RIWAYAT.skeletonBlock, "hidden h-5 flex-1 md:block")} />
          <span className={cn(RIWAYAT.skeletonBlock, "ml-auto h-5 w-20 md:ml-0")} />
        </div>
      ))}
    </div>
  );
}

interface RiwayatEmptyProps {
  kind: RiwayatEmptyKind;
  tab: RiwayatTab;
  isToday: boolean;
  /** One shift is on screen instead of a day. */
  inShift: boolean;
  /** Short summary of the active filters, e.g. "“F1DC” · Rawamangun". */
  filterSummary: string | null;
  onClearFilters: () => void;
  onShowAll: () => void;
}

/** One short sentence and at most one real button. */
export function RiwayatEmpty({ kind, tab, isToday, inShift, filterSummary, onClearFilters, onShowAll }: RiwayatEmptyProps) {
  const { t } = useTranslation();
  const title =
    kind === "day"
      ? t(inShift ? "riwayat.empty.shift" : isToday ? "riwayat.empty.today" : "riwayat.empty.day")
      : kind === "filter"
        ? t("riwayat.empty.filter")
        : t(`riwayat.empty.tab_${tab}`);

  return (
    <div role="status" className={RIWAYAT.empty}>
      <p className={RIWAYAT.emptyTitle}>{title}</p>
      {kind === "filter" && filterSummary ? <p className={RIWAYAT.emptyDetail}>{filterSummary}</p> : null}
      {kind === "filter" ? (
        <button type="button" onClick={onClearFilters} className={RIWAYAT.outlineButton}>
          {t("riwayat.empty.clear")}
        </button>
      ) : null}
      {kind === "tab" ? (
        <button type="button" onClick={onShowAll} className={RIWAYAT.outlineButton}>
          {t("riwayat.empty.show_all")}
        </button>
      ) : null}
    </div>
  );
}
