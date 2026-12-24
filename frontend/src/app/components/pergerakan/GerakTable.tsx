"use client";

import { Badge } from "@/app/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/app/components/ui/table";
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

  return (
    <Table aria-label={t("gerak.table.label")} className={cn(!compact && GERAK.tableFull)}>
      <TableHeader>
        <TableRow>
          <TableHead>{t("gerak.table.time")}</TableHead>
          <TableHead>{t("gerak.table.kind")}</TableHead>
          <TableHead>{t("gerak.table.product")}</TableHead>
          {compact ? null : <TableHead>{t("gerak.table.branch")}</TableHead>}
          <TableHead className="text-right">{t("gerak.table.quantity")}</TableHead>
          <TableHead className="text-right">{t("gerak.table.stock")}</TableHead>
          <TableHead className="pl-5">{t("gerak.table.person")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.id}>
            <TableCell className={GERAK.time}>{formatClock(row.minutes, lang)}</TableCell>
            <TableCell>
              <Badge className={GERAK_TAG[row.kind]}>{t(`gerak.kind.${row.kind}`)}</Badge>
            </TableCell>
            <th scope="row" className="border-b border-border-divider px-2 py-2.5 text-left align-middle font-normal">
              <span className={GERAK.product}>{row.product}</span>
              <span className={GERAK.note}>{noteLabel(t, row)}</span>
              {compact ? <span className={GERAK.note}>{row.branch}</span> : null}
            </th>
            {compact ? null : <TableCell>{row.branch}</TableCell>}
            <TableCell className={GERAK.quantity}>{quantityLabel(row)}</TableCell>
            <TableCell className={GERAK.money}>{stockLabel(row)}</TableCell>
            <TableCell className="pl-5">
              <span className={GERAK.person}>
                <span aria-hidden="true" className={GERAK.avatar}>
                  {row.initial}
                </span>
                <span className={cn("min-w-0", row.person == null && GERAK.muted)}>{personLabel(t, row)}</span>
              </span>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
