import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuth } from "../context/AuthContext";
import { useTranslation } from "@/app/i18n";
import { formatRupiah } from "@/app/lib/format";
import { isDemoDataEnabled } from "@/app/lib/demo-mode";
import {
  resolveCheckoutError,
  shouldReuseClientTxnId,
  shouldUseDemoCheckoutFallback,
} from "@/app/lib/checkout-errors";
import { cartSubtotal, hasTotalDrift } from "@/app/lib/cart-sync";
import { transactionService } from "../services/transactionService";
import { CartItem, StoreTransactionCreate, TransactionResponse } from "../types/pos";
import { inventoryStore } from "../stores/inventoryStore";

/**
 * Hook untuk menangani proses Checkout (Pembayaran).
 * 
 * Sesuai [HARDENED] plan:
 * 1. Mengelola state loading dan sukses transaksi.
 * 2. Mengubah format Keranjang (CartItem) menjadi format API (TransactionCreate).
 * 3. Menampilkan pesan berbeda untuk stok tidak cukup, version conflict
 *    (Optimistic Locking), dan produk tidak tersedia, lalu memuat ulang produk POS.
 * Harga dan total final dihitung backend dari tabel produk.
 * `client_txn_id` dipakai ulang kalau hasil percobaan sebelumnya tidak pasti
 * (timeout/5xx), supaya retry tidak mencatat penjualan dua kali.
 */
export function useCheckout() {
  const { user } = useAuth();
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [lastTransaction, setLastTransaction] = useState<TransactionResponse | null>(null);
  const pendingTxnId = useRef<string | null>(null);

  // Stok dan versi berubah setelah checkout; muat ulang supaya keranjang berikutnya memakai versi terbaru.
  const refreshPosProducts = () => queryClient.invalidateQueries({ queryKey: ["pos", "products"] });

  /**
   * Eksekusi proses bayar.
   */
  const processCheckout = async (
    items: CartItem[],
    paymentMethod: "CASH" | "QRIS",
    clearCart: () => void
  ) => {
    if (items.length === 0) return;
    if (!user?.storeNbr) {
        toast.error("Error Cabang", { description: "User tidak terdaftar di cabang manapun." });
        return;
    }

    setIsSubmitting(true);
    
    try {
      // 1. Prepare Payload
      const now = new Date();
      const clientTxnId = pendingTxnId.current ?? crypto.randomUUID();
      pendingTxnId.current = clientTxnId;
      const payload: StoreTransactionCreate = {
        // Kita kirim store_nbr karena frontend biasanya punya ini dari Auth.
        // Backend akan menangani resolusi ke branch_id (UUID).
        store_nbr: user.storeNbr, 
        date: now.toISOString().split("T")[0],
        time: now.toTimeString().split(" ")[0],
        payment_method: paymentMethod,
        cashier_id: user.id,
        client_txn_id: clientTxnId,
        items: items.map((i) => ({
          product_id: i.product_id,
          quantity: i.quantity,
          unit_price_at_time: i.price,
          version_at_transaction: i.version_at_add,
        })),
      };

      // 2. Submit Transaction. Mode demo tanpa backend memakai transaksi tiruan;
      //    error dari backend (mis. 409 stok) selalu diteruskan ke kasir.
      let result: TransactionResponse;
      try {
        result = await transactionService.createTransaction(payload);
      } catch (error) {
        if (!shouldUseDemoCheckoutFallback(error, isDemoDataEnabled())) throw error;
        result = {
          id: payload.client_txn_id,
          total_amount: items.reduce((s, i) => s + i.price * i.quantity, 0),
          _mock: true,
        };
      }

      // 3. Handle Success
      pendingTxnId.current = null;
      setLastTransaction(result);
      toast.success("Transaksi Berhasil!", {
        description: `Total: ${formatRupiah(result.total_amount)}`,
      });
      if (!result._mock && hasTotalDrift(result.total_amount, items)) {
        toast.warning(t("pos.checkout.total_changed.title"), {
          description: t("pos.checkout.total_changed.desc", {
            recorded: formatRupiah(result.total_amount),
            cart: formatRupiah(cartSubtotal(items)),
          }),
        });
      }
      
      // 4. Deduct inventory stock
      inventoryStore.deductStock(
        result.id,
        items.map(i => ({ sku: i.sku, name: i.name, qty: i.quantity, price: i.price }))
      );

      // 5. Cleanup
      clearCart();
      void refreshPosProducts();
      return { success: true, data: result };

    } catch (error) {
      if (!shouldReuseClientTxnId(error)) pendingTxnId.current = null;
      const productNames = Object.fromEntries(items.map((i) => [i.product_id, i.name]));
      const view = resolveCheckoutError(error, productNames, t("pos.checkout.error.this_product"));
      toast.error(t(`pos.checkout.error.${view.kind}.title`), {
        description: t(`pos.checkout.error.${view.kind}.desc`, view.params),
      });
      if (view.refreshProducts) void refreshPosProducts();
      return { success: false, error: view.message };
    } finally {
      setIsSubmitting(false);
    }
  };

  return {
    processCheckout,
    isSubmitting,
    lastTransaction,
  };
}
