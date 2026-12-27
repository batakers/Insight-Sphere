import type { QueueRequest, QueueTicket } from "../lib/queue-client";

/**
 * POS Domain Types — InsightSphere.
 * 
 * Mendefinisikan kontrak data antara frontend Kasir dan backend Sales/Inventory.
 */

/**
 * Representasi Produk di sisi Kasir.
 * Menggabungkan data Katalog dan data Stok (Inventory).
 */
export interface Product {
  id: string;
  sku: string;
  /** Barcode kemasan; kosong kalau belum diisi. */
  barcode?: string | null;
  name: string;
  category: string;
  family: string;
  unit: string;
  base_price: number;
  image_url?: string;
  current_stock: number;
  /** Stok minimum cabang; di atas 0 dan sampai batas ini berarti kritis (SPEC 4.11). */
  min_stock?: number;
  version: number; // Optimistic Locking
  is_service?: boolean;   // Flag untuk service item (layanan fotokopi, print, dll)
  /** Harga layanan menurut jumlah, dari yang terkecil; baris pertama harga biasa (SPEC 4.8). */
  tiers?: PriceTier[];
  /** Layanan ini biasanya ditunggu, dan lama kerjanya dalam menit (SPEC 4.8). */
  waiting?: boolean;
  work_minutes?: number | null;
  min_qty?: number;       // Minimum order qty (e.g. 5 untuk Cetak Foto)
  custom_price?: boolean; // Kasir menentukan harga saat transaksi (Print HQ, Jasa Edit)
  price_hint?: string;    // Panduan harga untuk custom_price (e.g. "Rp 3.000 – 5.000")
}

export interface PriceTier {
  min_quantity: number;
  price: number;
}

export interface CartPromo {
  id: string;
  name: string;
  /** Potongan per satuan, dalam rupiah. */
  unit: number;
}

/**
 * Item yang sedang ada di dalam Keranjang Belanja.
 */
export interface CartItem {
  product_id: string;
  sku: string;
  name: string;
  price: number;
  quantity: number;
  unit: string;
  image_url?: string;
  version_at_add: number;
  is_service?: boolean;   // Flag service item
  tiers?: PriceTier[];    // Dari Product; `price` mengikuti jumlahnya
  /** Pelanggan menunggu pekerjaan ini, jadi masuk antrian; kasir bisa mengubahnya. */
  waiting?: boolean;
  work_minutes?: number | null;
  /** Promo yang berlaku sekarang; dihitung saat tampil, tidak ikut disimpan (lib/promo-view.ts). */
  promo?: CartPromo;
  min_qty?: number;       // Carried from Product — enforced in cart
  custom_price?: boolean; // Kasir bisa edit harga langsung di cart
  /** Jumlah saat ditahan, kalau dipotong ke stok saat dipulihkan (catatan di baris). */
  held_quantity?: number;
}

/**
 * Payload untuk membuat transaksi baru (POST /sales/transactions).
 */
export interface TransactionCreate {
  date?: string; // Format: YYYY-MM-DD. Opsional: server menetapkan (WIB) untuk checkout biasa.
  time?: string; // Format: HH:mm:ss. Opsional: server menetapkan (WIB) untuk checkout biasa.
  payment_method: "CASH" | "QRIS";
  cashier_id?: string;
  client_txn_id?: string; // Untuk Idempotency/Offline Sync
  discount_pct?: number; // Persen diskon pesanan; server yang menghitung nilainya
  cash_received?: number; // Uang tunai dari pelanggan; tidak dikirim untuk QRIS
  discount_approval_code?: string; // Dari POST /transactions/discount-approvals, wajib untuk kasir
  promo_amount?: number; // Potongan promo di layar; server menahan penjualan kalau hitungannya beda
  queue?: QueueRequest; // Wajib kalau ada `items[].queued`
  items: TransactionItemCreate[];
}

export interface StoreTransactionCreate extends TransactionCreate {
  store_nbr: number;
  cashier_id: string;
  client_txn_id: string;
}

export interface TransactionItemCreate {
  product_id: string;
  quantity: number;
  unit_price_at_time: number;
  version_at_transaction: number; // Untuk validation Optimistic Locking di backend
  discount_pct?: number; // Persen diskon barang ini
  queued?: boolean; // Layanan yang ditunggu
}

/** Permintaan persetujuan diskon (POST /transactions/discount-approvals): seluruh isi keranjang. */
export interface DiscountApprovalRequest {
  username: string;
  pin: string;
  store_nbr: number | null;
  discount_pct: number;
  items: { product_id: string; quantity: number; discount_pct: number }[];
}

export interface DiscountApprovalResponse {
  approval_code: string;
  expires_at: string;
  expires_in_seconds: number;
  approved_by: { id: string; name: string; role: string };
  subtotal_amount: number;
  promo_amount: number;
  discount_pct: number;
  discount_amount: number;
  total_amount: number;
  items: TransactionItemResponse[];
}

export interface TransactionItemResponse {
  product_id: string;
  quantity: number;
  unit_price_at_time: number;
  discount_pct?: number;
  promo_amount?: number; // Potongan promo baris ini
  discount_amount?: number; // Diskon barang ini
  transaction_discount_amount?: number; // Bagian barang ini dari diskon pesanan
  subtotal: number; // Yang dibayar, setelah kedua diskon
}

