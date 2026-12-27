/**
 * Ringkasan penjualan POS yang sudah selesai, untuk layar sukses dan struk.
 *
 * Keranjang dikosongkan begitu checkout berhasil, jadi item dan pembayaran
 * disalin saat bayar, lalu digabung dengan transaksi yang dicatat backend:
 * total, harga per baris, tanggal, dan jam semuanya dari server.
 */
import type { CartItem, TransactionDetail, TransactionItemResponse, TransactionResponse } from "../types/pos";
import type { PaymentMethod } from "./pos-payment";

/** Isi keranjang dan pembayaran saat tombol bayar ditekan. */
export interface SaleAtCheckout {
  items: CartItem[];
  method: PaymentMethod;
  /** Uang tunai yang diterima kasir (hanya dipakai untuk CASH). */
  cashReceived: number;
}

export interface CompletedSaleLine {
  name: string;
  quantity: number;
  price: number;
  /** Jumlah × harga, sebelum promo dan diskon. */
  lineTotal: number;
  /** Diskon barang ini yang dicatat server, kalau ada. */
  discount?: { pct: number; amount: number };
}

/** Diskon yang dicatat server. */
export interface CompletedSaleDiscount {
  /** Semua diskon: per barang dan pesanan. */
  amount: number;
  orderPct: number;
  /** Bagian dari diskon pesanan saja. */
  orderAmount: number;
  approvedBy: string | null;
}

export interface CompletedSale {
  transactionId: string;
  /** Total yang dicatat backend. */
  total: number;
  method: PaymentMethod;
  lines: CompletedSaleLine[];
  /** Semua potongan promo yang dicatat server; kosong berarti tanpa promo. */
  promo?: number;
  /** Nomor antrian dan janji selesainya, kalau ada pekerjaan yang ditunggu. */
  queue?: { code: string; customerName: string; customerPhone: string | null; dueAt: string } | null;
  /** Kode struk digital; kosong untuk penjualan lama dan mode demo. */
  receiptCode?: string | null;
  /** Nama petugas untuk struk pembeli, dari server; kosong kalau yang ada hanya username. */
  printedName?: string | null;
  /** null kalau penjualan ini tanpa diskon. */
  discount: CompletedSaleDiscount | null;
  /** Tunai diterima dan kembalian terhadap total tercatat; null untuk non-tunai. */
  cash: { received: number; change: number } | null;
  /** Tanggal dan jam (WIB) yang dicatat server; null di mode demo. */
  recordedAt: { date: string; time: string } | null;
}

/** Yang tercetak di struk. */
export type ReceiptSale = Omit<CompletedSale, "method"> & { method: string };

function linesFromCart(items: CartItem[]): CompletedSaleLine[] {
  return items.map((item) => ({
    name: item.name,
    quantity: item.quantity,
    price: item.price,
    lineTotal: item.price * item.quantity,
  }));
}

function linesFromServer(
  cart: CartItem[],
  recorded: NonNullable<TransactionResponse["items"]>,
): CompletedSaleLine[] {
  const names = new Map<string, string>();
  const cartPosition = new Map<string, number>();
  cart.forEach((item, index) => {
    if (!names.has(item.product_id)) names.set(item.product_id, item.name);
    if (!cartPosition.has(item.product_id)) cartPosition.set(item.product_id, index);
  });

  // Urutan relasi di backend tidak dijamin: ikuti urutan keranjang,
  // id yang tidak dikenal di belakang dengan urutan server.
  const ordered = recorded
    .map((item, serverIndex) => ({ item, serverIndex }))
    .sort((a, b) => {
      const posA = cartPosition.get(a.item.product_id) ?? Number.POSITIVE_INFINITY;
      const posB = cartPosition.get(b.item.product_id) ?? Number.POSITIVE_INFINITY;
      if (posA !== posB) return posA < posB ? -1 : 1;
      return a.serverIndex - b.serverIndex;
    })
    .map(({ item }) => item);
  return recordedLines(ordered, names);
}

function recordedLines(
  items: readonly TransactionItemResponse[],
  names: ReadonlyMap<string, string>,
): CompletedSaleLine[] {
  return items.map((item) => {
    const amount = item.discount_amount ?? 0;
    return {
      name: names.get(item.product_id) ?? item.product_id,
      quantity: item.quantity,
      price: item.unit_price_at_time,
      lineTotal: item.subtotal + (item.promo_amount ?? 0) + amount + (item.transaction_discount_amount ?? 0),
      ...(amount > 0 ? { discount: { pct: item.discount_pct ?? 0, amount } } : {}),
    };
  });
}

