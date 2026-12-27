/**
 * Struk 58 mm yang sama untuk layar sukses bayar dan cetak ulang dari Riwayat transaksi.
 */
import { formatRupiah } from "./format";
import type { ReceiptSale } from "./pos-completed-sale";
import { buildReceiptHtml, type ReceiptStore } from "./pos-receipt";
import type { RefundResponse, TransactionDetail } from "../types/pos";

export function receiptHtml(
  t: (key: string) => string,
  lang: string,
  sale: ReceiptSale,
  store: ReceiptStore,
  printedAt: Date,
  /** Label yang berbeda dari struk penjualan (bukti refund). */
  labels: { title?: string; total?: string; paid?: string } = {},
): string {
  return buildReceiptHtml(
    sale,
    {
      title: t("pos.receipt.title"),
      number: t("pos.receipt.number"),
      subtotal: t("kasir.discount.subtotal"),
      promo: t("kasir.promo.label"),
      discount: t("kasir.discount.label"),
      total: t("pos.cart.total"),
      cash: t("pos.receipt.cash"),
      change: t("pos.receipt.change"),
      amountDue: t("pos.receipt.amount_due"),
      paid: t("pos.receipt.paid"),
      thanks: t("pos.receipt.thanks"),
      madeWith: t("pos.receipt.made_with"),
      queue: t("pos.receipt.queue"),
      pickup: t("pos.receipt.pickup"),
      ...labels,
    },
    lang === "ID" ? "id-ID" : "en-US",
    printedAt,
    formatRupiah,
    store,
  );
}

/** Bukti refund 58 mm dengan nomor penjualan asalnya. Judulnya tidak diganti nama toko. */
export function refundReceiptHtml(
  t: (key: string) => string,
  lang: string,
  sale: Pick<TransactionDetail, "id" | "branch_name">,
  refund: RefundResponse,
  printedAt: Date,
  showCashier: boolean,
): string {
  return receiptHtml(
    t,
    lang,
    {
      transactionId: sale.id,
      total: refund.total_amount,
      method: refund.payment_method,
      lines: refund.items.map((item) => ({
        name: item.product_name,
        quantity: item.quantity,
        price: Math.round(item.amount / item.quantity),
        lineTotal: item.amount,
      })),
      discount: null,
      cash: null,
      recordedAt: { date: refund.date, time: refund.time },
    },
    { storeName: null, branchName: sale.branch_name, cashierName: showCashier ? refund.printed_name : null },
    printedAt,
    { title: t("refund.receipt.title"), total: t("refund.receipt.total"), paid: t("refund.receipt.returned") },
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
