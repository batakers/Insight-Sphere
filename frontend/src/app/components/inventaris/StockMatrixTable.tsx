"use client";

import { useMemo } from "react";
import { SortHead, type DataColumn, type SortedHeader } from "@/app/components/ui/data-table";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableRowHead } from "@/app/components/ui/table";
import { useTranslation } from "@/app/i18n";
import { Z } from "@/app/lib/elevation";
import { formatNumber } from "@/app/lib/format";
import { CELL_MARK, CELL_PILL, CELL_PILL_BASE, INVENTARIS } from "@/app/lib/inventaris-ui";
import { cellMark, formatRange, type CellState, type ProductRow } from "@/app/lib/inventaris-view";
import type { StockMatrixBranch } from "@/app/lib/inventory-client";
import { cn } from "@/app/lib/utils";

/** Product, one column per branch, and the total. The cells are drawn by the table itself. */
export function useStockColumns(branches: StockMatrixBranch[]): DataColumn<ProductRow>[] {
  const { t } = useTranslation();
  return useMemo(() => {
    const number = { numeric: true, lowFirst: true, cell: () => null, className: INVENTARIS.thNumber };
    return [
      { id: "product", title: t("inventaris.table.product"), sortBy: (row) => row.name, cell: () => null },
      ...branches.map((branch, index) => ({
        ...number,
        id: `branch-${branch.store_nbr}`,
        title: branch.name,
        sortBy: (row: ProductRow) => row.cells[index]?.current ?? undefined,
      })),
      { ...number, id: "total", title: t("inventaris.table.total"), sortBy: (row) => row.total ?? undefined },
    ];
  }, [branches, t]);
}

interface StockMatrixTableProps {
  headers: SortedHeader<ProductRow>[];
  rows: ProductRow[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onSort: () => void;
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
export function StockMatrixTable({ headers, rows, selectedId, onSelect, onSort }: StockMatrixTableProps) {
  const { t } = useTranslation();
  const [product, ...numbers] = headers;
  // With one branch its column is the total already, and an empty column at the end takes the room that is left.
  const showTotal = numbers.length > 2;
  const shown = showTotal ? numbers : numbers.slice(0, -1);

  return (
    <Table tall aria-label={t("inventaris.table.label")}>
      <TableHeader>
        <TableRow>
          <SortHead header={product} onSort={onSort} className={cn(INVENTARIS.thProduct, INVENTARIS.sticky, Z.raised)} />
          {shown.map((header) => (
            <SortHead key={header.column.id} header={header} onSort={onSort} />
          ))}
          {showTotal ? null : <TableHead aria-hidden="true" />}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => {
          const selected = row.id === selectedId;
          return (
            <TableRow
              key={row.id}
              onClick={() => onSelect(row.id)}
              className={cn("group", INVENTARIS.row, selected && INVENTARIS.rowSelected)}
            >
              <TableRowHead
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
              </TableRowHead>
              {row.cells.map((cell) => (
                <TableCell key={cell.storeNbr} className={INVENTARIS.td}>
                  <CellPill state={cell.state} value={cell.current} selected={selected} />
                </TableCell>
              ))}
              {showTotal ? (
                <TableCell className={cn(INVENTARIS.td, "font-medium")}>
                  {row.total == null ? "—" : formatNumber(row.total)}
                </TableCell>
              ) : null}
              {showTotal ? null : <TableCell aria-hidden="true" />}
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
