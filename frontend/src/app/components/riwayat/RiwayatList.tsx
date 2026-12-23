"use client";

import { useTranslation } from "@/app/i18n";
import { formatClock } from "@/app/lib/beranda-view";
import { formatRupiah } from "@/app/lib/format";
import { RIWAYAT } from "@/app/lib/riwayat-ui";
import { cn } from "@/app/lib/utils";
import { branchLabel, cashierLabel, shortDate } from "../shift-kas/shift-text";
import { discountLabel, methodLabel, refundLabel, rowLabel } from "./riwayat-text";
import type { RiwayatRowsProps } from "./RiwayatTable";

/** Phone layout (< 768 px, board "Transaksi HP"): time, number with branch, cashier, and method, then the total. */
export function RiwayatList({ rows, day, mine, selectedId, onSelect }: RiwayatRowsProps) {
  const { t, lang } = useTranslation();

  return (
    <ul aria-label={t("riwayat.table.label")} className={RIWAYAT.list}>
      {rows.map((row) => {
        const selected = row.id === selectedId;
        const discount = discountLabel(t, row);
        const refund = refundLabel(t, row);
        const meta = [
          ...(row.day !== day ? [shortDate(row.day, lang)] : []),
          ...(mine ? [] : [branchLabel(t, { storeNbr: row.storeNbr, name: row.branch }), cashierLabel(t, row)]),
          methodLabel(t, row),
        ];
        return (
          <li key={row.id} className="last:[&>button]:border-b-0">
            <button
              type="button"
              onClick={() => onSelect(row.id)}
              aria-current={selected ? "true" : undefined}
              aria-label={rowLabel(t, lang, row)}
              className={cn(RIWAYAT.listItem, selected && RIWAYAT.listItemSelected)}
            >
              <span className={RIWAYAT.listTime}>{formatClock(row.minutes, lang)}</span>
              <span className={RIWAYAT.listText}>
                <span className={cn(RIWAYAT.code, "block")}>{row.code}</span>
                <span className={RIWAYAT.listMeta}>{meta.join(" · ")}</span>
                {discount || refund || row.queue ? (
                  <span className={cn(RIWAYAT.tags, "mt-1.5")}>
                    {row.queue ? (
                      <span className={cn(RIWAYAT.tag, selected && RIWAYAT.tagSelected)}>
                        {t("riwayat.tag.queue", { code: row.queue })}
                      </span>
                    ) : null}
                    {discount ? <span className={cn(RIWAYAT.tag, selected && RIWAYAT.tagSelected)}>{discount}</span> : null}
                    {refund ? <span className={cn(RIWAYAT.tag, RIWAYAT.tagRefund)}>{refund}</span> : null}
                  </span>
                ) : null}
              </span>
              <span className={RIWAYAT.listTotal}>{formatRupiah(row.total)}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
