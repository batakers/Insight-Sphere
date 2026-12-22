"use client";

import { useTranslation } from "@/app/i18n";
import { SHIFT_KAS } from "@/app/lib/shift-kas-ui";
import type { ShiftEmptyKind, ShiftTab } from "@/app/lib/shift-kas-view";
import { cn } from "@/app/lib/utils";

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
    <div role="alert" className={SHIFT_KAS.errorNote}>
      <span aria-hidden="true" className={SHIFT_KAS.errorDot} />
      <span className="min-w-0 flex-1">
        <span className="font-medium">{t("shiftkas.error.title")}</span>
        {lastUpdated ? <> {t("shiftkas.error.since", { time: lastUpdated })}</> : null}
      </span>
      <button type="button" onClick={onRetry} disabled={retrying} className={SHIFT_KAS.outlineButton}>
        {t("shiftkas.error.retry")}
      </button>
    </div>
  );
}

/** One warning about what the numbers do not contain. */
export function ShiftNote({ text }: { text: string }) {
  return (
    <p className={cn(SHIFT_KAS.note, "m-0")}>
      <span aria-hidden="true" className={SHIFT_KAS.noteDot} />
      <span className="min-w-0 flex-1">{text}</span>
    </p>
  );
}

/** Grey rows the size of the final list: no zeros, no big spinner. */
export function ShiftSkeleton() {
  const { t } = useTranslation();
  return (
    <div role="status" aria-label={t("shiftkas.loading")} className="flex flex-col gap-3 px-2 py-2">
      {Array.from({ length: 6 }, (_, row) => (
        <div key={row} className="flex items-center gap-3">
          <span aria-hidden="true" className={cn(SHIFT_KAS.skeletonBlock, "size-7.5 shrink-0 rounded-full")} />
          <span aria-hidden="true" className={cn(SHIFT_KAS.skeletonBlock, "h-8 w-2/5 md:w-1/4")} />
          <span aria-hidden="true" className={cn(SHIFT_KAS.skeletonBlock, "hidden h-5 flex-1 md:block")} />
          <span aria-hidden="true" className={cn(SHIFT_KAS.skeletonBlock, "hidden h-5 flex-1 md:block")} />
          <span aria-hidden="true" className={cn(SHIFT_KAS.skeletonBlock, "ml-auto h-6 w-20 rounded-full md:ml-0")} />
        </div>
      ))}
    </div>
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
}

/** One short sentence and at most one real button. */
export function ShiftEmpty({ kind, tab, isToday, filterSummary, onClearFilters, onShowAll }: ShiftEmptyProps) {
  const { t } = useTranslation();
  const title =
    kind === "day"
      ? t(isToday ? "shiftkas.empty.today" : "shiftkas.empty.day")
      : kind === "filter"
        ? t("shiftkas.empty.filter")
        : t(`shiftkas.empty.tab_${tab}`);

  return (
    <div role="status" className={SHIFT_KAS.empty}>
      <p className={SHIFT_KAS.emptyTitle}>{title}</p>
      {kind === "filter" && filterSummary ? <p className={SHIFT_KAS.emptyDetail}>{filterSummary}</p> : null}
      {kind === "filter" ? (
        <button type="button" onClick={onClearFilters} className={SHIFT_KAS.outlineButton}>
          {t("shiftkas.empty.clear")}
        </button>
      ) : null}
      {kind === "tab" ? (
        <button type="button" onClick={onShowAll} className={SHIFT_KAS.outlineButton}>
          {t("shiftkas.empty.show_all")}
        </button>
      ) : null}
    </div>
  );
}
