"use client";

import { useTranslation } from "@/app/i18n";
import { Z } from "@/app/lib/elevation";
import { formatNumber } from "@/app/lib/format";
import { CELL_MARK, CELL_PILL, CELL_PILL_BASE, INVENTARIS } from "@/app/lib/inventaris-ui";
import { cellMark, formatRange, type CellState, type ProductRow } from "@/app/lib/inventaris-view";
import type { StockMatrixBranch } from "@/app/lib/inventory-client";
import { cn } from "@/app/lib/utils";

interface StockMatrixTableProps {
  branches: StockMatrixBranch[];
  rows: ProductRow[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}

type Translate = ReturnType<typeof useTranslation>["t"];

/** "pcs · min 10" (or "min 5–10" when branches differ); without stock rows only the unit. */
export function rowSubLabel(row: ProductRow, t: Translate): string {
  const unit = row.unit ?? "";
  if (!row.minRange) return unit;
  const sub = t("inventaris.row.sub", { unit, min: formatRange(row.minRange) });
  return unit ? sub : sub.replace(/^ · /, "");
}

/**
 * Number pill for one cell. Problem states carry a screen-reader word, and
 * habis and kritis a visible ▾ as well, so the state never rests on colour.
 */
export function CellPill({ state, value, selected }: { state: CellState; value: number | null; selected?: boolean }) {
  const { t } = useTranslation();
  const word = state === "aman" ? null : t(`inventaris.state.${state}`);
  const mark = cellMark(state);
  return (
    <>
      <span
        className={cn(
          CELL_PILL_BASE,
          CELL_PILL[state],
          // A selected row is grey already: the grey reorder pill turns white.
          selected && state === "pesan_ulang" && "bg-bg-panel",
        )}
      >
        {mark ? (
          <span aria-hidden="true" className={CELL_MARK}>
            {mark}
          </span>
        ) : null}
        {value == null ? "—" : formatNumber(value)}
      </span>
      {word ? <span className="sr-only">, {word}</span> : null}
    </>
  );
}

/**
 * Products × branch columns with a Total column (tablet and desktop). The
 * product column stays while the branches scroll sideways inside the card.
 */
export function StockMatrixTable({ branches, rows, selectedId, onSelect }: StockMatrixTableProps) {
  const { t } = useTranslation();
  const showTotal = branches.length > 1;

  return (
    <div className={INVENTARIS.scroller}>
      <table className={INVENTARIS.table} aria-label={t("inventaris.table.label")}>
        <thead>
          <tr>
            <th scope="col" className={cn(INVENTARIS.th, INVENTARIS.thProduct, INVENTARIS.sticky, Z.raised)}>
              {t("inventaris.table.product")}
            </th>
            {branches.map((branch) => (
              <th key={branch.store_nbr} scope="col" className={cn(INVENTARIS.th, INVENTARIS.thNumber)}>
                {branch.name}
              </th>
            ))}
            {showTotal ? (
              <th scope="col" className={cn(INVENTARIS.th, INVENTARIS.thNumber, "pr-2")}>
                {t("inventaris.table.total")}
              </th>
            ) : null}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const selected = row.id === selectedId;
            return (
              <tr
                key={row.id}
                onClick={() => onSelect(row.id)}
                className={cn("group", INVENTARIS.row, selected && INVENTARIS.rowSelected)}
              >
                <th
                  scope="row"
                  className={cn(
                    INVENTARIS.tdProduct,
                    INVENTARIS.sticky,
                    Z.raised,
                    selected ? INVENTARIS.stickySelected : "group-hover:bg-bg-readonly",
                  )}
                >
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      onSelect(row.id);
                    }}
                    aria-current={selected ? "true" : undefined}
                    aria-label={t("inventaris.row.open", { name: row.name })}
                    className={INVENTARIS.rowButton}
                  >
                    {row.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element -- product photos are arbitrary external URLs
                      <img src={row.imageUrl} alt="" loading="lazy" className={INVENTARIS.thumb} />
                    ) : (
                      <span aria-hidden="true" className={cn(INVENTARIS.thumb, selected && "bg-bg-panel")} />
                    )}
                    <span className="min-w-0">
                      <span className={INVENTARIS.productName}>{row.name}</span>
                      <span className={INVENTARIS.productSub}>{rowSubLabel(row, t)}</span>
                    </span>
                  </button>
                </th>
                {row.cells.map((cell) => (
                  <td key={cell.storeNbr} className={INVENTARIS.td}>
                    <CellPill state={cell.state} value={cell.current} selected={selected} />
                  </td>
                ))}
                {showTotal ? (
                  <td className={cn(INVENTARIS.td, INVENTARIS.totalCell, "pr-2")}>
                    {row.total == null ? "—" : formatNumber(row.total)}
                  </td>
                ) : null}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
