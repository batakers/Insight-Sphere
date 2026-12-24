"use client";

import { Badge } from "@/app/components/ui/badge";
import { useTranslation } from "@/app/i18n";
import type { RiwayatRow } from "@/app/lib/riwayat-view";
import { cn } from "@/app/lib/utils";
import { discountLabel, refundLabel } from "./riwayat-text";

interface RiwayatTagsProps {
  row: RiwayatRow;
  /** On the grey selected row the grey marks turn white. */
  selected: boolean;
  /** Also who approved the discount. */
  withApprover?: boolean;
  className?: string;
}

/** Marks of one sale: queue number, discount (grey, it is not a problem), and refund (red, money left the drawer). */
export function RiwayatTags({ row, selected, withApprover, className }: RiwayatTagsProps) {
  const { t } = useTranslation();
  const discount = discountLabel(t, row, withApprover);
  const refund = refundLabel(t, row);
  if (!discount && !refund && !row.queue) return null;
  const quiet = cn("max-w-full truncate", selected && "bg-bg-panel");
  return (
    <span className={cn("flex flex-wrap items-center gap-1", className)}>
      {row.queue ? <Badge className={quiet}>{t("riwayat.tag.queue", { code: row.queue })}</Badge> : null}
      {discount ? <Badge className={quiet}>{discount}</Badge> : null}
      {refund ? (
        <Badge variant="danger" className="font-normal">
          {refund}
        </Badge>
      ) : null}
    </span>
  );
}
