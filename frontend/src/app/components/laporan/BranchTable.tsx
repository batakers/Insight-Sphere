"use client";

import type { ReactNode } from "react";
import {
  createColumnHelper,
  createSortedRowModel,
  rowSortingFeature,
  sortFn_alphanumeric,
  sortFn_basic,
  tableFeatures,
  useTable,
} from "@tanstack/react-table";
import { RevealBar } from "@/app/components/motion/Reveal";
import { Badge } from "@/app/components/ui/badge";
import { Card, CardContent, CardTitle } from "@/app/components/ui/card";
import {
  ariaSort,
  SortButton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/app/components/ui/table";
import { cn } from "@/app/lib/utils";
import { T } from "@/app/lib/typography";
import type { BranchRowView, Lang } from "@/app/lib/laporan-view";
import { DeltaChip } from "./DeltaChip";

type ColumnId = "branch" | "revenue" | "versus" | "transactions" | "average";

export interface BranchTableProps {
  rows: BranchRowView[];
  lang: Lang;
  title: string;
  /** The fixed order of the phone list ("urut omzet"). */
  sortedLabel: string;
  columns: Record<ColumnId, string>;
  inactiveLabel: string;
  /** "Nov": prefix of the grey base under the tiny rule. */
  compareLabel: string;
  formatMoney: (value: number) => string;
  formatCount: (value: number) => string;
  /** "60 transaksi" for the phone rows. */
  transactionsText: (count: number) => string;
  /** "rata-rata Rp 15.000" for the phone rows. */
  averageText: (value: string) => string;
  srUp: string;
  srDown: string;
}

const features = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns: { alphanumeric: sortFn_alphanumeric, basic: sortFn_basic },
});
const column = createColumnHelper<typeof features, BranchRowView>();
/** Numbers start with the highest; a branch without a value always ends up last. */
const HIGHEST_FIRST = { sortFn: "basic", sortDescFirst: true, sortUndefined: "last" } as const;
const COLUMNS = column.columns([
  column.accessor("name", { id: "branch", sortFn: "alphanumeric", sortDescFirst: false }),
  column.accessor("revenue", { id: "revenue", ...HIGHEST_FIRST }),
  column.accessor((row) => (row.delta.kind === "pct" ? row.delta.change : undefined), { id: "versus", ...HIGHEST_FIRST }),
  column.accessor("transactions", { id: "transactions", ...HIGHEST_FIRST }),
  column.accessor((row) => row.averageTicket ?? undefined, { id: "average", ...HIGHEST_FIRST }),
]);
const BY_REVENUE = { sorting: [{ id: "revenue", desc: true }] };

const WIDTHS: Record<ColumnId, string> = {
  branch: "w-[26%]",
  revenue: "w-[22%]",
  versus: "w-[18%]",
  transactions: "w-[16%]",
  average: "w-[18%]",
};
const NUMBER_COLUMNS = ["revenue", "versus", "transactions", "average"] as const;

function ShareBar({ share }: { share: number }) {
  return (
    <span aria-hidden="true" className="mt-1.5 block h-[3px] rounded-full bg-chart-track">
      <RevealBar className="h-[3px] rounded-full bg-chart-series" style={{ width: `${share * 100}%` }} />
    </span>
  );
}

/**
 * Per cabang: omzet with a 3 px share bar, change vs the comparison window,
 * transactions, and average per transaction. Laba kotor is not shown (no cost
 * at sale time). From 768 px a table that sorts by any column, omzet first; on
 * phones each branch folds into two lines so names and numbers stay whole.
 */
export function BranchTable({
  rows,
  lang,
  title,
  sortedLabel,
  columns,
  inactiveLabel,
  compareLabel,
  formatMoney,
  formatCount,
  transactionsText,
  averageText,
  srUp,
  srDown,
}: BranchTableProps) {
  const table = useTable({
    features,
    columns: COLUMNS,
    data: rows,
    initialState: BY_REVENUE,
    enableSortingRemoval: false,
    getRowId: (row) => String(row.storeNbr),
  });

  const delta = (row: BranchRowView) => (
    <DeltaChip
      delta={row.delta}
      lang={lang}
      compareLabel={compareLabel}
      formatBase={formatMoney}
      srUp={srUp}
      srDown={srDown}
      variant="inline"
    />
  );
  const name = (row: BranchRowView) => (
    <>
      {row.name}
      {!row.isActive && <Badge className="ml-2">{inactiveLabel}</Badge>}
    </>
  );
  const cells: Record<(typeof NUMBER_COLUMNS)[number], (row: BranchRowView) => ReactNode> = {
    revenue: (row) => (
      <>
        <span className="block">{formatMoney(row.revenue)}</span>
        <ShareBar share={row.shareOfTop} />
      </>
    ),
    versus: delta,
    transactions: (row) => formatCount(row.transactions),
    average: (row) => (row.averageTicket === null ? "—" : formatMoney(row.averageTicket)),
  };

  return (
    <Card aria-labelledby="lap-branch-title" className="px-3 pb-2 sm:px-4">
      <CardContent className="flex items-center justify-between gap-2.5 px-1 pb-1 sm:px-2">
        <CardTitle id="lap-branch-title">{title}</CardTitle>
        <span className={cn(T.small, "text-text-secondary md:hidden")}>{sortedLabel}</span>
      </CardContent>

      {/* Phones: two lines per branch. */}
      <CardContent className="md:hidden">
        <ul className="m-0 list-none p-0">
          {rows.map((row) => (
            <li key={row.storeNbr} className="border-b border-border-divider px-1 py-3 last:border-b-0">
              <div className={cn(T.body, "flex items-baseline justify-between gap-3")}>
                <span className="min-w-0 text-text-primary">{name(row)}</span>
                <span className="shrink-0 tabular-nums text-text-primary">{formatMoney(row.revenue)}</span>
              </div>
              <ShareBar share={row.shareOfTop} />
              <p className={cn(T.caption, "m-0 mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-text-secondary")}>
                {delta(row)}
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{transactionsText(row.transactions)}</span>
                {row.averageTicket !== null && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{averageText(formatMoney(row.averageTicket))}</span>
                  </>
                )}
              </p>
            </li>
          ))}
        </ul>
      </CardContent>

      {/* Tablet and up: the table. */}
      <CardContent className="hidden md:block">
        <Table aria-labelledby="lap-branch-title">
          <TableHeader>
            {table.getHeaderGroups().map((group) => (
              <TableRow key={group.id}>
                {group.headers.map((header) => {
                  const id = header.id as ColumnId;
                  const sorted = header.column.getIsSorted();
                  return (
                    <TableHead key={id} aria-sort={ariaSort(sorted)} className={cn(WIDTHS[id], id !== "branch" && "text-right")}>
                      <SortButton
                        sorted={sorted}
                        onClick={header.column.getToggleSortingHandler()}
                        // The arrow goes in front, so the title lines up with the numbers under it.
                        className={cn(id !== "branch" && "flex-row-reverse")}
                      >
                        {columns[id]}
                      </SortButton>
                    </TableHead>
                  );
                })}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows.map((row) => (
              <TableRow key={row.id}>
                <th scope="row" className="border-b border-border-divider px-2 py-2.5 text-left font-normal">
                  {name(row.original)}
                </th>
                {NUMBER_COLUMNS.map((id) => (
                  <TableCell key={id} className="text-right tabular-nums">
                    {cells[id](row.original)}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
