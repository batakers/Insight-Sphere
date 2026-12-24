"use client";

import { RevealRow } from "@/app/components/motion/Reveal";
import { useTranslation } from "@/app/i18n";
import { formatClock } from "@/app/lib/beranda-view";
import { formatRupiah } from "@/app/lib/format";
import { RIWAYAT } from "@/app/lib/riwayat-ui";
import { cn } from "@/app/lib/utils";
import { branchLabel, cashierLabel, shortDate } from "../shift-kas/shift-text";
import { methodLabel, rowLabel } from "./riwayat-text";
import type { RiwayatRowsProps } from "./RiwayatTable";
import { RiwayatTags } from "./RiwayatTags";

/** Phone layout (< 768 px, board "Transaksi HP"): time, number with branch, cashier, and method, then the total. */
export function RiwayatList({ rows, day, mine, selectedId, onSelect }: RiwayatRowsProps) {
  const { t, lang } = useTranslation();

  return (
    <ul aria-label={t("riwayat.table.label")} className={RIWAYAT.list}>
      {rows.map((row) => {
        const selected = row.id === selectedId;
        const meta = [
          ...(row.day !== day ? [shortDate(row.day, lang)] : []),
          ...(mine ? [] : [branchLabel(t, { storeNbr: row.storeNbr, name: row.branch }), cashierLabel(t, row)]),
          methodLabel(t, row),
        ];
        return (
          <RevealRow key={row.id} className="last:[&>button]:border-b-0">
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
                <RiwayatTags row={row} selected={selected} className="mt-1.5" />
              </span>
              <span className={RIWAYAT.listTotal}>{formatRupiah(row.total)}</span>
            </button>
          </RevealRow>
        );
      })}
    </ul>
  );
}
