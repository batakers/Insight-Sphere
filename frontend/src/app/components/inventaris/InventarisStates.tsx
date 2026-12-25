"use client";

import { Card } from "@/app/components/ui/card";
import { Skeleton } from "@/app/components/ui/skeleton";
import { useTranslation } from "@/app/i18n";
import type { InventarisEmptyKind } from "@/app/lib/inventaris-view";
import { LIST_CARD, ListSkeleton } from "../ListCard";
import { EmptyNote } from "../Notes";

/** Grey blocks the size of the final content: no zeros, no big spinner (state 1). */
export function InventarisSkeleton() {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-3 md:gap-3.5">
      <div aria-hidden="true" className="appear-late flex flex-wrap gap-2 pt-11">
        <Skeleton className="h-11 w-56 rounded-full" />
        <Skeleton className="h-11 w-36 rounded-full" />
        <Skeleton className="h-11 w-40 rounded-full" />
      </div>
      <Card className={LIST_CARD}>
        <ListSkeleton label={t("inventaris.loading")} />
      </Card>
    </div>
  );
}

interface InventarisEmptyProps {
  kind: InventarisEmptyKind;
  /** Short summary of the active filters, e.g. "“hvs” · Kertas". */
  filterSummary: string | null;
  onClearFilters: () => void;
  onShowAll: () => void;
  /** Absent for someone who may not add products. */
  onAdd?: () => void;
}

/** One short sentence and at most one real button (state 6). */
export function InventarisEmpty({ kind, filterSummary, onClearFilters, onShowAll, onAdd }: InventarisEmptyProps) {
  const { t } = useTranslation();
  const title =
    kind === "store"
      ? t("inventaris.empty.store")
      : kind === "no_branches"
        ? t("inventaris.empty.no_branches")
        : kind === "filter"
          ? t("inventaris.empty.filter")
          : t("inventaris.empty.restock");

  return (
    <EmptyNote
      title={title}
      detail={kind === "filter" ? filterSummary : null}
      action={
        kind === "filter"
          ? { label: t("inventaris.empty.clear"), onClick: onClearFilters }
          : kind === "restock_none"
            ? { label: t("inventaris.empty.show_all"), onClick: onShowAll }
            : kind === "store" && onAdd
              ? { label: t("inventaris.new"), onClick: onAdd }
              : null
      }
    />
  );
}
