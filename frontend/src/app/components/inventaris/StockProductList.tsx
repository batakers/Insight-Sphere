"use client";

import { RevealRow } from "@/app/components/motion/Reveal";
import { Item } from "@/app/components/ui/item";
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
        <RevealRow key={row.id} className="last:[&>button]:border-b-0">
          <Item asChild className="flex-col items-stretch gap-1.5">
            <button
              type="button"
              onClick={() => onSelect(row.id)}
              aria-current={row.id === selectedId ? "true" : undefined}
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
          </Item>
        </RevealRow>
      ))}
    </ul>
  );
}
