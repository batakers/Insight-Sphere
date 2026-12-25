"use client";

import { DataTable, plainHeaders, type DataColumn } from "@/app/components/ui/data-table";
import { useTranslation } from "@/app/i18n";
import { formatClock } from "@/app/lib/beranda-view";
import { formatRupiah } from "@/app/lib/format";
import { RIWAYAT } from "@/app/lib/riwayat-ui";
import type { RiwayatRow } from "@/app/lib/riwayat-view";
import { cn } from "@/app/lib/utils";
import { branchLabel, cashierLabel, shortDate } from "../shift-kas/shift-text";
import { methodLabel, rowLabel } from "./riwayat-text";
import { RiwayatTags } from "./RiwayatTags";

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

/** Sales of one day, newest first in the order of the server (board): Waktu, No., Cabang, Kasir, Metode, Total, Tanda. */
export function RiwayatTable({ rows, day, mine, selectedId, onSelect, compact }: RiwayatTableProps) {
  const { t, lang } = useTranslation();
  const branch = (row: RiwayatRow) => branchLabel(t, { storeNbr: row.storeNbr, name: row.branch });
  const tags = (row: RiwayatRow, className?: string) => (
    <RiwayatTags row={row} selected={row.id === selectedId} withApprover={!compact} className={className} />
  );

  const columns: (DataColumn<RiwayatRow> | false)[] = [
    {
      id: "time",
      title: t("riwayat.table.time"),
      className: RIWAYAT.time,
      cell: (row) => (
        <>
          {formatClock(row.minutes, lang)}
          {row.day !== day ? <span className={RIWAYAT.timeDay}>{shortDate(row.day, lang)}</span> : null}
        </>
      ),
    },
    { id: "number", title: t("riwayat.table.number"), cell: (row) => <span className={RIWAYAT.code}>{row.code}</span> },
    !mine && !compact && { id: "branch", title: t("riwayat.table.branch"), cell: branch },
    !mine && {
      id: "cashier",
      title: t("riwayat.table.cashier"),
      cell: (row) => (
        <span className="flex items-center gap-2">
          <span aria-hidden="true" className={RIWAYAT.avatar}>
            {row.initial}
          </span>
          <span className="min-w-0">
            <span className={cn(RIWAYAT.name, row.cashier == null && RIWAYAT.muted)}>{cashierLabel(t, row)}</span>
            {compact ? <span className={RIWAYAT.timeDay}>{branch(row)}</span> : null}
          </span>
        </span>
      ),
    },
    { id: "method", title: t("riwayat.table.method"), cell: (row) => methodLabel(t, row) },
    {
      id: "total",
      title: t("riwayat.table.total"),
      numeric: true,
      cell: (row) => (
        <>
          {formatRupiah(row.total)}
          {compact ? tags(row, "mt-0.5 justify-end") : null}
        </>
      ),
    },
    !compact && { id: "tags", title: t("riwayat.table.tag"), className: "pl-5 whitespace-nowrap", cell: (row) => tags(row) },
  ];

  return (
    <DataTable
      tall={compact}
      label={t("riwayat.table.label")}
      headers={plainHeaders(columns.filter((column) => column !== false))}
      rows={rows}
      rowKey={(row) => row.id}
      openColumn="number"
      rowLabel={(row) => rowLabel(t, lang, row)}
      selectedKey={selectedId}
      onSelect={onSelect}
      className={cn(!compact && !mine && RIWAYAT.tableFull)}
    />
  );
}
