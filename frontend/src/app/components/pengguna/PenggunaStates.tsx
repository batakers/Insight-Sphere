"use client";

import { useTranslation } from "@/app/i18n";
import type { PenggunaEmptyKind, PenggunaTab } from "@/app/lib/pengguna-view";
import { EmptyNote, ErrorNote } from "../Notes";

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
    <ErrorNote onRetry={onRetry} retrying={retrying}>
      <span className="font-medium">{t("pengguna.error.title")}</span>
      {lastUpdated ? <> {t("pengguna.error.since", { time: lastUpdated })}</> : null}
    </ErrorNote>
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
    <EmptyNote
      title={title}
      detail={kind === "filter" ? filterSummary : null}
      action={
        kind === "filter"
          ? { label: t("pengguna.empty.clear"), onClick: onClearFilters }
          : kind === "tab"
            ? { label: t("pengguna.empty.show_all"), onClick: onShowAll }
            : null
      }
    />
  );
}
