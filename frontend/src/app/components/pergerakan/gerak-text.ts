import { formatNumber } from "@/app/lib/format";
import type { GerakRow } from "@/app/lib/pergerakan-view";
import type { Translate } from "../shift-kas/shift-text";

/** "66 rim", or "66" for a product without a unit. */
export function amountLabel(amount: number, unit: string | null): string {
  return unit ? `${formatNumber(amount)} ${unit}` : formatNumber(amount);
}

/** "+40 rim" or "−4 rim", with a real minus sign. A whole transfer adds nothing and takes nothing: "24 pcs". */
export function quantityLabel(row: Pick<GerakRow, "quantity" | "unit"> & { otherStock?: number | null }): string {
  if (row.otherStock != null) return amountLabel(Math.abs(row.quantity), row.unit);
  const sign = row.quantity > 0 ? "+" : row.quantity < 0 ? "−" : "";
  return `${sign}${amountLabel(Math.abs(row.quantity), row.unit)}`;
}

/** The reason of the record; a cashier sale shows its receipt number instead. */
export function noteLabel(t: Translate, row: Pick<GerakRow, "note" | "saleCode">): string {
  return row.saleCode ? t("gerak.note.sale", { code: row.saleCode }) : row.note;
}

/** What remains; for a whole transfer at both branches: "56 · 66 pcs". */
export function stockLabel(row: Pick<GerakRow, "stockAfter" | "otherStock" | "unit">): string {
  if (row.stockAfter == null) return "—";
  if (row.otherStock == null) return amountLabel(row.stockAfter, row.unit);
  return `${amountLabel(row.stockAfter, null)} · ${amountLabel(row.otherStock, row.unit)}`;
}

export function personLabel(t: Translate, row: Pick<GerakRow, "person">): string {
  return row.person ?? t("gerak.person.unknown");
}
