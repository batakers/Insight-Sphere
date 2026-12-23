/**
 * Struk penjualan POS untuk printer thermal 58 mm.
 *
 * Fungsi murni: seluruh isi struk (barang, total, tunai, kembalian, tanggal,
 * jam) datang dari `ReceiptSale`, yaitu data yang dicatat server.
 * Tanpa import nilai: pemformat uang disuntikkan agar bisa dites dengan node:test.
 *
 * Struk mencetak nama toko, bukan Ritma, lalu baris kecil "dibuat dengan
 * ritma" dengan logo satu warna hitam (SPEC 4.11, Tahap 1R).
 */
import type { ReceiptSale } from "./pos-completed-sale";

export interface ReceiptLabels {
  /** Judul struk kalau nama toko belum diatur. */
  title: string;
  /** Awalan nomor transaksi ("No."). */
  number: string;
  /** Jumlah sebelum promo dan diskon pesanan. */
  subtotal: string;
  promo: string;
  /** Diikuti persennya: "Diskon 10%". */
  discount: string;
  total: string;
  cash: string;
  change: string;
  /** Dipakai menggantikan kembalian saat tunai kurang dari total tercatat. */
  amountDue: string;
  paid: string;
  thanks: string;
  /** "Antrian", di depan nomornya, dan "ambil ±" di depan janji selesainya. */
  queue?: string;
  pickup?: string;
  /** "dibuat dengan", di depan logo ritma. */
  madeWith: string;
}

/** Kepala struk. Semua opsional: yang kosong tidak dicetak. */
export interface ReceiptStore {
  /** Nama toko dari pengaturan (SPEC 4.15); null memakai judul bawaan. */
  storeName?: string | null;
  branchName?: string | null;
  cashierName?: string | null;
  /** Kalimat penutup dari pengaturan; kosong memakai yang bawaan. */
  thanks?: string | null;
}

/** Sama bentuknya dengan `formatRupiah`; `noPrefix` membuang awalan "Rp ". */
export type MoneyFormatter = (value: number, options?: { noPrefix?: boolean }) => string;

export type ReceiptLocale = "id-ID" | "en-US";

const RECEIPT_PRINT = {
  contentWidth: "48mm",
  borderColor: "black",
  ink: "black",
  /** Pratinjau di layar mode gelap tetap tampak seperti kertas. */
  paper: "white",
  /** SPEC 4.11: ukuran minimum kata logo di struk adalah 14 mm. */
  logoWidth: "14mm",
} as const;

/**
 * Logo kata "ritma" satu warna hitam, sama dengan
 * `docs/brand/logo/ritma-logo-hitam.svg` (dijaga test), dengan viewBox
 * dipotong rapat ke bentuk huruf seperti di `RitmaLogo`.
 */
