"use client";

import { useTranslation } from "@/app/i18n";
import type { ShiftEmptyKind, ShiftTab } from "@/app/lib/shift-kas-view";
import { EmptyNote, ErrorNote } from "../Notes";

interface ShiftErrorNoteProps {
  /** Time of the list still on screen ("14.12"); null when nothing was loaded yet. */
  lastUpdated: string | null;
  onRetry: () => void;
  retrying: boolean;
}

/** One note for the whole page, never per card. */
export function ShiftErrorNote({ lastUpdated, onRetry, retrying }: ShiftErrorNoteProps) {
  const { t } = useTranslation();
  return (
    <ErrorNote onRetry={onRetry} retrying={retrying}>
      <span className="font-medium">{t("shiftkas.error.title")}</span>
      {lastUpdated ? <> {t("shiftkas.error.since", { time: lastUpdated })}</> : null}
    </ErrorNote>
  );
}

interface ShiftEmptyProps {
  kind: ShiftEmptyKind;
  tab: ShiftTab;
  isToday: boolean;
  /** Short summary of the active filters, e.g. "“dimas” · Rawamangun". */
  filterSummary: string | null;
  onClearFilters: () => void;
  onShowAll: () => void;
  /** Yesterday from today, today from any other day. */
  onOtherDay: () => void;
}

/** One short sentence and at most one real button. */
export function ShiftEmpty({
  kind,
  tab,
  isToday,
  filterSummary,
  onClearFilters,
  onShowAll,
  onOtherDay,
}: ShiftEmptyProps) {
  const { t } = useTranslation();
  const title =
    kind === "day"
      ? t(isToday ? "shiftkas.empty.today" : "shiftkas.empty.day")
      : kind === "filter"
        ? t("shiftkas.empty.filter")
        : t(`shiftkas.empty.tab_${tab}`);

  return (
    <EmptyNote
      title={title}
      detail={kind === "filter" ? filterSummary : null}
      action={
        kind === "filter"
          ? { label: t("shiftkas.empty.clear"), onClick: onClearFilters }
          : kind === "tab"
            ? { label: t("shiftkas.empty.show_all"), onClick: onShowAll }
            : { label: t(isToday ? "day.yesterday" : "day.today"), onClick: onOtherDay }
      }
    />
  );
}
