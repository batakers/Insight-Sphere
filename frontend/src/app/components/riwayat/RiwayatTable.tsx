"use client";

import { useTranslation } from "@/app/i18n";
import { formatClock } from "@/app/lib/beranda-view";
import { formatRupiah } from "@/app/lib/format";
import { RIWAYAT } from "@/app/lib/riwayat-ui";
import type { RiwayatRow } from "@/app/lib/riwayat-view";
import { cn } from "@/app/lib/utils";
import { branchLabel, cashierLabel, shortDate } from "../shift-kas/shift-text";
import { discountLabel, methodLabel, refundLabel, rowLabel } from "./riwayat-text";

export interface RiwayatRowsProps {
  rows: RiwayatRow[];
  /** The day on screen: a sale from another day (tab Refund) also shows its date. */
  day: string;
  /** The signed-in cashier's own sales: no Cabang and Kasir columns. */
  mine: boolean;
  selectedId: string | null;
  onSelect: (id: string) => void;
}

interface RiwayatTableProps extends RiwayatRowsProps {
  /**
   * Little room (tablet, or the detail panel is open beside the table): the
   * branch moves under the cashier and the discount mark under the total.
   */
  compact: boolean;
}

/** Sales of one day (tablet and desktop, board order): Waktu, No., Cabang, Kasir, Metode, Total, Tanda. */
export function RiwayatTable({ rows, day, mine, selectedId, onSelect, compact }: RiwayatTableProps) {
  const { t, lang } = useTranslation();
  const th = (label: string, className?: string) => (
    <th scope="col" className={cn(RIWAYAT.th, className)}>
      {label}
    </th>
  );

  return (
    <div className={RIWAYAT.scroller}>
      <table
        className={cn(RIWAYAT.table, !compact && !mine && RIWAYAT.tableFull)}
        aria-label={t("riwayat.table.label")}
      >
        <thead>
          <tr>
            {th(t("riwayat.table.time"))}
            {th(t("riwayat.table.number"))}
            {mine || compact ? null : th(t("riwayat.table.branch"))}
            {mine ? null : th(t("riwayat.table.cashier"))}
            {th(t("riwayat.table.method"))}
            {th(t("riwayat.table.total"), RIWAYAT.thMoney)}
            {compact ? null : th(t("riwayat.table.tag"), RIWAYAT.statusCell)}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => {
            const selected = row.id === selectedId;
            const cell = cn(RIWAYAT.td, selected && RIWAYAT.cellSelected);
            const branch = branchLabel(t, { storeNbr: row.storeNbr, name: row.branch });
            const discount = discountLabel(t, row, !compact);
            const refund = refundLabel(t, row);
            const tag =
              discount || refund || row.queue ? (
                <span className={RIWAYAT.tags}>
                  {row.queue ? (
                    <span className={cn(RIWAYAT.tag, selected && RIWAYAT.tagSelected)}>
                      {t("riwayat.tag.queue", { code: row.queue })}
                    </span>
                  ) : null}
                  {discount ? <span className={cn(RIWAYAT.tag, selected && RIWAYAT.tagSelected)}>{discount}</span> : null}
                  {refund ? <span className={cn(RIWAYAT.tag, RIWAYAT.tagRefund)}>{refund}</span> : null}
                </span>
              ) : null;
            return (
              <tr
                key={row.id}
                onClick={() => onSelect(row.id)}
                className={cn(!selected && RIWAYAT.row, index === rows.length - 1 && RIWAYAT.lastRow)}
              >
                <td className={cn(cell, RIWAYAT.time)}>
                  {formatClock(row.minutes, lang)}
                  {row.day !== day ? <span className={RIWAYAT.timeDay}>{shortDate(row.day, lang)}</span> : null}
                </td>
                <th scope="row" className={cn(cell, "font-normal")}>
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      onSelect(row.id);
                    }}
                    aria-current={selected ? "true" : undefined}
                    aria-label={rowLabel(t, lang, row)}
                    className={cn(RIWAYAT.rowButton, RIWAYAT.code)}
                  >
                    {row.code}
                  </button>
                </th>
                {mine || compact ? null : <td className={cell}>{branch}</td>}
                {mine ? null : (
                  <td className={cell}>
                    <span className="flex items-center gap-2">
                      <span aria-hidden="true" className={RIWAYAT.avatar}>
                        {row.initial}
                      </span>
                      <span className="min-w-0">
                        <span className={cn(RIWAYAT.name, row.cashier == null && RIWAYAT.muted)}>
                          {cashierLabel(t, row)}
                        </span>
                        {compact ? <span className={RIWAYAT.timeDay}>{branch}</span> : null}
                      </span>
                    </span>
                  </td>
                )}
                <td className={cell}>{methodLabel(t, row)}</td>
                <td className={cn(cell, RIWAYAT.money)}>
                  {formatRupiah(row.total)}
                  {compact && tag ? <span className="mt-0.5 flex justify-end">{tag}</span> : null}
                </td>
                {compact ? null : <td className={cn(cell, RIWAYAT.statusCell)}>{tag}</td>}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
