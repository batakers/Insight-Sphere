"use client";

import { useTranslation } from "@/app/i18n";
import type { CabangEmptyKind, CabangTab } from "@/app/lib/cabang-view";
import { EmptyNote, ErrorNote } from "../Notes";

interface CabangErrorNoteProps {
  /** Time of the list still on screen ("14.12"); null when nothing was loaded yet. */
  lastUpdated: string | null;
  onRetry: () => void;
  retrying: boolean;
}

export function CabangErrorNote({ lastUpdated, onRetry, retrying }: CabangErrorNoteProps) {
  const { t } = useTranslation();
  return (
    <ErrorNote onRetry={onRetry} retrying={retrying}>
      <span className="font-medium">{t("cabang.error.title")}</span>
      {lastUpdated ? <> {t("cabang.error.since", { time: lastUpdated })}</> : null}
    </ErrorNote>
  );
}

interface CabangEmptyProps {
  kind: CabangEmptyKind;
  tab: CabangTab;
  query: string;
  onClear: () => void;
  onAdd: () => void;
}

/** One short sentence and at most one real button. */
export function CabangEmpty({ kind, tab, query, onClear, onAdd }: CabangEmptyProps) {
  const { t } = useTranslation();
  const title =
    kind === "store"
      ? t("cabang.empty.store")
      : kind === "filter"
        ? t("cabang.empty.filter", { query: query.trim() })
        : t(tab === "inactive" ? "cabang.empty.inactive" : "cabang.empty.active");
  return (
    <EmptyNote
      title={title}
      action={
        kind === "store"
          ? { label: t("cabang.add"), onClick: onAdd }
          : { label: t("cabang.empty.show_all"), onClick: onClear }
      }
    />
  );
}
