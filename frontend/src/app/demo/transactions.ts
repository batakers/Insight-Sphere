/**
 * Data contoh Riwayat transaksi, hanya untuk mode demo (`isDemoDataEnabled()`).
 *
 * Bentuknya sama dengan jawaban `GET /transactions/`, jadi halaman memakai
 * aturan yang sama dengan data asli. Kasir dan cabang diambil dari contoh
 * Pengguna, dan harinya mengikuti hari ini (WIB).
 */
import { todayWib } from "@/app/lib/shift-kas-view";
import type { TransactionListItem } from "@/app/types/pos";
import { DEMO_USER_BRANCHES, DEMO_USERS } from "./users";

export const DEMO_TRANSACTION_USERS = DEMO_USERS;
export const DEMO_TRANSACTION_BRANCHES = DEMO_USER_BRANCHES;

const DAY_MS = 24 * 60 * 60 * 1000;
/** Pemberi diskon di contoh: pemilik. */
const APPROVER = DEMO_USERS.find((user) => user.username === "sari");

interface DemoSale {
  code: string;
  username: string;
  daysAgo: number;
  time: string;
  method: "CASH" | "QRIS";
  subtotal: number;
  /** Diskon pesanan dalam persen. */
  pct?: number;
  /** Diskon per barang dalam rupiah. */
  itemDiscount?: number;
}

const SALES: DemoSale[] = [
  { code: "f1dc341a", username: "ayu", daysAgo: 0, time: "14:31:05", method: "CASH", subtotal: 95_250 },
  { code: "0b7e21c4", username: "bayu", daysAgo: 0, time: "14:29:41", method: "QRIS", subtotal: 48_000 },
  { code: "77a0d3e9", username: "lia", daysAgo: 0, time: "14:27:12", method: "CASH", subtotal: 12_500 },
  { code: "5c19f0b2", username: "nanda", daysAgo: 0, time: "14:26:30", method: "CASH", subtotal: 160_000, pct: 10 },
  { code: "a31e66d0", username: "fajar", daysAgo: 0, time: "14:24:02", method: "QRIS", subtotal: 7_500 },
  { code: "c8d2e417", username: "ayu", daysAgo: 0, time: "14:22:48", method: "CASH", subtotal: 24_000 },
  { code: "e4f9a1c3", username: "dimas", daysAgo: 0, time: "13:20:10", method: "CASH", subtotal: 61_250 },
  { code: "2d6b93af", username: "bayu", daysAgo: 0, time: "12:18:55", method: "QRIS", subtotal: 230_000 },
  { code: "9a0c7e15", username: "nanda", daysAgo: 0, time: "11:15:20", method: "CASH", subtotal: 34_000, itemDiscount: 3_000 },
  { code: "6f2e8b40", username: "fajar", daysAgo: 0, time: "10:13:37", method: "CASH", subtotal: 18_000 },
  { code: "b07c55d1", username: "lia", daysAgo: 0, time: "09:41:09", method: "QRIS", subtotal: 27_500 },
  { code: "3e90ab6c", username: "ayu", daysAgo: 0, time: "08:12:33", method: "CASH", subtotal: 5_000 },
  { code: "d41f78e2", username: "dimas", daysAgo: 1, time: "16:45:11", method: "CASH", subtotal: 40_000 },
  { code: "815be3f7", username: "ayu", daysAgo: 1, time: "10:22:05", method: "QRIS", subtotal: 55_000 },
];

export const DEMO_TRANSACTIONS: TransactionListItem[] = SALES.map((sale) => {
  const cashier = DEMO_USERS.find((user) => user.username === sale.username);
  const discount = Math.round((sale.subtotal * (sale.pct ?? 0)) / 100) + (sale.itemDiscount ?? 0);
  return {
    id: `${sale.code}-0000-4000-8000-000000000000`,
    store_nbr: cashier?.store_nbr ?? 1,
    date: todayWib(Date.now() - sale.daysAgo * DAY_MS),
    time: sale.time,
    subtotal_amount: sale.subtotal,
    discount_pct: sale.pct ?? 0,
    discount_amount: discount,
    total_amount: sale.subtotal - discount,
    discount_approved_by: discount > 0 ? (APPROVER?.id ?? null) : null,
    discount_approved_by_name: discount > 0 ? (APPROVER?.full_name ?? null) : null,
    payment_method: sale.method,
    cashier_id: cashier?.id ?? null,
    cash_session_id: null,
    client_txn_id: null,
  };
});
