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
  /** The first click sorts from the lowest: little stock, few days left. */
  lowFirst?: boolean;
  /** What the column sorts by; `undefined` always ends up last. Without it the title does not sort. */
  sortBy?: (row: Row) => string | number | undefined;
  cell: (row: Row) => ReactNode;
  className?: string;
}

export interface SortedHeader<Row> {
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
): { rows: Row[]; headers: SortedHeader<Row>[]; reset: () => void } {
  const definitions = useMemo(() => {
    const helper = createColumnHelper<typeof features, Row>();
    return helper.columns(
      columns.map(({ id, numeric = false, lowFirst = false, sortBy }) =>
        helper.accessor((row) => sortBy?.(row), {
          id,
          enableSorting: sortBy !== undefined,
          sortFn: numeric ? "basic" : "alphanumeric",
          sortDescFirst: numeric && !lowFirst,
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
    /** Back to the order the rows came in. */
    reset: () => table.resetSorting(),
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

/** Column title of a sorted table. Another order starts at the first page (`onSort`). */
export function SortHead<Row>({
  header: { column, sorted, toggle },
  onSort,
  className,
}: {
  header: SortedHeader<Row>;
  onSort?: () => void;
  className?: string;
}) {
  return (
    <TableHead
      aria-sort={toggle ? ariaSort(sorted) : undefined}
      className={cn(column.numeric && "text-right", column.className, className)}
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
  );
}

interface DataTableProps<Row> {
  label: string;
  headers: SortedHeader<Row>[];
  /** The rows of this page, already sorted. */
  rows: Row[];
  rowKey: (row: Row) => string;
  onSort?: () => void;
  /** Check boxes in front of the rows. Using one does not open its row. */
  choose?: { head: ReactNode; cell: (row: Row) => ReactNode };
  selectedKey: string | null;
  onSelect: (key: string) => void;
  /** The column with the button that opens the row; the first one if left out. */
  openColumn?: string;
  /** What that button says to the screen reader, when its text alone is not enough. */
  rowLabel?: (row: Row) => string;
  /** Rows that no longer take part, such as a closed account: grey. */
  quiet?: (row: Row) => boolean;
  className?: string;
}

/** Titles of a list the server keeps in order: they do not sort. */
export const plainHeaders = <Row,>(columns: DataColumn<Row>[]): SortedHeader<Row>[] =>
  columns.map((column) => ({ column, sorted: false, toggle: null }));

/** List from 768 px. A click anywhere on a row opens it; the button in one cell does the same for the keyboard. */
export function DataTable<Row>({
  label,
  headers,
  rows,
  rowKey,
  onSort,
  choose,
  selectedKey,
  onSelect,
  openColumn = headers[0]?.column.id,
  rowLabel,
  quiet,
  className,
}: DataTableProps<Row>) {
  return (
    <Table aria-label={label} className={className}>
      <TableHeader>
        <TableRow>
          {choose ? <TableHead className="w-10 align-middle">{choose.head}</TableHead> : null}
          {headers.map((header) => (
            <SortHead key={header.column.id} header={header} onSort={onSort} />
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => {
          const key = rowKey(row);
          const selected = key === selectedKey;
          const marked = selected && "border-transparent bg-bg-muted first:rounded-l-xl last:rounded-r-xl";
          return (
            <TableRow
              key={key}
              onClick={() => onSelect(key)}
              className={cn("cursor-pointer hover:bg-bg-readonly", quiet?.(row) && "text-text-secondary")}
            >
              {choose ? (
                <TableCell onClick={(event) => event.stopPropagation()} className={cn("w-10 py-1.5", marked)}>
                  {choose.cell(row)}
                </TableCell>
              ) : null}
              {headers.map(({ column }) => (
                <TableCell
                  key={column.id}
                  className={cn(
                    "py-1.5",
                    column.numeric && "text-right whitespace-nowrap tabular-nums",
                    column.className,
                    marked,
                  )}
                >
                  {column.id === openColumn ? (
                    <button
                      type="button"
                      aria-pressed={selected}
                      aria-label={rowLabel?.(row)}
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
