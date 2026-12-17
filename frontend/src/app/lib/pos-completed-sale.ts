/**
 * Ringkasan penjualan POS yang sudah selesai, untuk layar sukses dan struk.
 *
 * Keranjang dikosongkan begitu checkout berhasil, jadi item dan pembayaran
 * disalin saat bayar, lalu digabung dengan total yang dicatat backend
 * (harga dari database, bisa berbeda dari keranjang).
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
}

export function buildCompletedSale(
  sale: SaleAtCheckout,
  transaction: Pick<TransactionResponse, "id" | "total_amount">,
): CompletedSale {
  const total = transaction.total_amount;
  return {
    transactionId: transaction.id,
    total,
    method: sale.method,
    lines: sale.items.map((item) => ({
      name: item.name,
      quantity: item.quantity,
      price: item.price,
      lineTotal: item.price * item.quantity,
    })),
    cash: sale.method === "CASH" ? { received: sale.cashReceived, change: sale.cashReceived - total } : null,
  };
}