export interface TransactionResponse {
  id: string;
  date?: string | null;        // "YYYY-MM-DD"
  time?: string | null;        // "HH:mm:ss"
  subtotal_amount?: number; // Sebelum promo dan diskon
  promo_amount?: number; // Semua potongan promo
  discount_pct?: number; // Persen diskon pesanan
  discount_amount?: number; // Semua diskon: per barang + pesanan
  discount_approved_by_name?: string | null;
  total_amount: number; // Yang dibayar
  payment_method?: string | null;
  cash_received?: number | null; // null: QRIS, atau uangnya tidak tercatat
  change_amount?: number | null; // Minus: kurang bayar
  cashier_id?: string | null;
  cash_session_id?: string | null;
  client_txn_id?: string | null;
  items?: TransactionItemResponse[]; // Barang yang tercatat (harga server)
  _mock?: boolean;
  queue?: QueueTicket | null; // Nomor antrian, kalau ada yang ditunggu
  receipt_code?: string | null; // Kode tautan struk digital
  printed_name?: string | null; // Nama petugas untuk struk; kosong kalau yang ada hanya username
}

/** Satu baris `GET /transactions/history`. */
export interface TransactionHistoryItem {
  id: string;
  store_nbr: number;
  branch_name: string | null;
  date: string; // "YYYY-MM-DD" (WIB)
  time: string; // "HH:mm:ss" (WIB)
  subtotal_amount: number; // Sebelum promo dan diskon
  promo_amount: number; // Semua potongan promo
  discount_pct: number; // Persen diskon pesanan
  discount_amount: number; // Semua diskon: per barang + pesanan
  total_amount: number; // Yang dibayar
  discount_approved_by: string | null;
  discount_approved_by_name: string | null;
  payment_method: string;
  cash_received: number | null; // null: QRIS, atau uangnya tidak tercatat
  change_amount: number | null; // Minus: kurang bayar
  cashier_id: string | null;
  cashier_name: string | null;
  cash_session_id: string | null;
  client_txn_id: string | null;
  /** Nomor antrian, kalau ada pekerjaan yang ditunggu. */
  queue_code?: string | null;
  refunded_amount: number; // Semua refund penjualan ini, di hari apa pun
}

/** One row of the history. Its money is null while the drawer it went into is not counted yet (SPEC 4.3). */
export interface TransactionHistoryRow
  extends Omit<
    TransactionHistoryItem,
    "subtotal_amount" | "promo_amount" | "discount_amount" | "total_amount" | "refunded_amount"
  > {
  subtotal_amount: number | null;
  promo_amount: number | null;
  discount_amount: number | null;
  total_amount: number | null;
  refunded_amount: number | null;
}

/**
 * `GET /transactions/history`: satu halaman. `total` mengikuti semua filter; `counts` dan
 * `summary` untuk seluruh hari (atau shift) itu.
 */
export interface TransactionHistoryPage {
  items: TransactionHistoryRow[];
  /** The signed-in cashier's drawer is not counted yet, so the money below is null. */
  amounts_hidden?: boolean;
  total: number;
  counts: { all: number; cash: number; qris: number; discount: number; refund: number };
  summary: {
    count: number;
    branches: number;
    revenue: number | null;
    discount: number | null;
    refund: number | null;
  };
  cashiers: { id: string; name: string }[];
  branches: { store_nbr: number; name: string }[];
}

export interface TransactionDetailItem extends Required<TransactionItemResponse> {
  id: string;
  product_name: string;
  sku: string;
  is_service: boolean;
  refunded_quantity: number;
}

/** `GET /transactions/{id}` dan `GET /transactions/by-number/{nomor}`. */
export interface TransactionDetail extends TransactionHistoryItem {
  items: TransactionDetailItem[];
  refunds: RefundResponse[];
  refund_state: "open" | "expired" | "done";
  queue?: QueueTicket | null;
  receipt_code?: string | null;
  printed_name: string | null;
  refund_until: string; // "YYYY-MM-DD" (WIB)
}

export type RefundReason = "damaged" | "wrong_item" | "changed_mind" | "other";

/** `POST /transactions/{id}/refunds`. Selain admin dan pemilik wajib membawa username dan PIN atasan. */
export interface RefundRequest {
  items: { item_id: string; quantity: number; damaged: boolean }[];
  reason: RefundReason;
  note: string | null;
  total_amount: number;
  client_refund_id: string;
  username?: string;
  pin?: string;
}

export interface RefundResponse {
  id: string;
  date: string; // "YYYY-MM-DD" (WIB)
  time: string; // "HH:mm:ss" (WIB)
  total_amount: number;
  payment_method: string;
  reason: RefundReason;
  note: string | null;
  processed_by_name: string | null;
  printed_name: string | null;
  approved_by_name: string | null;
  items: { product_name: string; sku: string; quantity: number; amount: number; damaged: boolean }[];
}

/**
 * Ringkasan Kalkulasi Keranjang.
 */
export interface CartSummary {
  subtotal: number;
  promo: number; // Total potongan promo
  discount: number; // Total diskon (item + transaksi)
  tax: number;
  total: number;
  itemCount: number;
}
