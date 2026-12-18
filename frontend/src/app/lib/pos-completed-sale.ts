/**
 * Ringkasan penjualan POS yang sudah selesai, untuk layar sukses dan struk.
 *
 * Keranjang dikosongkan begitu checkout berhasil, jadi item dan pembayaran
 * disalin saat bayar, lalu digabung dengan transaksi yang dicatat backend:
 * total, harga per baris, tanggal, dan jam semuanya dari server.
 */
import type { CartItem, TransactionResponse } from "../types/pos";

export type PaymentChoice = "CASH" | "QRIS" | "SPLIT";

/** Isi keranjang dan pembayaran saat tombol bayar ditekan. */
export interface SaleAtCheckout {
  items: CartItem[];
  method: PaymentChoice;
  /** Uang tunai yang diterima kasir (hanya dipakai untuk CASH). */
  cashReceived: number;
}

export interface CompletedSaleLine {
  name: string;
  quantity: number;
  price: number;
  lineTotal: number;
}

export interface CompletedSale {
  transactionId: string;
  /** Total yang dicatat backend. */
  total: number;
  method: PaymentChoice;
  lines: CompletedSaleLine[];
  /** Tunai diterima dan kembalian terhadap total tercatat; null untuk non-tunai. */
  cash: { received: number; change: number } | null;
  /** Tanggal dan jam (WIB) yang dicatat server; null di mode demo. */
  recordedAt: { date: string; time: string } | null;
}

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
  return recorded
    .map((item, serverIndex) => ({ item, serverIndex }))
    .sort((a, b) => {
      const posA = cartPosition.get(a.item.product_id) ?? Number.POSITIVE_INFINITY;
      const posB = cartPosition.get(b.item.product_id) ?? Number.POSITIVE_INFINITY;
      if (posA !== posB) return posA < posB ? -1 : 1;
      return a.serverIndex - b.serverIndex;
    })
    .map(({ item }) => ({
      name: names.get(item.product_id) ?? item.product_id,
      quantity: item.quantity,
      price: item.unit_price_at_time,
      lineTotal: item.subtotal,
    }));
}

export function buildCompletedSale(
  sale: SaleAtCheckout,
  transaction: Pick<TransactionResponse, "id" | "total_amount" | "items" | "date" | "time">,
): CompletedSale {
  const total = transaction.total_amount;
  const recorded = transaction.items;
  return {
    transactionId: transaction.id,
    total,
    method: sale.method,
    lines: recorded && recorded.length > 0 ? linesFromServer(sale.items, recorded) : linesFromCart(sale.items),
    cash: sale.method === "CASH" ? { received: sale.cashReceived, change: sale.cashReceived - total } : null,
    recordedAt: transaction.date && transaction.time ? { date: transaction.date, time: transaction.time } : null,
  };
}
