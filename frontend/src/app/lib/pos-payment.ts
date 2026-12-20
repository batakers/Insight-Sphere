/**
 * Aturan bayar di Kasir (SPEC 4.2): hanya Tunai dan QRIS. QRIS hanya
 * dicatat, tanpa terhubung ke bank. Bayar Split tidak dipakai.
 *
 * Fungsi murni tanpa import nilai, supaya bisa dites langsung dengan node:test.
 */

export const PAYMENT_METHODS = ["CASH", "QRIS"] as const;

export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

/** Uang yang diketik kasir: hanya angka yang dihitung ("Rp 100.000" → 100000). */
export function parseCashInput(raw: string): number {
  const digits = raw.replace(/\D/g, "");
  if (!digits) return 0;
  const value = Number(digits);
  return Number.isSafeInteger(value) ? value : 0;
}

/**
 * Batas uang diterima: total ditambah Rp 1.000.000. Kembalian lebih dari itu
 * hampir pasti salah ketik atau hasil scan barcode yang masuk ke kolom uang.
 * Batas ini dipilih daripada "100 × total", karena belanja kecil (misalnya
 * fotokopi Rp 200 dibayar Rp 100.000) wajar melewati 100 × total.
 */
export const MAX_CHANGE = 1_000_000;

export function maxCashReceived(total: number): number {
  return Math.max(0, total) + MAX_CHANGE;
}

/** Digit terbanyak yang masih dihitung tepat oleh Number. */
const MAX_DIGITS = 15;

/**
 * Nilai kolom uang setelah satu ketikan. Ketikan yang membuat uang melewati
 * `maxCashReceived(total)` diabaikan dan nilai sebelumnya dipakai. Menghapus
 * angka (nilai turun) selalu boleh, juga kalau nilai lama sudah di atas batas.
 */
export function nextCashInput(previous: number, raw: string, total: number): number {
  const digits = raw.replace(/\D/g, "");
  if (digits.length > MAX_DIGITS) return previous;
  const next = parseCashInput(digits);
  if (next > maxCashReceived(total) && next > previous) return previous;
  return next;
}

/** Pecahan yang dipakai untuk tombol uang cepat. */
const ROUND_TO = [5_000, 10_000, 50_000, 100_000] as const;
const NEXT_FIFTY = 50_000;
const QUICK_AMOUNT_COUNT = 2;

function roundUp(value: number, step: number): number {
  return Math.ceil(value / step) * step;
}

/**
 * Tombol uang cepat di samping "Uang pas": jumlah bulat terdekat di atas
 * total, misalnya total Rp 95.250 → Rp 100.000 dan Rp 150.000. Jumlah yang
 * sama dengan total tidak diulang, karena sudah ada "Uang pas".
 */
export function quickCashAmounts(total: number): number[] {
  if (!Number.isFinite(total) || total <= 0) return [];
  const candidates = ROUND_TO.map((step) => roundUp(total, step));
  candidates.push(roundUp(total, NEXT_FIFTY) + NEXT_FIFTY);
  return [...new Set(candidates)]
    .filter((amount) => amount > total)
    .sort((a, b) => a - b)
    .slice(0, QUICK_AMOUNT_COUNT);
}

/** Kembalian; negatif kalau uang kurang. */
export function cashChange(total: number, received: number): number {
  return received - total;
}

export type PayBlockReason = "empty" | "cash_short" | "submitting";

export interface PayCheck {
  itemCount: number;
  method: PaymentMethod;
  total: number;
  cashReceived: number;
  submitting: boolean;
}

/** Alasan tombol Bayar belum bisa ditekan, atau null kalau boleh. */
export function payBlockReason({ itemCount, method, total, cashReceived, submitting }: PayCheck): PayBlockReason | null {
  if (submitting) return "submitting";
  if (itemCount <= 0) return "empty";
  if (method === "CASH" && cashReceived < total) return "cash_short";
  return null;
}
