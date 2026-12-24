"use client";

import { useMemo, type ReactNode } from "react";
import {
  createColumnHelper,
  createSortedRowModel,
  rowSortingFeature,
  sortFn_alphanumeric,
  sortFn_basic,
  tableFeatures,
  useTable,
  type RowData,
} from "@tanstack/react-table";
import { cn } from "@/app/lib/utils";
import { ariaSort, SortButton, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./table";

const features = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns: { alphanumeric: sortFn_alphanumeric, basic: sortFn_basic },
});

export interface DataColumn<Row> {
  id: string;
  title: string;
  /** Right-aligned; the first click sorts from the highest. */
  numeric?: boolean;
  /** What the column sorts by; `undefined` always ends up last. Without it the title does not sort. */
  sortBy?: (row: Row) => string | number | undefined;
  cell: (row: Row) => ReactNode;
  className?: string;
}

interface SortedHeader<Row> {
  column: DataColumn<Row>;
  sorted: "asc" | "desc" | false;
  toggle: (() => void) | null;
}

/**
 * Rows in the order the user clicked, before the page cuts them into pages.
 * The third click on a title goes back to the order of the server, unless the
 * page starts from `first`, a column that already shows that order.
 */
export function useSortedRows<Row extends RowData>(
  rows: Row[],
  columns: DataColumn<Row>[],
  first?: { id: string; desc: boolean },
): { rows: Row[]; headers: SortedHeader<Row>[] } {
  const definitions = useMemo(() => {
    const helper = createColumnHelper<typeof features, Row>();
    return helper.columns(
      columns.map(({ id, numeric = false, sortBy }) =>
        helper.accessor((row) => sortBy?.(row), {
          id,
          enableSorting: sortBy !== undefined,
          sortFn: numeric ? "basic" : "alphanumeric",
          sortDescFirst: numeric,
          sortUndefined: "last",
        }),
      ),
    );
  }, [columns]);
  const table = useTable({
    features,
    columns: definitions,
    data: rows,
    initialState: { sorting: first ? [first] : [] },
    enableSortingRemoval: !first,
  });
  return {
    rows: table.getRowModel().rows.map((row) => row.original),
    headers: columns.map((column) => {
      const state = table.getColumn(column.id);
      return {
        column,
        sorted: state?.getIsSorted() ?? false,
        toggle: state?.getCanSort() ? () => state.toggleSorting() : null,
      };
    }),
  };
}

interface DataTableProps<Row> {
  label: string;
  headers: SortedHeader<Row>[];
  /** The rows of this page, already sorted. */
  rows: Row[];
  rowKey: (row: Row) => string;
  /** Another order starts at the first page. */
  onSort?: () => void;
  selectedKey: string | null;
  onSelect: (key: string) => void;
  className?: string;
}

/** Sortable list from 768 px. A click anywhere on a row opens it; the button in the first cell does the same for the keyboard. */
export function DataTable<Row>({
  label,
  headers,
  rows,
  rowKey,
  onSort,
  selectedKey,
  onSelect,
  className,
}: DataTableProps<Row>) {
  return (
    <Table aria-label={label} className={className}>
      <TableHeader>
        <TableRow>
          {headers.map(({ column, sorted, toggle }) => (
            <TableHead
              key={column.id}
              aria-sort={toggle ? ariaSort(sorted) : undefined}
              className={cn(column.numeric && "text-right", column.className)}
            >
              {toggle ? (
                <SortButton
                  sorted={sorted}
                  onClick={() => {
                    toggle();
                    onSort?.();
                  }}
                  // The arrow goes in front, so the title lines up with the numbers under it.
                  className={cn(column.numeric && "flex-row-reverse")}
                >
                  {column.title}
                </SortButton>
              ) : (
                <span className={cn("flex min-h-11 items-center", column.numeric && "justify-end")}>{column.title}</span>
              )}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => {
          const key = rowKey(row);
          const selected = key === selectedKey;
          return (
            <TableRow key={key} onClick={() => onSelect(key)} className="cursor-pointer hover:bg-bg-readonly">
              {headers.map(({ column }, index) => (
                <TableCell
                  key={column.id}
                  className={cn(
                    "py-1.5",
                    column.numeric && "text-right whitespace-nowrap tabular-nums",
                    column.className,
                    selected && "border-transparent bg-bg-muted first:rounded-l-xl last:rounded-r-xl",
                  )}
                >
                  {index === 0 ? (
                    <button
                      type="button"
                      aria-pressed={selected}
                      className="pressable flex min-h-11 w-full items-center gap-2 rounded-xl px-0.5 text-left outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus-ring"
                    >
                      {column.cell(row)}
                    </button>
                  ) : (
                    column.cell(row)
                  )}
                </TableCell>
              ))}
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
