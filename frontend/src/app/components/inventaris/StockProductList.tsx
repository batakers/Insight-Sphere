"use client";

import { RevealRow } from "@/app/components/motion/Reveal";
import { useTranslation } from "@/app/i18n";
import { formatNumber } from "@/app/lib/format";
import { INVENTARIS } from "@/app/lib/inventaris-ui";
import { problemChips, type ProductRow } from "@/app/lib/inventaris-view";
import { ProblemChips } from "./ProblemChips";
import { rowSubLabel } from "./StockMatrixTable";

interface StockProductListProps {
  rows: ProductRow[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}

/**
 * Phone layout (< 768 px): the wide table becomes a list. Each row shows the
 * total and the problem branches as chips, and opens the detail sheet.
 */
export function StockProductList({ rows, selectedId, onSelect }: StockProductListProps) {
  const { t } = useTranslation();

  return (
    <ul aria-label={t("inventaris.list.label")} className={INVENTARIS.list}>
      {rows.map((row) => (
        <RevealRow key={row.id}>
          <button
            type="button"
            onClick={() => onSelect(row.id)}
            aria-current={row.id === selectedId ? "true" : undefined}
            className={INVENTARIS.listItem}
          >
            <span className={INVENTARIS.listHead}>
              <span className="min-w-0">
                <span className={INVENTARIS.productName}>{row.name}</span>
                <span className={INVENTARIS.productSub}>{rowSubLabel(row, t)}</span>
              </span>
              <span className={INVENTARIS.listTotal}>
                {row.total == null ? "—" : formatNumber(row.total)}
              </span>
            </span>
            <ProblemChips chips={problemChips(row)} variant="list" />
          </button>
        </RevealRow>
      ))}
    </ul>
  );
}
