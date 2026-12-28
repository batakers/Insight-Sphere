"use client";

import { RevealRow } from "@/app/components/motion/Reveal";
import { Badge } from "@/app/components/ui/badge";
import { Item, ItemActions, ItemContent, ItemDescription, ItemTitle } from "@/app/components/ui/item";
import { useTranslation } from "@/app/i18n";
import { formatRupiah } from "@/app/lib/format";
import { SHIFT_KAS } from "@/app/lib/shift-kas-ui";
import { cn } from "@/app/lib/utils";
import { beforeLabels, branchLabel, cashierLabel, countLabel, shiftTimes, statusLabel } from "./shift-text";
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
        const differences = [...(row.difference ? [countLabel(t, row.difference)] : []), ...beforeLabels(t, row)];
        return (
          <RevealRow key={row.id} className="last:[&>button]:border-b-0">
            <Item asChild>
              <button type="button" onClick={() => onSelect(row.id)} aria-current={selected ? "true" : undefined}>
                <span aria-hidden="true" className={SHIFT_KAS.avatar}>
                  {row.initial}
                </span>
                <ItemContent>
                  <ItemTitle className={cn("leading-tight", row.cashier == null && SHIFT_KAS.muted)}>
                    {cashierLabel(t, row)}
                  </ItemTitle>
                  <ItemDescription className="truncate">
                    {branchLabel(t, { storeNbr: row.storeNbr, name: row.branch })}
                  </ItemDescription>
                  <ItemDescription className="truncate">{dayNote ? `${time} · ${dayNote}` : time}</ItemDescription>
                </ItemContent>
                <ItemActions className="gap-1">
                  {row.counted != null ? <span className="whitespace-nowrap">{formatRupiah(row.counted)}</span> : null}
                  {differences.length > 0 ? (
                    differences.map((label) => (
                      <Badge key={label} variant="danger" className="font-normal">
                        {label}
                      </Badge>
                    ))
                  ) : (
                    <Badge variant={row.open ? "muted" : "outline"}>{statusLabel(t, row)}</Badge>
                  )}
                </ItemActions>
              </button>
            </Item>
          </RevealRow>
        );
      })}
    </ul>
  );
}
