import { formatClock } from "@/app/lib/beranda-view";
import { formatNumber, formatRupiah } from "@/app/lib/format";
import { discountTag, type RiwayatRow } from "@/app/lib/riwayat-view";
import type { Lang, Translate } from "../shift-kas/shift-text";

export function methodLabel(t: Translate, row: Pick<RiwayatRow, "method" | "methodName">): string {
  if (row.method === "cash") return t("riwayat.method.cash");
  if (row.method === "qris") return t("riwayat.method.qris");
  return row.methodName;
}

/** "10" or "7,5": the API allows fractions of a percent. */
export function percentText(value: number): string {
  return formatNumber(value, { decimals: Number.isInteger(value) ? 0 : 1 });
}

/** "Diskon 10% · Sari", or "Diskon 10%" where there is no room for the name; null without a discount. */
export function discountLabel(t: Translate, row: RiwayatRow, withApprover = true): string | null {
  const mark = discountTag(row);
  if (!mark) return null;
  const tag =
    mark.kind === "percent"
      ? t("riwayat.tag.percent", { value: percentText(mark.value) })
      : t("riwayat.tag.amount", { amount: formatRupiah(mark.value) });
  return withApprover && mark.approver ? t("riwayat.tag.approver", { tag, name: mark.approver }) : tag;
}

/** "Refund Rp 12.000"; null when nothing was refunded. */
export function refundLabel(t: Translate, row: Pick<RiwayatRow, "refunded">): string | null {
  return row.refunded > 0 ? t("riwayat.tag.refund", { amount: formatRupiah(row.refunded) }) : null;
}

/** "Diskon 15% · −Rp 750" under a discounted item. */
export function itemDiscountText(t: Translate, discount: { pct: number; amount: number }): string {
  const label = discount.pct > 0
    ? t("riwayat.panel.discount_pct", { value: percentText(discount.pct) })
    : t("riwayat.panel.discount");
  return `${label} · ${formatRupiah(-discount.amount)}`;
}

/** "—" while the drawer is not counted yet; the header says why. */
export function totalText(t: Translate, row: Pick<RiwayatRow, "total">): string {
  return row.total === null ? t("riwayat.total.hidden") : formatRupiah(row.total);
}

export function rowLabel(t: Translate, lang: Lang, row: RiwayatRow): string {
  return t("riwayat.row.open", {
    code: row.code,
    time: formatClock(row.minutes, lang),
    total: totalText(t, row),
  });
}
