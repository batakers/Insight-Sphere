"use client";

import { useTranslation } from "@/app/i18n";
import type { StockMovementSource } from "@/app/lib/inventory-client";
import type { GerakEmptyKind, GerakTab } from "@/app/lib/pergerakan-view";
import { EmptyNote } from "../Notes";

interface GerakEmptyProps {
  kind: GerakEmptyKind | "no_branch";
  tab: GerakTab;
  source: StockMovementSource;
  isToday: boolean;
  /** Short summary of the active filters, e.g. "“kertas” · Rawamangun". */
  filterSummary: string | null;
  onClearFilters: () => void;
  onShowAll: () => void;
  /** Yesterday from today, today from any other day. */
  onOtherDay: () => void;
}

/** One short sentence and at most one real button. */
export function GerakEmpty({
  kind,
  tab,
  source,
  isToday,
  filterSummary,
  onClearFilters,
  onShowAll,
  onOtherDay,
}: GerakEmptyProps) {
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
    <EmptyNote
      title={title}
      detail={kind === "filter" ? filterSummary : null}
      action={
        kind === "filter"
          ? { label: t("gerak.empty.clear"), onClick: onClearFilters }
          : kind === "tab"
            ? { label: t("gerak.empty.show_all"), onClick: onShowAll }
            : kind === "day"
              ? { label: t(isToday ? "day.yesterday" : "day.today"), onClick: onOtherDay }
              : null
      }
    />
  );
}
