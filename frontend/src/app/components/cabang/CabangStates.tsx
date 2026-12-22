"use client";

import { useTranslation } from "@/app/i18n";
import { CABANG } from "@/app/lib/cabang-ui";
import type { CabangEmptyKind, CabangTab } from "@/app/lib/cabang-view";
import { cn } from "@/app/lib/utils";

interface CabangErrorNoteProps {
  /** Time of the list still on screen ("14.12"); null when nothing was loaded yet. */
  lastUpdated: string | null;
  onRetry: () => void;
  retrying: boolean;
}

export function CabangErrorNote({ lastUpdated, onRetry, retrying }: CabangErrorNoteProps) {
  const { t } = useTranslation();
  return (
    <div role="alert" className={CABANG.errorNote}>
      <span aria-hidden="true" className={CABANG.errorDot} />
      <span className="min-w-0 flex-1">
        <span className="font-medium">{t("cabang.error.title")}</span>
        {lastUpdated ? <> {t("cabang.error.since", { time: lastUpdated })}</> : null}
      </span>
      <button type="button" onClick={onRetry} disabled={retrying} className={CABANG.outlineButton}>
        {t("cabang.error.retry")}
      </button>
    </div>
  );
}

/** Grey blocks the size of the final content. */
export function CabangSkeleton() {
  const { t } = useTranslation();
  return (
    <div role="status" aria-label={t("cabang.loading")} className={CABANG.main}>
      <span aria-hidden="true" className={cn(CABANG.skeletonBlock, "h-11 w-full rounded-full md:w-60")} />
      <div className={cn(CABANG.card, "flex flex-col gap-3 px-4 py-4")}>
        {Array.from({ length: 4 }, (_, row) => (
          <span key={row} aria-hidden="true" className={cn(CABANG.skeletonBlock, "h-11 w-full")} />
        ))}
      </div>
    </div>
  );
}

interface CabangEmptyProps {
  kind: CabangEmptyKind;
  tab: CabangTab;
  query: string;
  onClear: () => void;
}

/** One short sentence and at most one real button. */
export function CabangEmpty({ kind, tab, query, onClear }: CabangEmptyProps) {
  const { t } = useTranslation();
  const title =
    kind === "store"
      ? t("cabang.empty.store")
      : kind === "filter"
        ? t("cabang.empty.filter", { query: query.trim() })
        : t(tab === "inactive" ? "cabang.empty.inactive" : "cabang.empty.active");
  return (
    <div role="status" className={CABANG.empty}>
      <p className={CABANG.emptyTitle}>{title}</p>
      {kind === "store" ? null : (
        <button type="button" onClick={onClear} className={CABANG.outlineButton}>
          {t("cabang.empty.show_all")}
        </button>
      )}
    </div>
  );
}
