import { useTranslation } from "@/app/i18n";
import { formatRupiah } from "@/app/lib/format";
import { SHIFT_DIALOG } from "@/app/lib/shift-ui";
import { cn } from "@/app/lib/utils";

/** Jumlah uang yang dihitung; "—" selama belum ada kolom yang diisi. */
export function CountedTotal({ total }: { total: number | null }) {
  const { t } = useTranslation();
  return (
    <div className={SHIFT_DIALOG.total} aria-live="polite">
      <span className={SHIFT_DIALOG.totalLabel}>{t("shift.count.total")}</span>
      <span className={SHIFT_DIALOG.totalValue}>{total == null ? "—" : formatRupiah(total)}</span>
    </div>
  );
}

/** Selisih hasil hitungan: kurang, lebih, atau pas. */
export function DifferenceBox({ difference }: { difference: number }) {
  const { t } = useTranslation();
  const label =
    difference === 0 ? t("shift.close.match") : t(difference < 0 ? "shift.close.short" : "shift.close.over");
  return (
    <div
      role="status"
      className={cn(SHIFT_DIALOG.result, difference === 0 ? SHIFT_DIALOG.resultGood : SHIFT_DIALOG.resultBad)}
    >
      <span>
        <span className={SHIFT_DIALOG.resultLabel}>{label}</span>
        <span className={SHIFT_DIALOG.resultValue}>{formatRupiah(difference, { signed: difference > 0 })}</span>
      </span>
    </div>
  );
}
