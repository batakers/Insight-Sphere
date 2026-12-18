/**
 * Struk penjualan POS untuk printer thermal 58 mm.
 *
 * Fungsi murni: seluruh isi struk (barang, total, tunai, kembalian, tanggal,
 * jam) datang dari `CompletedSale`, yaitu data yang dicatat server.
 * Tanpa import nilai: pemformat uang disuntikkan agar bisa dites dengan node:test.
 */
import type { CompletedSale } from "./pos-completed-sale";

export interface ReceiptLabels {
  title: string;
  id: string;
  product: string;
  qty: string;
  price: string;
  subtotal: string;
  total: string;
  cash: string;
  change: string;
  /** Dipakai menggantikan kembalian saat tunai kurang dari total tercatat. */
  amountDue: string;
  paid: string;
  thanks: string;
  tagline: string;
}

export type MoneyFormatter = (value: number) => string;

export type ReceiptLocale = "id-ID" | "en-US";

const RECEIPT_PRINT = {
  pageWidth: "58mm",
  contentWidth: "48mm",
  borderColor: "black",
} as const;

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_PATTERN = /^(\d{2}):(\d{2})/;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Tanggal dan jam tercatat sudah WIB. Dirakit sebagai waktu UTC lalu diformat
 * dengan zona UTC supaya tidak ada konversi zona waktu lagi.
 */
function formatRecorded(
  recorded: { date: string; time: string },
  locale: ReceiptLocale,
): { dateStr: string; timeStr: string } | null {
  const d = DATE_PATTERN.exec(recorded.date);
  const t = TIME_PATTERN.exec(recorded.time);
  if (!d || !t) return null;
  const at = new Date(Date.UTC(Number(d[1]), Number(d[2]) - 1, Number(d[3]), Number(t[1]), Number(t[2])));
  if (Number.isNaN(at.getTime())) return null;
  return {
    dateStr: at.toLocaleDateString(locale, { day: "2-digit", month: "long", year: "numeric", timeZone: "UTC" }),
    timeStr: at.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit", timeZone: "UTC" }),
  };
}

function formatPrinted(printedAt: Date, locale: ReceiptLocale): { dateStr: string; timeStr: string } {
  return {
    dateStr: printedAt.toLocaleDateString(locale, { day: "2-digit", month: "long", year: "numeric" }),
    timeStr: printedAt.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" }),
  };
}

function paymentRows(sale: CompletedSale, labels: ReceiptLabels, formatMoney: MoneyFormatter): string {
  const row = (label: string, value: string) =>
    `<tr><td colspan="3">${escapeHtml(label)}</td><td class="num">${escapeHtml(value)}</td></tr>`;

  if (!sale.cash) {
    return row(sale.method === "SPLIT" ? "SPLIT" : "QRIS", labels.paid);
  }
  const { received, change } = sale.cash;
  const settle =
    change < 0 ? row(labels.amountDue, formatMoney(Math.abs(change))) : row(labels.change, formatMoney(change));
  return row(labels.cash, formatMoney(received)) + settle;
}

export function buildReceiptHtml(
  sale: CompletedSale,
  labels: ReceiptLabels,
  locale: ReceiptLocale,
  printedAt: Date,
  formatMoney: MoneyFormatter,
): string {
  const stamp =
    (sale.recordedAt && formatRecorded(sale.recordedAt, locale)) || formatPrinted(printedAt, locale);

  const itemRows = sale.lines
    .map(
      (line) => `<tr>
        <td class="name">${escapeHtml(line.name)}</td>
        <td class="qty">${line.quantity}</td>
        <td class="num">${escapeHtml(formatMoney(line.price))}</td>
        <td class="num">${escapeHtml(formatMoney(line.lineTotal))}</td>
      </tr>`,
    )
    .join("");

  return `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>${escapeHtml(labels.title)}</title>
<style>
  @page { size: ${RECEIPT_PRINT.pageWidth} auto; margin: 0 }
  body { font-family: 'Courier New', monospace; font-size: 10px; width: ${RECEIPT_PRINT.contentWidth}; margin: 0 auto; padding: 2mm 0; word-break: break-word; }
  h2 { text-align: center; font-size: 12px; margin: 0 0 4px; }
  .center { text-align: center; margin: 2px 0; }
  .divider { border-top: 1px dashed ${RECEIPT_PRINT.borderColor}; margin: 6px 0; }
  table { width: 100%; border-collapse: collapse; table-layout: fixed; }
  th { border-bottom: 1px solid ${RECEIPT_PRINT.borderColor}; padding: 2px 0; font-size: 9px; text-align: right; }
  th:first-child { text-align: left; width: 30%; }
  td { padding: 2px 0; vertical-align: top; }
  td.name { text-align: left; word-break: break-word; }
  td.qty { text-align: center; }
  td.num { text-align: right; }
  .total-row td { font-weight: bold; border-top: 1px dashed ${RECEIPT_PRINT.borderColor}; padding-top: 4px; }
  .footer { text-align: center; margin-top: 8px; font-size: 9px; }
</style></head><body>
<h2>${escapeHtml(labels.title)}</h2>
<p class="center">${escapeHtml(stamp.dateStr)} &mdash; ${escapeHtml(stamp.timeStr)}</p>
<p class="center">${escapeHtml(labels.id)}: ${escapeHtml(sale.transactionId)}</p>
<div class="divider"></div>
<table>
  <thead><tr><th>${escapeHtml(labels.product)}</th><th>${escapeHtml(labels.qty)}</th><th>${escapeHtml(labels.price)}</th><th>${escapeHtml(labels.subtotal)}</th></tr></thead>
  <tbody>${itemRows}</tbody>
  <tfoot>
    <tr class="total-row"><td colspan="3">${escapeHtml(labels.total)}</td><td class="num">${escapeHtml(formatMoney(sale.total))}</td></tr>
    ${paymentRows(sale, labels, formatMoney)}
  </tfoot>
</table>
<div class="footer"><div class="divider"></div><p>${escapeHtml(labels.thanks)}</p><p>InsightSphere &mdash; ${escapeHtml(labels.tagline)}</p></div>
</body></html>`;
}
