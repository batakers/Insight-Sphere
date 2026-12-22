"use client";

import { useTranslation } from "@/app/i18n";
import { formatNumber } from "@/app/lib/format";
import { PENGGUNA } from "@/app/lib/pengguna-ui";
import type { PenggunaEmptyKind, PenggunaTab } from "@/app/lib/pengguna-view";
import { cn } from "@/app/lib/utils";

interface PenggunaErrorNoteProps {
  /** Time of the list still on screen ("14.12"); null when nothing was loaded yet. */
  lastUpdated: string | null;
  onRetry: () => void;
  retrying: boolean;
}

/** One note for the whole page, never per card. */
export function PenggunaErrorNote({ lastUpdated, onRetry, retrying }: PenggunaErrorNoteProps) {
  const { t } = useTranslation();
  return (
    <div role="alert" className={PENGGUNA.errorNote}>
      <span aria-hidden="true" className={PENGGUNA.errorDot} />
      <span className="min-w-0 flex-1">
        <span className="font-medium">{t("pengguna.error.title")}</span>
        {lastUpdated ? <> {t("pengguna.error.since", { time: lastUpdated })}</> : null}
      </span>
      <button type="button" onClick={onRetry} disabled={retrying} className={PENGGUNA.outlineButton}>
        {t("pengguna.error.retry")}
      </button>
    </div>
  );
}

/** Grey blocks the size of the final content: no zeros, no big spinner. */
export function PenggunaSkeleton() {
  const { t } = useTranslation();
  return (
    <div role="status" aria-label={t("pengguna.loading")} className="flex flex-col gap-3 md:gap-3.5">
      <div className="flex gap-5.5">
        <span aria-hidden="true" className={cn(PENGGUNA.skeletonBlock, "h-6 w-20")} />
        <span aria-hidden="true" className={cn(PENGGUNA.skeletonBlock, "h-6 w-16")} />
        <span aria-hidden="true" className={cn(PENGGUNA.skeletonBlock, "h-6 w-24")} />
      </div>
      <div className="flex flex-wrap gap-2">
        <span aria-hidden="true" className={cn(PENGGUNA.skeletonBlock, "h-11 w-52 rounded-full")} />
        <span aria-hidden="true" className={cn(PENGGUNA.skeletonBlock, "h-11 w-32 rounded-full")} />
        <span aria-hidden="true" className={cn(PENGGUNA.skeletonBlock, "h-11 w-36 rounded-full")} />
      </div>
      <div className={cn(PENGGUNA.card, "flex flex-col gap-3 px-4 py-4")}>
        {Array.from({ length: 8 }, (_, row) => (
          <div key={row} className="flex items-center gap-3">
            <span aria-hidden="true" className={cn(PENGGUNA.skeletonBlock, "size-7.5 shrink-0 rounded-full")} />
            <span aria-hidden="true" className={cn(PENGGUNA.skeletonBlock, "h-8 w-2/5 md:w-1/4")} />
            <span aria-hidden="true" className={cn(PENGGUNA.skeletonBlock, "hidden h-5 flex-1 md:block")} />
            <span aria-hidden="true" className={cn(PENGGUNA.skeletonBlock, "hidden h-5 flex-1 md:block")} />
            <span aria-hidden="true" className={cn(PENGGUNA.skeletonBlock, "ml-auto h-6 w-16 rounded-full md:ml-0")} />
          </div>
        ))}
      </div>
    </div>
  );
}

interface PenggunaEmptyProps {
  kind: PenggunaEmptyKind;
  tab: PenggunaTab;
  /** Short summary of the active filters, e.g. "“raka” · Kasir". */
  filterSummary: string | null;
  onClearFilters: () => void;
  onShowAll: () => void;
}

/** One short sentence and at most one real button. */
export function PenggunaEmpty({ kind, tab, filterSummary, onClearFilters, onShowAll }: PenggunaEmptyProps) {
  const { t } = useTranslation();
  const title =
    kind === "store"
      ? t("pengguna.empty.store")
      : kind === "filter"
        ? t("pengguna.empty.filter")
        : tab === "inactive"
          ? t("pengguna.empty.tab_inactive")
          : tab === "invited"
            ? t("pengguna.empty.tab_invited")
            : t("pengguna.empty.tab_active");

  return (
    <div role="status" className={PENGGUNA.empty}>
      <p className={PENGGUNA.emptyTitle}>{title}</p>
      {kind === "filter" && filterSummary ? <p className={PENGGUNA.emptyDetail}>{filterSummary}</p> : null}
      {kind === "filter" ? (
        <button type="button" onClick={onClearFilters} className={PENGGUNA.outlineButton}>
          {t("pengguna.empty.clear")}
        </button>
      ) : null}
      {kind === "tab" ? (
        <button type="button" onClick={onShowAll} className={PENGGUNA.outlineButton}>
          {t("pengguna.empty.show_all")}
        </button>
      ) : null}
    </div>
  );
}

interface PenggunaPagerProps {
  from: number;
  to: number;
  total: number;
  page: number;
  pageCount: number;
  onPage: (page: number) => void;
  /** Name of the page list for screen readers; the user list by default. */
  label?: string;
}

/** "1–8 dari 41" with Sebelumnya / Berikutnya (44 px). */
export function PenggunaPager({ from, to, total, page, pageCount, onPage, label }: PenggunaPagerProps) {
  const { t } = useTranslation();
  return (
    <nav aria-label={label ?? t("pengguna.page.label")} className={PENGGUNA.pager}>
      <span className={PENGGUNA.pagerFacts}>
        {t("pengguna.page.range", { from: formatNumber(from), to: formatNumber(to), total: formatNumber(total) })}
      </span>
      {pageCount > 1 ? (
        <span className={PENGGUNA.pagerButtons}>
          <button type="button" disabled={page <= 1} onClick={() => onPage(page - 1)} className={PENGGUNA.outlineButton}>
            {t("pengguna.page.prev")}
          </button>
          <button
            type="button"
            disabled={page >= pageCount}
            onClick={() => onPage(page + 1)}
            className={PENGGUNA.outlineButton}
          >
            {t("pengguna.page.next")}
          </button>
        </span>
      ) : null}
    </nav>
  );
}