type RecordedTransaction = Pick<
  TransactionResponse,
  | "id"
  | "total_amount"
  | "cash_received"
  | "items"
  | "date"
  | "time"
  | "promo_amount"
  | "discount_pct"
  | "discount_amount"
  | "discount_approved_by_name"
  | "queue"
  | "receipt_code"
  | "printed_name"
>;

function recordedDiscount(transaction: RecordedTransaction): CompletedSaleDiscount | null {
  const amount = transaction.discount_amount ?? 0;
  if (amount <= 0) return null;
  return {
    amount,
    orderPct: transaction.discount_pct ?? 0,
    orderAmount: (transaction.items ?? []).reduce((sum, item) => sum + (item.transaction_discount_amount ?? 0), 0),
    approvedBy: transaction.discount_approved_by_name ?? null,
  };
}

function recordedQueue({ queue }: Pick<TransactionResponse, "queue">): CompletedSale["queue"] {
  return queue ? {
        code: queue.code,
        customerName: queue.customer_name,
        customerPhone: queue.customer_phone,
        dueAt: queue.due_at,
      } : null;
}

export function buildCompletedSale(
  sale: SaleAtCheckout,
  transaction: RecordedTransaction,
): CompletedSale {
  const total = transaction.total_amount;
  const recorded = transaction.items;
  // Kiriman ulang menjawab dengan penjualan pertama, jadi angka server yang dipakai.
  const received = transaction.cash_received ?? sale.cashReceived;
  return {
    transactionId: transaction.id,
    total,
    method: sale.method,
    lines: recorded && recorded.length > 0 ? linesFromServer(sale.items, recorded) : linesFromCart(sale.items),
    promo: transaction.promo_amount ?? 0,
    queue: recordedQueue(transaction),
    receiptCode: transaction.receipt_code ?? null,
    printedName: transaction.printed_name ?? null,
    discount: recordedDiscount(transaction),
    cash: sale.method === "CASH" ? { received, change: received - total } : null,
    recordedAt: transaction.date && transaction.time ? { date: transaction.date, time: transaction.time } : null,
  };
}

/** Struk cetak ulang dari `GET /transactions/{id}`: semua angkanya dari server. */
export function completedSaleFromDetail(detail: TransactionDetail): ReceiptSale {
  const names = new Map(detail.items.map((item) => [item.product_id, item.product_name]));
  return {
    transactionId: detail.id,
    total: detail.total_amount,
    method: detail.payment_method,
    lines: recordedLines(detail.items, names).sort((a, b) => a.name.localeCompare(b.name, "id")),
    promo: detail.promo_amount,
    queue: recordedQueue(detail),
    discount: recordedDiscount(detail),
    cash:
      detail.cash_received == null
        ? null
        : { received: detail.cash_received, change: detail.cash_received - detail.total_amount },
    recordedAt: { date: detail.date, time: detail.time },
  };
}

/**
 * Angka terbesar di layar sukses bayar (SPEC 7, Tahap 1R): kembalian untuk
 * tunai, "kurang bayar" kalau uang tunai kurang dari total yang dicatat
 * server, dan total untuk QRIS. Semuanya dihitung dari total server.
 */
export type SaleHeadline =
  | { kind: "change"; amount: number }
  | { kind: "amount_due"; amount: number }
  | { kind: "total"; amount: number };

export function saleHeadline(sale: Pick<CompletedSale, "total" | "cash">): SaleHeadline {
  if (!sale.cash) return { kind: "total", amount: sale.total };
  if (sale.cash.change < 0) return { kind: "amount_due", amount: Math.abs(sale.cash.change) };
  return { kind: "change", amount: sale.cash.change };
}

/**
 * Nomor transaksi yang dipakai di seluruh Ritma: 8 karakter pertama id
 * transaksi tanpa tanda hubung, huruf besar (misalnya "F1DC341A").
 */
export function shortTransactionCode(transactionId: string): string {
  return transactionId.replace(/-/g, "").slice(0, 8).toUpperCase();
}
