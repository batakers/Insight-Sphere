"use client";

import { useTranslation } from "@/app/i18n";
import type { StockMovementSource } from "@/app/lib/inventory-client";
import { GERAK } from "@/app/lib/pergerakan-ui";
import type { GerakEmptyKind, GerakTab } from "@/app/lib/pergerakan-view";
import { cn } from "@/app/lib/utils";

/** Grey rows the size of the final list: no zeros, no big spinner. */
export function GerakSkeleton() {
  const { t } = useTranslation();
  return (
    <div role="status" aria-label={t("gerak.loading")} className="flex flex-col gap-3 px-2 py-2">
      {Array.from({ length: 8 }, (_, row) => (
        <div key={row} aria-hidden="true" className="flex items-center gap-3">
          <span className={cn(GERAK.skeletonBlock, "h-5 w-11 shrink-0")} />
          <span className={cn(GERAK.skeletonBlock, "hidden h-6 w-20 shrink-0 md:block")} />
          <span className={cn(GERAK.skeletonBlock, "h-9 flex-1")} />
          <span className={cn(GERAK.skeletonBlock, "hidden h-5 w-1/6 md:block")} />
          <span className={cn(GERAK.skeletonBlock, "h-5 w-16 shrink-0")} />
        </div>
      ))}
    </div>
  );
}

interface GerakEmptyProps {
  kind: GerakEmptyKind | "no_branch";
  tab: GerakTab;
  source: StockMovementSource;
  isToday: boolean;
  /** Short summary of the active filters, e.g. "“kertas” · Rawamangun". */
  filterSummary: string | null;
  onClearFilters: () => void;
  onShowAll: () => void;
}

/** One short sentence and at most one real button. */
export function GerakEmpty({ kind, tab, source, isToday, filterSummary, onClearFilters, onShowAll }: GerakEmptyProps) {
  const { t } = useTranslation();
  const day =
    source === "cashier"
      ? t(isToday ? "gerak.empty.sales_today" : "gerak.empty.sales_day")
      : t(isToday ? "gerak.empty.today" : "gerak.empty.day");
  const title =
    kind === "no_branch"
      ? t("inventaris.empty.no_branches")
      : kind === "day"
        ? day
        : kind === "filter"
          ? t("gerak.empty.filter")
          : t(`gerak.empty.tab_${tab}`);

  return (
    <div role="status" className={GERAK.empty}>
      <p className={GERAK.emptyTitle}>{title}</p>
      {kind === "filter" && filterSummary ? <p className={GERAK.emptyDetail}>{filterSummary}</p> : null}
      {kind === "filter" ? (
        <button type="button" onClick={onClearFilters} className={GERAK.outlineButton}>
          {t("gerak.empty.clear")}
        </button>
      ) : null}
      {kind === "tab" ? (
        <button type="button" onClick={onShowAll} className={GERAK.outlineButton}>
          {t("gerak.empty.show_all")}
        </button>
      ) : null}
    </div>
  );
}
