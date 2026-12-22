"use client";

import { useTranslation } from "@/app/i18n";
import { formatRupiah } from "@/app/lib/format";
import { SHIFT_KAS } from "@/app/lib/shift-kas-ui";
import { hasDifference, type ShiftRow } from "@/app/lib/shift-kas-view";
import { cn } from "@/app/lib/utils";
import { branchLabel, cashierLabel, shiftTimes } from "./shift-text";

export interface ShiftRowsProps {
  rows: ShiftRow[];
  /** The WIB day on screen: times of another day say their date. */
  day: string;
  selectedId: string | null;
  onSelect: (id: string) => void;
}

interface ShiftTableProps extends ShiftRowsProps {
  /**
   * The detail panel is open beside the table: the branch moves under the
   * cashier and Status (which the panel shows) goes, so nothing is cut off.
   */
  compact: boolean;
}

/** Amount, or a dash that screen readers hear as "not counted yet". */
function Money({ amount }: { amount: number | null }) {
  const { t } = useTranslation();
  if (amount != null) return formatRupiah(amount);
  return (
    <>
      <span aria-hidden="true" className={SHIFT_KAS.noValue}>
        —
      </span>
      <span className="sr-only">{t("shiftkas.not_counted")}</span>
    </>
  );
}

/**
 * Shifts of one day (tablet and desktop, board order): Cabang, Kasir, Jam, Seharusnya,
 * Dihitung, Selisih, Status. An open shift has no expected amount yet: the
 * server works it out when the shift is closed.
 */
export function ShiftTable({ rows, day, selectedId, onSelect, compact }: ShiftTableProps) {
  const { t, lang } = useTranslation();

  return (
    <div className={SHIFT_KAS.scroller}>
      <table className={cn(SHIFT_KAS.table, !compact && SHIFT_KAS.tableFull)} aria-label={t("shiftkas.table.label")}>
        <thead>
          <tr>
            {compact ? null : (
              <th scope="col" className={SHIFT_KAS.th}>
                {t("shiftkas.table.branch")}
              </th>
            )}
            <th scope="col" className={SHIFT_KAS.th}>
              {t("shiftkas.table.cashier")}
            </th>
            <th scope="col" className={SHIFT_KAS.th}>
              {t("shiftkas.table.time")}
            </th>
            <th scope="col" className={cn(SHIFT_KAS.th, SHIFT_KAS.thMoney)}>
              {t("shiftkas.table.expected")}
            </th>
            <th scope="col" className={cn(SHIFT_KAS.th, SHIFT_KAS.thMoney)}>
              {t("shiftkas.table.counted")}
            </th>
            <th scope="col" className={cn(SHIFT_KAS.th, SHIFT_KAS.thMoney)}>
              {t("shiftkas.table.difference")}
            </th>
            {compact ? null : (
              <th scope="col" className={cn(SHIFT_KAS.th, SHIFT_KAS.statusCell)}>
                {t("shiftkas.table.status")}
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => {
            const selected = row.id === selectedId;
            const cell = cn(SHIFT_KAS.td, selected && SHIFT_KAS.cellSelected);
            const cashier = cashierLabel(t, row);
            const branch = branchLabel(t, { storeNbr: row.storeNbr, name: row.branch });
            const { time, dayNote } = shiftTimes(t, lang, row, day);
            return (
              <tr
                key={row.id}
                onClick={() => onSelect(row.id)}
                className={cn(!selected && SHIFT_KAS.row, index === rows.length - 1 && SHIFT_KAS.lastRow)}
              >
                {compact ? null : <td className={cell}>{branch}</td>}
                <th scope="row" className={cn(cell, "font-normal")}>
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      onSelect(row.id);
                    }}
                    aria-current={selected ? "true" : undefined}
                    aria-label={t("shiftkas.row.open", { name: cashier, branch, time })}
                    className={SHIFT_KAS.rowButton}
                  >
                    <span aria-hidden="true" className={SHIFT_KAS.avatar}>
                      {row.initial}
                    </span>
                    <span className="min-w-0">
                      <span className={cn(SHIFT_KAS.name, row.cashier == null && SHIFT_KAS.muted)}>{cashier}</span>
                      {compact ? <span className={SHIFT_KAS.timeDay}>{branch}</span> : null}
                    </span>
                  </button>
                </th>
                <td className={cn(cell, SHIFT_KAS.time)}>
                  {time}
                  {dayNote ? <span className={SHIFT_KAS.timeDay}>{dayNote}</span> : null}
                </td>
                <td className={cn(cell, SHIFT_KAS.money)}>
                  <Money amount={row.expected} />
                </td>
                <td className={cn(cell, SHIFT_KAS.money)}>
                  <Money amount={row.counted} />
                </td>
                <td className={cn(cell, SHIFT_KAS.money)}>
                  {row.difference != null && hasDifference(row) ? (
                    <span className={SHIFT_KAS.differenceTag}>
                      {formatRupiah(row.difference, { signed: row.difference > 0 })}
                    </span>
                  ) : (
                    <Money amount={row.difference} />
                  )}
                </td>
                {compact ? null : (
                  <td className={cn(cell, SHIFT_KAS.statusCell, "text-text-strong")}>
                    {row.open ? t("shiftkas.status.open") : t("shiftkas.status.closed")}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
