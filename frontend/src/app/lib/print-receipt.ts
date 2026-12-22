/**
 * Struk 58 mm yang sama untuk layar sukses bayar dan cetak ulang dari Riwayat transaksi.
 */
import { formatRupiah } from "./format";
import type { ReceiptSale } from "./pos-completed-sale";
import { buildReceiptHtml, type ReceiptStore } from "./pos-receipt";

export function receiptHtml(
  t: (key: string) => string,
  lang: string,
  sale: ReceiptSale,
  store: ReceiptStore,
  printedAt: Date,
): string {
  return buildReceiptHtml(
    sale,
    {
      title: t("pos.receipt.title"),
      number: t("pos.receipt.number"),
      subtotal: t("kasir.discount.subtotal"),
      discount: t("kasir.discount.label"),
      total: t("pos.cart.total"),
      cash: t("pos.receipt.cash"),
      change: t("pos.receipt.change"),
      amountDue: t("pos.receipt.amount_due"),
      paid: t("pos.receipt.paid"),
      thanks: t("pos.receipt.thanks"),
      madeWith: t("pos.receipt.made_with"),
    },
    lang === "ID" ? "id-ID" : "en-US",
    printedAt,
    formatRupiah,
    store,
  );
}

/** Buka jendela cetak browser; false kalau browser memblokir jendelanya. */
export function printReceipt(html: string): boolean {
  const w = window.open("", "_blank", "width=400,height=600");
  if (!w) return false;
  w.document.write(html);
  w.document.close();
  w.focus();
  w.print();
  w.close();
  return true;
}
