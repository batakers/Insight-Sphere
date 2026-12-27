/**
 * Data contoh Riwayat transaksi, hanya untuk mode demo (`isDemoDataEnabled()`).
 *
 * Menjawab seperti `GET /transactions/history` dan `GET /transactions/{id}`, jadi
 * halaman memakai aturan yang sama dengan data asli. Kasir dan cabang diambil dari contoh
 * Pengguna, dan harinya mengikuti hari ini (WIB).
 */
import { todayWib } from "@/app/lib/shift-kas-view";
import type { TransactionHistoryQuery } from "@/app/services/transactionService";
import type { TransactionDetail, TransactionHistoryItem, TransactionHistoryPage } from "@/app/types/pos";
import { DEMO_USER_BRANCHES, DEMO_USERS } from "./users";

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

const TRANSACTIONS: TransactionHistoryItem[] = SALES.map((sale) => {
  const cashier = DEMO_USERS.find((user) => user.username === sale.username);
  const discount = Math.round((sale.subtotal * (sale.pct ?? 0)) / 100) + (sale.itemDiscount ?? 0);
  const total = sale.subtotal - discount;
  // Pelanggan membayar dengan uang pas ke atas kelipatan Rp 50.000.
  const received = sale.method === "CASH" ? Math.ceil(total / 50_000) * 50_000 : null;
  return {
    id: `${sale.code}-0000-4000-8000-000000000000`,
    store_nbr: cashier?.store_nbr ?? 1,
    branch_name: DEMO_USER_BRANCHES.find((branch) => branch.store_nbr === (cashier?.store_nbr ?? 1))?.name ?? null,
    date: todayWib(Date.now() - sale.daysAgo * DAY_MS),
    time: sale.time,
    subtotal_amount: sale.subtotal,
    promo_amount: 0,
    discount_pct: sale.pct ?? 0,
    discount_amount: discount,
    total_amount: total,
    discount_approved_by: discount > 0 ? (APPROVER?.id ?? null) : null,
    discount_approved_by_name: discount > 0 ? (APPROVER?.full_name ?? null) : null,
    payment_method: sale.method,
    cash_received: received,
    change_amount: received == null ? null : received - total,
    cashier_id: cashier?.id ?? null,
    cashier_name: cashier?.full_name ?? null,
    cash_session_id: null,
    client_txn_id: null,
    refunded_amount: 0,
  };
});

const IN_TAB: Record<TransactionHistoryQuery["tab"], (sale: TransactionHistoryItem) => boolean> = {
  all: () => true,
  cash: (sale) => sale.payment_method === "CASH",
  qris: (sale) => sale.payment_method === "QRIS",
  discount: (sale) => sale.discount_amount > 0,
  refund: (sale) => sale.refunded_amount > 0,
};

export function demoHistory(query: TransactionHistoryQuery): TransactionHistoryPage {
  const inDay = TRANSACTIONS.filter((sale) => sale.date === query.day);
  const number = (query.query ?? "").replace(/[\s#-]/g, "").toLowerCase();
  const matching = inDay.filter(
    (sale) =>
      IN_TAB[query.tab](sale) &&
      (query.store_nbr == null || sale.store_nbr === query.store_nbr) &&
      (query.cashier_id == null || sale.cashier_id === query.cashier_id) &&
      sale.id.slice(0, 8).includes(number),
  );
  const count = (tab: TransactionHistoryQuery["tab"]) => inDay.filter(IN_TAB[tab]).length;
  const cashiers = new Map(inDay.map((sale) => [sale.cashier_id ?? "", sale.cashier_name ?? ""]));
  const branches = new Map(inDay.map((sale) => [sale.store_nbr, sale.branch_name ?? ""]));
  return {
    items: matching.slice(query.offset, query.offset + query.limit),
    total: matching.length,
    counts: { all: count("all"), cash: count("cash"), qris: count("qris"), discount: count("discount"), refund: count("refund") },
    summary: {
      count: inDay.length,
      branches: branches.size,
      revenue: inDay.reduce((sum, sale) => sum + sale.total_amount, 0),
      discount: inDay.reduce((sum, sale) => sum + sale.discount_amount, 0),
      refund: 0,
    },
    cashiers: [...cashiers].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, "id")),
    branches: [...branches].map(([store_nbr, name]) => ({ store_nbr, name })).sort((a, b) => a.store_nbr - b.store_nbr),
  };
}

/** Satu barang per contoh, seharga seluruh penjualannya. */
export function demoDetail(id: string): TransactionDetail {
  const index = TRANSACTIONS.findIndex((sale) => sale.id === id);
  const sale = TRANSACTIONS[index];
  const itemDiscount = SALES[index].itemDiscount ?? 0;
  return {
    ...sale,
    printed_name: sale.cashier_name,
    items: [
      {
        id: `demo-item-${index}`,
        product_id: `demo-${index}`,
        product_name: "Fotokopi dan jilid",
        sku: "DEMO-1",
        is_service: true,
        quantity: 1,
        unit_price_at_time: sale.subtotal_amount,
        promo_amount: 0,
        discount_pct: itemDiscount > 0 ? (itemDiscount / sale.subtotal_amount) * 100 : 0,
        discount_amount: itemDiscount,
        transaction_discount_amount: sale.discount_amount - itemDiscount,
        subtotal: sale.total_amount,
        refunded_quantity: 0,
      },
    ],
    refunds: [],
    refund_state: "open",
    refund_until: sale.date,
  };
}
