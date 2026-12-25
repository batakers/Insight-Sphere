"use client";

import { useTranslation } from "@/app/i18n";
import type { RiwayatEmptyKind, RiwayatTab } from "@/app/lib/riwayat-view";
import { EmptyNote } from "../Notes";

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
  /** Yesterday from today, today from any other day. */
  onOtherDay: () => void;
}

/** One short sentence and at most one real button. */
export function RiwayatEmpty({
  kind,
  tab,
  isToday,
  inShift,
  filterSummary,
  onClearFilters,
  onShowAll,
  onOtherDay,
}: RiwayatEmptyProps) {
  const { t } = useTranslation();
  const title =
    kind === "day"
      ? t(inShift ? "riwayat.empty.shift" : isToday ? "riwayat.empty.today" : "riwayat.empty.day")
      : kind === "filter"
        ? t("riwayat.empty.filter")
        : t(`riwayat.empty.tab_${tab}`);

  return (
    <EmptyNote
      title={title}
      detail={kind === "filter" ? filterSummary : null}
      action={
        kind === "filter"
          ? { label: t("riwayat.empty.clear"), onClick: onClearFilters }
          : kind === "tab"
            ? { label: t("riwayat.empty.show_all"), onClick: onShowAll }
            : inShift
              ? null
              : { label: t(isToday ? "day.yesterday" : "day.today"), onClick: onOtherDay }
      }
    />
  );
}
