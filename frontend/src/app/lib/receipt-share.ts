/**
 * Struk digital (SPEC 4.9): tautan dengan kode acak, dan teks WhatsApp yang
 * dikirim kasir sendiri. Teksnya untuk pelanggan, jadi selalu bahasa Indonesia
 * dan berbicara atas nama toko (DESIGN: sapaan "Kak").
 *
 * Fungsi murni tanpa import nilai, supaya bisa dites langsung dengan node:test.
 */

const RECEIPT_DAYS = 30;
const DAY_MS = 24 * 60 * 60_000;

/** `GET /receipts/{code}`: yang dibaca pembeli. */
export interface PublicReceipt {
  store_name: string;
  thanks: string;
  branch_name: string | null;
  cashier_name: string | null;
  number: string;
  date: string;
  time: string;
  lines: {
    name: string;
    quantity: number;
    unit: string;
    price: number;
    amount: number;
    discount_pct: number;
    discount_amount: number;
  }[];
  promo_amount: number;
  order_discount_pct: number;
  order_discount_amount: number;
  total_amount: number;
  payment_method: string;
  cash_received: number | null;
  change_amount: number | null;
  queue: { code: string; due_at: string } | null;
  valid_until: string;
}

export function receiptLink(origin: string, code: string): string {
  return `${origin}/struk/${code}`;
}

/** Membuka WhatsApp dengan teks siap kirim. Tanpa nomor, kasir memilih kontaknya di WhatsApp. */
export function whatsappReceiptUrl(receipt: { store: string; link: string; phone: string | null }): string {
  const text = `Halo Kak, ini struk belanja ${receipt.store ? `di ${receipt.store}` : "kamu"}: ${receipt.link}`;
  return `https://wa.me/${receipt.phone ?? ""}?text=${encodeURIComponent(text)}`;
}

/** Tautannya masih berlaku sampai akhir hari ke-30 (WIB), sama dengan server. */
export function canShareReceipt(sale: { receipt_code?: string | null; date: string }, now: number): boolean {
  return Boolean(sale.receipt_code) && now < Date.parse(`${sale.date}T00:00:00+07:00`) + (RECEIPT_DAYS + 1) * DAY_MS;
}
