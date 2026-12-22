"use client";

import { useTranslation } from "@/app/i18n";
import { formatClock } from "@/app/lib/beranda-view";
import { GERAK, GERAK_TAG } from "@/app/lib/pergerakan-ui";
import type { GerakRow } from "@/app/lib/pergerakan-view";
import { cn } from "@/app/lib/utils";
import { noteLabel, personLabel, quantityLabel, stockLabel } from "./gerak-text";

interface GerakTableProps {
  rows: GerakRow[];
  /** Little room (tablet, or the form is open beside the table): the branch moves under the product. */
  compact: boolean;
}

/** Movements of one day (tablet and desktop, board order): Jam, Jenis, Barang, Cabang, Jumlah, Sisa, Oleh. */
export function GerakTable({ rows, compact }: GerakTableProps) {
  const { t, lang } = useTranslation();
  const th = (label: string, className?: string) => (
    <th scope="col" className={cn(GERAK.th, className)}>
      {label}
    </th>
  );

  return (
    <div className={GERAK.scroller}>
      <table className={cn(GERAK.table, !compact && GERAK.tableFull)} aria-label={t("gerak.table.label")}>
        <thead>
          <tr>
            {th(t("gerak.table.time"))}
            {th(t("gerak.table.kind"))}
            {th(t("gerak.table.product"))}
            {compact ? null : th(t("gerak.table.branch"))}
            {th(t("gerak.table.quantity"), GERAK.thMoney)}
            {th(t("gerak.table.stock"), GERAK.thMoney)}
            {th(t("gerak.table.person"), GERAK.statusCell)}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={row.id} className={cn(index === rows.length - 1 && GERAK.lastRow)}>
              <td className={cn(GERAK.td, GERAK.time)}>{formatClock(row.minutes, lang)}</td>
              <td className={GERAK.td}>
                <span className={GERAK_TAG[row.kind]}>{t(`gerak.kind.${row.kind}`)}</span>
              </td>
              <th scope="row" className={cn(GERAK.td, "py-2.5 text-left font-normal")}>
                <span className={GERAK.product}>{row.product}</span>
                <span className={GERAK.note}>{noteLabel(t, row)}</span>
                {compact ? <span className={GERAK.note}>{row.branch}</span> : null}
              </th>
              {compact ? null : <td className={GERAK.td}>{row.branch}</td>}
              <td className={cn(GERAK.td, GERAK.quantity)}>{quantityLabel(row)}</td>
              <td className={cn(GERAK.td, GERAK.money)}>{stockLabel(row)}</td>
              <td className={cn(GERAK.td, "pl-5")}>
                <span className={GERAK.person}>
                  <span aria-hidden="true" className={GERAK.avatar}>
                    {row.initial}
                  </span>
                  <span className={cn("min-w-0", row.person == null && GERAK.muted)}>{personLabel(t, row)}</span>
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
