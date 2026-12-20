"use client";

import { cn } from "@/app/lib/utils";
import { T } from "@/app/lib/typography";
import type { BranchRowView, Lang } from "@/app/lib/laporan-view";
import { DeltaChip } from "./DeltaChip";
import { CardTitle, ReportCard } from "./ReportCard";

export interface BranchTableProps {
  rows: BranchRowView[];
  lang: Lang;
  title: string;
  sortedLabel: string;
  columns: { branch: string; revenue: string; versus: string; transactions: string; average: string };
  inactiveLabel: string;
  /** "Nov": prefix of the grey base under the tiny rule. */
  compareLabel: string;
  formatMoney: (value: number) => string;
  formatMoneyCompact: (value: number) => string;
  formatCount: (value: number) => string;
  /** "60 transaksi" for the phone rows. */
  transactionsText: (count: number) => string;
  /** "rata-rata Rp 15.000" for the phone rows. */
  averageText: (value: string) => string;
  srUp: string;
  srDown: string;
}

function ShareBar({ share }: { share: number }) {
  return (
    <span aria-hidden="true" className="mt-1.5 block h-[3px] rounded-full bg-chart-track">
      <span className="ml-auto block h-[3px] rounded-full bg-chart-series" style={{ width: `${share * 100}%` }} />
    </span>
  );
}

/**
 * Per cabang, sorted by omzet: omzet with a 3 px share bar, change vs the
 * comparison window, transactions, and average per transaction. Laba kotor is
 * not shown (no cost at sale time). From 768 px a table; on phones each branch
 * folds into two lines so names and numbers stay whole.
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
  formatMoneyCompact,
  formatCount,
  transactionsText,
  averageText,
  srUp,
  srDown,
}: BranchTableProps) {
  const delta = (row: BranchRowView) => (
    <DeltaChip
      delta={row.delta}
      lang={lang}
      compareLabel={compareLabel}
      formatBase={formatMoneyCompact}
      srUp={srUp}
      srDown={srDown}
      variant="inline"
    />
  );
  const name = (row: BranchRowView) => (
    <>
      {row.name}
      {!row.isActive && (
        <span className={cn(T.micro, "ml-2 rounded-full bg-bg-muted px-2 py-0.5 font-normal text-text-strong")}>
          {inactiveLabel}
        </span>
      )}
    </>
  );

  return (
    <ReportCard labelledBy="lap-branch-title" className="px-3 pb-2 sm:px-4">
      <div className="flex items-center justify-between gap-2.5 px-1 pb-1 sm:px-2">
        <CardTitle id="lap-branch-title">{title}</CardTitle>
        <span className={cn(T.small, "text-text-secondary")}>{sortedLabel}</span>
      </div>

      {/* Phones: two lines per branch. */}
      <ul className="m-0 list-none p-0 md:hidden">
        {rows.map((row) => (
          <li key={row.storeNbr} className="border-b border-border-divider px-1 py-3 last:border-b-0">
            <div className={cn(T.body, "flex items-baseline justify-between gap-3")}>
              <span className="min-w-0 text-text-primary">{name(row)}</span>
              <span className="shrink-0 tabular-nums text-text-primary">{formatMoneyCompact(row.revenue)}</span>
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

      {/* Tablet and up: the table. */}
      <div className="hidden overflow-x-auto md:block">
        <table className={cn(T.body, "w-full border-separate border-spacing-0 text-text-primary")} aria-labelledby="lap-branch-title">
          <thead>
            <tr className={cn(T.caption, "text-text-secondary")}>
              <th scope="col" className="w-[26%] border-b border-border-divider px-2 py-2.5 text-left align-bottom font-normal">{columns.branch}</th>
              <th scope="col" className="w-[22%] border-b border-border-divider px-2 py-2.5 text-right align-bottom font-normal">{columns.revenue}</th>
              <th scope="col" className="w-[18%] border-b border-border-divider px-2 py-2.5 text-right align-bottom font-normal">{columns.versus}</th>
              <th scope="col" className="w-[16%] border-b border-border-divider px-2 py-2.5 text-right align-bottom font-normal">{columns.transactions}</th>
              <th scope="col" className="w-[18%] border-b border-border-divider px-2 py-2.5 text-right align-bottom font-normal">{columns.average}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.storeNbr} className="[&:last-child>*]:border-b-0">
                <th scope="row" className="border-b border-border-divider px-2 py-2.5 text-left font-normal text-text-primary">
                  {name(row)}
                </th>
                <td className="border-b border-border-divider px-2 py-2.5 text-right">
                  <span className="block tabular-nums" title={formatMoney(row.revenue)}>{formatMoneyCompact(row.revenue)}</span>
                  <ShareBar share={row.shareOfTop} />
                </td>
                <td className="border-b border-border-divider px-2 py-2.5 text-right">{delta(row)}</td>
                <td className="border-b border-border-divider px-2 py-2.5 text-right tabular-nums">{formatCount(row.transactions)}</td>
                <td className="border-b border-border-divider px-2 py-2.5 text-right tabular-nums">
                  {row.averageTicket === null ? "—" : formatMoney(row.averageTicket)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </ReportCard>
  );
}
