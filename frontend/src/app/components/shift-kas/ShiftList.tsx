"use client";

import { RevealRow } from "@/app/components/motion/Reveal";
import { Badge } from "@/app/components/ui/badge";
import { useTranslation } from "@/app/i18n";
import { formatRupiah } from "@/app/lib/format";
import { SHIFT_KAS } from "@/app/lib/shift-kas-ui";
import { cn } from "@/app/lib/utils";
import { branchLabel, cashierLabel, differenceLabel, shiftTimes, statusLabel } from "./shift-text";
import type { ShiftRowsProps } from "./ShiftTable";

/**
 * Phone layout (< 768 px): one row per shift with the cashier, branch, and
 * hours on the left, and the counted money with its difference (or the status)
 * on the right. A row opens the bottom sheet.
 */
export function ShiftList({ rows, day, selectedId, onSelect }: ShiftRowsProps) {
  const { t, lang } = useTranslation();

  return (
    <ul aria-label={t("shiftkas.table.label")} className={SHIFT_KAS.list}>
      {rows.map((row) => {
        const selected = row.id === selectedId;
        const { time, dayNote } = shiftTimes(t, lang, row, day);
        const difference = differenceLabel(t, row.difference);
        return (
          <RevealRow key={row.id} className="last:[&>button]:border-b-0">
            <button
              type="button"
              onClick={() => onSelect(row.id)}
              aria-current={selected ? "true" : undefined}
              className={cn(SHIFT_KAS.listItem, selected && SHIFT_KAS.listItemSelected)}
            >
              <span aria-hidden="true" className={SHIFT_KAS.avatar}>
                {row.initial}
              </span>
              <span className={SHIFT_KAS.listText}>
                <span className={cn(SHIFT_KAS.name, row.cashier == null && SHIFT_KAS.muted)}>
                  {cashierLabel(t, row)}
                </span>
                <span className={SHIFT_KAS.listMeta}>
                  {branchLabel(t, { storeNbr: row.storeNbr, name: row.branch })}
                </span>
                <span className={SHIFT_KAS.listMeta}>{dayNote ? `${time} · ${dayNote}` : time}</span>
              </span>
              <span className={SHIFT_KAS.listEnd}>
                {row.counted != null ? <span className="whitespace-nowrap">{formatRupiah(row.counted)}</span> : null}
                {difference ? (
                  <Badge variant="danger" className="font-normal">
                    {difference}
                  </Badge>
                ) : (
                  <Badge variant={row.open ? "muted" : "outline"}>{statusLabel(t, row)}</Badge>
                )}
              </span>
            </button>
          </RevealRow>
        );
      })}
    </ul>
  );
}
