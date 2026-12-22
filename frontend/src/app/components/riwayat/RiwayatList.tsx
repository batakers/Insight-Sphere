"use client";

import { useTranslation } from "@/app/i18n";
import { formatClock } from "@/app/lib/beranda-view";
import { formatRupiah } from "@/app/lib/format";
import { RIWAYAT } from "@/app/lib/riwayat-ui";
import { cn } from "@/app/lib/utils";
import { branchLabel, cashierLabel } from "../shift-kas/shift-text";
import { discountLabel, methodLabel, rowLabel } from "./riwayat-text";
import type { RiwayatRowsProps } from "./RiwayatTable";

/** Phone layout (< 768 px, board "Transaksi HP"): time, number with branch, cashier, and method, then the total. */
export function RiwayatList({ rows, mine, selectedId, onSelect }: RiwayatRowsProps) {
  const { t, lang } = useTranslation();

  return (
    <ul aria-label={t("riwayat.table.label")} className={RIWAYAT.list}>
      {rows.map((row) => {
        const selected = row.id === selectedId;
        const discount = discountLabel(t, row);
        const meta = [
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
                {discount ? (
                  <span className="mt-1.5 block">
                    <span className={cn(RIWAYAT.tag, selected && RIWAYAT.tagSelected)}>{discount}</span>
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