export const RECEIPT_LOGO = {
  viewBox: "40 40.25 487 162.5",
  path: "M250 186.25L250 116.25C250 112.31 251.61 108.43 254.39 105.64C257.18 102.86 261.06 101.25 265 101.25C269.13 101.25 273.2 103.03 276 106.05C282.34 102.85 289.34 101.25 297 101.25C309.4 101.25 320.07 105.44 329 113.82C337.93 105.44 348.6 101.25 361 101.25C373.98 101.25 385.06 105.84 394.23 115.02C403.41 124.19 408 135.27 408 148.25L408 186.25C408 190.19 406.39 194.07 403.61 196.86C400.82 199.64 396.94 201.25 393 201.25C389.06 201.25 385.18 199.64 382.39 196.86C379.61 194.07 378 190.19 378 186.25L378 148.25C378 143.56 376.34 139.55 373.02 136.23C369.7 132.91 365.69 131.25 361 131.25C356.31 131.25 352.3 132.91 348.98 136.23C345.66 139.55 344 143.56 344 148.25L344 186.25C344 190.19 342.39 194.07 339.61 196.86C336.82 199.64 332.94 201.25 329 201.25C325.06 201.25 321.18 199.64 318.39 196.86C315.61 194.07 314 190.19 314 186.25L314 148.25C314 143.56 312.34 139.55 309.02 136.23C305.7 132.91 301.69 131.25 297 131.25C292.31 131.25 288.3 132.91 284.98 136.23C281.66 139.55 280 143.56 280 148.25L280 186.25C280 190.19 278.39 194.07 275.61 196.86C272.82 199.64 268.94 201.25 265 201.25C261.06 201.25 257.18 199.64 254.39 196.86C251.61 194.07 250 190.19 250 186.25ZM527 186.25C527 190.19 525.39 194.07 522.61 196.86C519.82 199.64 515.94 201.25 512 201.25C507.74 201.25 503.54 199.34 500.73 196.15C493.28 200.35 484.67 202.75 475.5 202.75C447.06 202.75 424 179.69 424 151.25C424 122.81 447.06 99.75 475.5 99.75C484.67 99.75 493.28 102.15 500.73 106.35C503.54 103.16 507.74 101.25 512 101.25C515.94 101.25 519.82 102.86 522.61 105.64C525.39 108.43 527 112.31 527 116.25ZM40 186.25L40 116.25C40 105.99 42.65 96.23 47.96 86.98C52.86 78.46 59.66 70.99 68.36 64.58C82.38 54.25 98.58 48.06 116.96 46.01C120.57 42.45 125.53 40.25 131 40.25C142.05 40.25 151 49.2 151 60.25C151 71.3 142.05 80.25 131 80.25C126.37 80.25 122.1 78.67 118.71 76.03C106.27 77.67 95.42 81.9 86.16 88.73C75.39 96.67 70 105.84 70 116.25L70 186.25C70 190.19 68.39 194.07 65.61 196.86C62.82 199.64 58.94 201.25 55 201.25C51.06 201.25 47.18 199.64 44.39 196.86C41.61 194.07 40 190.19 40 186.25ZM178 186.25L178 123.25L171 123.25C167.39 123.25 163.86 121.36 161.85 118.36C159.45 114.76 159.45 109.74 161.85 106.14C163.86 103.14 167.39 101.25 171 101.25L178 101.25L178 82.25C178 78.31 179.61 74.43 182.39 71.64C185.18 68.86 189.06 67.25 193 67.25C196.94 67.25 200.82 68.86 203.61 71.64C206.39 74.43 208 78.31 208 82.25L208 101.25L221 101.25C224.61 101.25 228.14 103.14 230.15 106.14C232.55 109.74 232.55 114.76 230.15 118.36C228.14 121.36 224.61 123.25 221 123.25L208 123.25L208 186.25C208 190.19 206.39 194.07 203.61 196.86C200.82 199.64 196.94 201.25 193 201.25C189.06 201.25 185.18 199.64 182.39 196.86C179.61 194.07 178 190.19 178 186.25ZM116 186.25L116 116.25C116 112.31 117.61 108.43 120.39 105.64C123.18 102.86 127.06 101.25 131 101.25C134.94 101.25 138.82 102.86 141.61 105.64C144.39 108.43 146 112.31 146 116.25L146 186.25C146 190.19 144.39 194.07 141.61 196.86C138.82 199.64 134.94 201.25 131 201.25C127.06 201.25 123.18 199.64 120.39 196.86C117.61 194.07 116 190.19 116 186.25ZM497 151.25C497 139.38 487.37 129.75 475.5 129.75C463.63 129.75 454 139.38 454 151.25C454 163.12 463.63 172.75 475.5 172.75C487.37 172.75 497 163.12 497 151.25Z",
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

/** "Diskon 12,5%  -4.450", tanpa awalan "Rp " seperti baris barang. */
function discountRow(
  pct: number,
  amount: number,
  labels: ReceiptLabels,
  locale: ReceiptLocale,
  formatMoney: MoneyFormatter,
): string {
  const percent = pct.toLocaleString(locale, { maximumFractionDigits: 2 });
  return summaryRow(`${labels.discount} ${percent}%`, formatMoney(-amount, { noPrefix: true }));
}

/** Subtotal, promo, dan diskon pesanan. Diskon per barang sudah tercetak di bawah barangnya. */
function reductionRows(
  sale: ReceiptSale,
  labels: ReceiptLabels,
  locale: ReceiptLocale,
  formatMoney: MoneyFormatter,
): string {
  const { orderPct = 0, orderAmount = 0 } = sale.discount ?? {};
  const promo = sale.promo ?? 0;
  if (orderAmount <= 0 && promo <= 0) return "";
  return (
    `<div class="divider"></div>` +
    summaryRow(labels.subtotal, formatMoney(sale.total + promo + orderAmount, { noPrefix: true })) +
    (promo > 0 ? summaryRow(labels.promo, formatMoney(-promo, { noPrefix: true })) : "") +
    (orderAmount > 0 ? discountRow(orderPct, orderAmount, labels, locale, formatMoney) : "")
  );
}

function paymentRows(sale: ReceiptSale, labels: ReceiptLabels, formatMoney: MoneyFormatter): string {
  if (!sale.cash) {
    // Tunai tanpa catatan uang diterima (penjualan lama) tetap ditulis tunai.
    const method = sale.method.trim().toUpperCase();
    return summaryRow(method === "CASH" ? labels.cash : method, labels.paid);
  }
  const { received, change } = sale.cash;
  const settle =
    change < 0
      ? summaryRow(labels.amountDue, formatMoney(Math.abs(change)))
      : summaryRow(labels.change, formatMoney(change));
  return summaryRow(labels.cash, formatMoney(received)) + settle;
}

/** "Antrian A-033 · ambil ± 15.30"; hari lain ikut menulis tanggalnya. Jamnya WIB. */
function queueLine(sale: ReceiptSale, labels: ReceiptLabels, locale: ReceiptLocale): string {
  if (!sale.queue) return "";
  const dueAt = new Date(sale.queue.dueAt);
  const day = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Jakarta" }).format(dueAt);
  const due = new Intl.DateTimeFormat(locale, {
    ...(day === sale.recordedAt?.date ? {} : { day: "numeric", month: "short" }),
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  }).format(dueAt);
  return (
    `<div class="divider"></div><p class="center"><strong>${escapeHtml(`${labels.queue} ${sale.queue.code}`)}</strong>` +
    ` · ${escapeHtml(`${labels.pickup} ${due}`)}</p>`
  );
}

/** Sama dengan `shortTransactionCode` (pos-completed-sale), disalin agar modul ini tanpa import nilai. */
function transactionNumber(transactionId: string): string {
  return transactionId.replace(/-/g, "").slice(0, 8).toUpperCase();
}

function centerLine(text: string | null | undefined): string {
  return text ? `<p class="center">${escapeHtml(text)}</p>` : "";
}

function madeWithRitma(labels: ReceiptLabels): string {
  return (
    `<div class="made-with"><span>${escapeHtml(labels.madeWith)}</span>` +
    `<svg viewBox="${RECEIPT_LOGO.viewBox}" role="img" aria-label="ritma">` +
    `<path fill="${RECEIPT_PRINT.ink}" d="${RECEIPT_LOGO.path}"/></svg></div>`
  );
}

export function buildReceiptHtml(
  sale: ReceiptSale,
  labels: ReceiptLabels,
  locale: ReceiptLocale,
  printedAt: Date,
  formatMoney: MoneyFormatter,
  store: ReceiptStore = {},
): string {
  const stamp =
    (sale.recordedAt && formatRecorded(sale.recordedAt, locale)) || formatPrinted(printedAt, locale);
  const stampLine = [`${stamp.dateStr} ${stamp.timeStr}`, store.cashierName].filter(Boolean).join(" · ");

  const itemRows = sale.lines
    .map((line) => {
      const calc = `${line.quantity} x ${formatMoney(line.price, { noPrefix: true })}`;
      return `<div class="item"><div class="name">${escapeHtml(line.name)}</div><div class="row"><span class="calc">${escapeHtml(calc)}</span><span class="num">${escapeHtml(formatMoney(line.lineTotal, { noPrefix: true }))}</span></div>${line.discount ? discountRow(line.discount.pct, line.discount.amount, labels, locale, formatMoney) : ""}</div>`;
    })
    .join("");

  return `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>${escapeHtml(labels.title)}</title>
<style>
  @page { margin: 0 }
  html { background: ${RECEIPT_PRINT.paper}; }
  body { font-family: 'Courier New', monospace; font-size: 10px; width: ${RECEIPT_PRINT.contentWidth}; margin: 0 auto; padding: 2mm 0; color: ${RECEIPT_PRINT.ink}; }
  h2 { text-align: center; font-size: 12px; margin: 0 0 4px; overflow-wrap: anywhere; }
  .center { text-align: center; margin: 2px 0; overflow-wrap: anywhere; }
  .divider { border-top: 1px dashed ${RECEIPT_PRINT.borderColor}; margin: 6px 0; }
  .item { padding: 2px 0; }
  .name { text-align: left; word-break: break-word; }
  .row { display: flex; justify-content: space-between; gap: 2mm; padding: 1px 0; }
  .num, .calc { white-space: nowrap; }
  .num { text-align: right; }
  .total { font-weight: bold; border-top: 1px dashed ${RECEIPT_PRINT.borderColor}; margin-top: 4px; padding-top: 4px; }
  .footer { text-align: center; margin-top: 8px; font-size: 9px; }
  .made-with { display: flex; align-items: center; justify-content: center; gap: 1mm; margin-top: 2mm; }
  .made-with svg { width: ${RECEIPT_PRINT.logoWidth}; height: auto; display: block; }
</style></head><body>
<h2>${escapeHtml(store.storeName || labels.title)}</h2>
${centerLine(store.branchName)}
<p class="center">${escapeHtml(stampLine)}</p>
<p class="center">${escapeHtml(labels.number)} ${escapeHtml(transactionNumber(sale.transactionId))}</p>
<div class="divider"></div>
<div class="items">${itemRows}</div>
${reductionRows(sale, labels, locale, formatMoney)}
${summaryRow(labels.total, formatMoney(sale.total), " total")}
${paymentRows(sale, labels, formatMoney)}
${queueLine(sale, labels, locale)}
<div class="footer"><div class="divider"></div><p>${escapeHtml(store.thanks || labels.thanks)}</p>${madeWithRitma(labels)}</div>
</body></html>`;
}
