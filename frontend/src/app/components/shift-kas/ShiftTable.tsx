"use client";

import { Badge } from "@/app/components/ui/badge";
import { DataTable, type DataColumn, type SortedHeader } from "@/app/components/ui/data-table";
import { useTranslation } from "@/app/i18n";
import { formatRupiah } from "@/app/lib/format";
import { SHIFT_KAS } from "@/app/lib/shift-kas-ui";
import { hasDifference, openDifference, type ShiftRow } from "@/app/lib/shift-kas-view";
import { cn } from "@/app/lib/utils";
import { beforeLabels, branchLabel, cashierLabel, shiftTimes, statusLabel } from "./shift-text";

export interface ShiftRowsProps {
  rows: ShiftRow[];
  /** The WIB day on screen: times of another day say their date. */
  day: string;
  selectedId: string | null;
  onSelect: (id: string) => void;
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
 * Dihitung, Selisih, Status. Only admin and owner see the expected amount of an
 * open shift; the server hides it from a cashier who still has to count.
 *
 * `compact`: the detail panel is open beside the table, so the branch moves
 * under the cashier and Status (which the panel shows) goes.
 */
export function useShiftColumns(day: string, compact: boolean): DataColumn<ShiftRow>[] {
  const { t, lang } = useTranslation();
  const branch = (row: ShiftRow) => branchLabel(t, { storeNbr: row.storeNbr, name: row.branch });
  return [
    { id: "branch", title: t("shiftkas.table.branch"), sortBy: branch, cell: branch, hidden: compact },
    {
      id: "cashier",
      title: t("shiftkas.table.cashier"),
      sortBy: (row) => cashierLabel(t, row),
      cell: (row) => (
        <>
          <span aria-hidden="true" className={SHIFT_KAS.avatar}>
            {row.initial}
          </span>
          <span className="min-w-0">
            <span className={cn(SHIFT_KAS.name, row.cashier == null && SHIFT_KAS.muted)}>{cashierLabel(t, row)}</span>
            {compact ? <span className={SHIFT_KAS.timeDay}>{branch(row)}</span> : null}
          </span>
        </>
      ),
    },
    {
      id: "time",
      title: t("shiftkas.table.time"),
      sortBy: (row) => `${row.startDay} ${String(row.startMinutes).padStart(4, "0")}`,
      className: SHIFT_KAS.time,
      cell: (row) => {
        const { time, dayNote } = shiftTimes(t, lang, row, day);
        return (
          <>
            {time}
            {dayNote ? <span className={SHIFT_KAS.timeDay}>{dayNote}</span> : null}
          </>
        );
      },
    },
    {
      id: "expected",
      title: t("shiftkas.table.expected"),
      numeric: true,
      sortBy: (row) => row.expected ?? undefined,
      cell: (row) => <Money amount={row.expected} />,
    },
    {
      id: "counted",
      title: t("shiftkas.table.counted"),
      numeric: true,
      sortBy: (row) => row.counted ?? undefined,
      cell: (row) => <Money amount={row.counted} />,
    },
    {
      id: "difference",
      title: t("shiftkas.table.difference"),
      numeric: true,
      // The largest difference first, short or over.
      sortBy: (row) => (row.difference == null ? undefined : Math.abs(openDifference(row))),
      cell: (row) =>
        row.difference != null && hasDifference(row) ? (
          <span className="inline-flex flex-col items-end gap-1">
            {row.difference !== 0 ? (
              <Badge variant="danger" className="font-normal">
                {formatRupiah(row.difference, { signed: row.difference > 0 })}
              </Badge>
            ) : null}
            {beforeLabels(t, row).map((label) => (
              <Badge key={label} variant="danger" className="font-normal">
                {label}
              </Badge>
            ))}
          </span>
        ) : (
          <Money amount={row.difference} />
        ),
    },
    {
      id: "status",
      hidden: compact,
      title: t("shiftkas.table.status"),
      sortBy: (row) => statusLabel(t, row),
      className: "pl-5 whitespace-nowrap",
      cell: (row) => statusLabel(t, row),
    },
  ];
}

interface ShiftTableProps extends ShiftRowsProps {
  headers: SortedHeader<ShiftRow>[];
  compact: boolean;
}

export function ShiftTable({ headers, rows, day, selectedId, onSelect, compact }: ShiftTableProps) {
  const { t, lang } = useTranslation();
  return (
    <DataTable
      tall={compact}
      label={t("shiftkas.table.label")}
      headers={headers}
      rows={rows}
      rowKey={(row) => row.id}
      openColumn="cashier"
      rowLabel={(row) =>
        t("shiftkas.row.open", {
          name: cashierLabel(t, row),
          branch: branchLabel(t, { storeNbr: row.storeNbr, name: row.branch }),
          time: shiftTimes(t, lang, row, day).time,
        })
      }
      selectedKey={selectedId}
      onSelect={onSelect}
      className={cn(!compact && SHIFT_KAS.tableFull)}
    />
  );
}
