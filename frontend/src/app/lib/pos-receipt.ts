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

/** Sama bentuknya dengan `formatRupiah`; `noPrefix` membuang awalan "Rp ". */
export type MoneyFormatter = (value: number, options?: { noPrefix?: boolean }) => string;

export type ReceiptLocale = "id-ID" | "en-US";

const RECEIPT_PRINT = {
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

function summaryRow(label: string, value: string, extraClass = ""): string {
  return `<div class="row${extraClass}"><span>${escapeHtml(label)}</span><span class="num">${escapeHtml(value)}</span></div>`;
}

function paymentRows(sale: CompletedSale, labels: ReceiptLabels, formatMoney: MoneyFormatter): string {
  if (!sale.cash) {
    return summaryRow(sale.method === "SPLIT" ? "SPLIT" : "QRIS", labels.paid);
  }
  const { received, change } = sale.cash;
  const settle =
    change < 0
      ? summaryRow(labels.amountDue, formatMoney(Math.abs(change)))
      : summaryRow(labels.change, formatMoney(change));
  return summaryRow(labels.cash, formatMoney(received)) + settle;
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
    .map((line) => {
      const calc = `${line.quantity} x ${formatMoney(line.price, { noPrefix: true })}`;
      return `<div class="item"><div class="name">${escapeHtml(line.name)}</div><div class="row"><span class="calc">${escapeHtml(calc)}</span><span class="num">${escapeHtml(formatMoney(line.lineTotal, { noPrefix: true }))}</span></div></div>`;
    })
    .join("");

  return `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>${escapeHtml(labels.title)}</title>
<style>
  @page { margin: 0 }
  body { font-family: 'Courier New', monospace; font-size: 10px; width: ${RECEIPT_PRINT.contentWidth}; margin: 0 auto; padding: 2mm 0; }
  h2 { text-align: center; font-size: 12px; margin: 0 0 4px; }
  .center { text-align: center; margin: 2px 0; overflow-wrap: anywhere; }
  .divider { border-top: 1px dashed ${RECEIPT_PRINT.borderColor}; margin: 6px 0; }
  .item { padding: 2px 0; }
  .name { text-align: left; word-break: break-word; }
  .row { display: flex; justify-content: space-between; gap: 2mm; padding: 1px 0; }
  .num, .calc { white-space: nowrap; }
  .num { text-align: right; }
  .total { font-weight: bold; border-top: 1px dashed ${RECEIPT_PRINT.borderColor}; margin-top: 4px; padding-top: 4px; }
  .footer { text-align: center; margin-top: 8px; font-size: 9px; }
</style></head><body>
<h2>${escapeHtml(labels.title)}</h2>
<p class="center">${escapeHtml(stamp.dateStr)} &mdash; ${escapeHtml(stamp.timeStr)}</p>
<p class="center">${escapeHtml(labels.id)}: ${escapeHtml(sale.transactionId)}</p>
<div class="divider"></div>
<div class="items">${itemRows}</div>
${summaryRow(labels.total, formatMoney(sale.total), " total")}
${paymentRows(sale, labels, formatMoney)}
<div class="footer"><div class="divider"></div><p>${escapeHtml(labels.thanks)}</p><p>InsightSphere &mdash; ${escapeHtml(labels.tagline)}</p></div>
</body></html>`;
}
