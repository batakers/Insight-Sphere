import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuth } from "../context/AuthContext";
import { useTranslation } from "@/app/i18n";
import { formatRupiah } from "@/app/lib/format";
import { isDemoDataEnabled } from "@/app/lib/demo-mode";
import {
  classifyCheckoutFailure,
  resolveCheckoutError,
  shouldUseDemoCheckoutFallback,
  type CheckoutErrorKind,
} from "@/app/lib/checkout-errors";
import { cartSubtotal, hasTotalDrift } from "@/app/lib/cart-sync";
import { withDiscountFields, type AppliedDiscount } from "@/app/lib/pos-discount";
import type { PaymentMethod } from "@/app/lib/pos-payment";
import { isQueued } from "@/app/lib/antrian-view";
import type { QueueRequest } from "@/app/lib/queue-client";
import {
  checkoutAttempt,
  nextPending,
  parseStoredPending,
  pendingBeforeSend,
  pendingStorageKey,
  saleFingerprint,
  serializePending,
  type CheckoutOutcome,
  type PendingCheckout,
} from "@/app/lib/pos-pending-checkout";
import { transactionService } from "../services/transactionService";
import { CartItem, TransactionResponse } from "../types/pos";
import { inventoryStore } from "../stores/inventoryStore";

/** Pesan gagal bayar untuk ditampilkan sekali, di dekat tombol Bayar. */
export interface CheckoutFailure {
  title: string;
  description: string;
}

export type CheckoutResult =
  | { success: true; data: TransactionResponse }
  | {
      success: false;
      error: string;
      kind: CheckoutErrorKind | "no_branch";
      failure: CheckoutFailure;
      /** "uncertain" dan "already_recorded" ditampilkan lewat `pending`, bukan sebagai pesan gagal. */
      outcome: Exclude<CheckoutOutcome, "success">;
    };

/**
 * Hook untuk menangani proses Checkout (Pembayaran).
 *
 * 1. Mengelola state loading transaksi.
 * 2. Mengubah format Keranjang (CartItem) menjadi format API (TransactionCreate).
 *    Metode bayar hanya Tunai atau QRIS (SPEC 4.2).
 * 3. Menerjemahkan stok tidak cukup, version conflict (Optimistic Locking),
 *    dan produk tidak tersedia menjadi pesan untuk kasir, lalu memuat ulang
 *    produk POS. Pesan itu dikembalikan ke Kasir dan tampil sekali di dekat
 *    tombol Bayar, bukan sebagai toast. Sukses ditampilkan layar sukses bayar.
 * Harga dan total final dihitung backend dari tabel produk. Diskon dikirim
 * sebagai persen dengan kode persetujuannya; nilainya juga dihitung backend.
 * `client_txn_id` dipakai ulang selama hasil percobaan sebelumnya tidak pasti
 * (timeout/5xx), supaya retry tidak mencatat penjualan dua kali. Kalau
 * pesanan sudah berubah dan penjualan lama ternyata tercatat, server menjawab
 * 409 dan `pending` menyimpan total serta id-nya (lihat pos-pending-checkout).
 *
 * `pending` disimpan di localStorage per pengguna dan cabang, dan ditulis
 * sebelum permintaan dikirim. Setelah muat ulang atau masuk lagi, id dan
 * catatannya kembali, jadi Bayar berikutnya tetap memakai id yang sama.
 */
function readStoredPending(key: string): PendingCheckout | null {
  if (typeof window === "undefined") return null;
  try {
    return parseStoredPending(window.localStorage.getItem(key));
  } catch {
    return null;
  }
}

/** Tulis atau hapus id tertunda di perangkat; kalau penyimpanan diblokir, tetap di memori saja. */
function writeStoredPending(key: string | null, next: PendingCheckout | null): void {
  if (!key || typeof window === "undefined") return;
  try {
    if (next) window.localStorage.setItem(key, serializePending(next));
    else window.localStorage.removeItem(key);
  } catch {
    // Penyimpanan penuh atau diblokir browser.
  }
}

export function useCheckout(storeNbr: number | null) {
  const { user } = useAuth();
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [lastTransaction, setLastTransaction] = useState<TransactionResponse | null>(null);
  const storageKey = user ? pendingStorageKey(user.id, storeNbr) : null;
  const [stored, setStored] = useState<{ key: string | null; pending: PendingCheckout | null }>({
    key: null,
    pending: null,
  });
  // Pengguna atau cabang berganti, termasuk setelah muat ulang (sesi dipulihkan):
  // ambil id tertunda milik pengguna dan cabang ini. State disesuaikan saat render.
  let current = stored;
  if (stored.key !== storageKey) {
    current = { key: storageKey, pending: storageKey ? readStoredPending(storageKey) : null };
    setStored(current);
  }
  const pending = current.pending;

  const savePending = (next: PendingCheckout | null) => {
    setStored({ key: storageKey, pending: next });
    writeStoredPending(storageKey, next);
  };

  // Stok dan versi berubah setelah checkout; muat ulang supaya keranjang berikutnya memakai versi terbaru.
  const refreshPosProducts = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["pos", "products"] }),
      queryClient.invalidateQueries({ queryKey: ["services"] }),
      queryClient.invalidateQueries({ queryKey: ["promos"] }),
      queryClient.invalidateQueries({ queryKey: ["queue"] }),
    ]);

  /**
   * Eksekusi proses bayar.
   */
  const processCheckout = async (
    items: CartItem[],
    paymentMethod: PaymentMethod,
    clearCart: () => void,
    discount: AppliedDiscount | null = null,
    /** Uang tunai dari pelanggan; null untuk QRIS. */
    cashReceived: number | null = null,
    /** Potongan promo di layar; null kalau daftar promonya belum dimuat. */
    promoAmount: number | null = null,
    /** Data pelanggan kalau ada pekerjaan yang ditunggu. */
    queue: QueueRequest | null = null,
  ): Promise<CheckoutResult | undefined> => {
    if (items.length === 0) return undefined;
    if (!user || storeNbr == null) {
      return {
        success: false,
        error: "no_branch",
        kind: "no_branch",
        outcome: "rejected",
        failure: { title: t("kasir.error.no_branch.title"), description: t("kasir.error.no_branch.desc") },
      };
    }

    setIsSubmitting(true);
    const reductions = (discount?.amount ?? 0) + (promoAmount ?? 0);
    // Selama hasil sebelumnya belum pasti, id lama dikirim lagi (pesanan sama atau tidak).
    const fingerprint = saleFingerprint(items, paymentMethod, discount?.pcts);
    const attempt = checkoutAttempt(pending, fingerprint, () => crypto.randomUUID());
    // Ditulis sebelum dikirim: kalau halaman dimuat ulang sebelum server menjawab,
    // hasilnya dianggap belum jelas dan id ini dipakai lagi.
    writeStoredPending(storageKey, pendingBeforeSend(pending, attempt));

    try {
      // 1. Prepare Payload
      const payload = withDiscountFields({
        // Cabang shift yang terbuka; server menolak cabang lain (SPEC 4.3).
        store_nbr: storeNbr,
        payment_method: paymentMethod,
        ...(cashReceived == null ? {} : { cash_received: cashReceived }),
        ...(promoAmount == null ? {} : { promo_amount: promoAmount }),
        ...(queue == null ? {} : { queue: queue }),
        cashier_id: user.id,
        client_txn_id: attempt.clientTxnId,
        items: items.map((i) => ({
          product_id: i.product_id,
          quantity: i.quantity,
          unit_price_at_time: i.price,
          version_at_transaction: i.version_at_add,
          ...(queue != null && isQueued(i) ? { queued: true } : {}),
        })),
      }, discount);

      // 2. Submit Transaction. Mode demo tanpa backend memakai transaksi tiruan;
      //    error dari backend (mis. 409 stok) selalu diteruskan ke kasir.
      let result: TransactionResponse;
      try {
        result = await transactionService.createTransaction(payload);
      } catch (error) {
        if (!shouldUseDemoCheckoutFallback(error, isDemoDataEnabled())) throw error;
        result = {
          id: attempt.clientTxnId,
          total_amount: cartSubtotal(items) - reductions,
          _mock: true,
        };
      }

      // 3. Handle Success (layar sukses bayar menampilkan hasilnya)
      savePending(nextPending(pending, attempt, "success"));
      setLastTransaction(result);
      if (!result._mock && hasTotalDrift(result.total_amount, items, reductions)) {
        toast.warning(t("pos.checkout.total_changed.title"), {
          description: t("pos.checkout.total_changed.desc", {
            recorded: formatRupiah(result.total_amount),
            cart: formatRupiah(cartSubtotal(items) - reductions),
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
      const { outcome, recorded } = classifyCheckoutFailure(error);
      savePending(nextPending(pending, attempt, outcome, recorded));
      const productNames = Object.fromEntries(items.map((i) => [i.product_id, i.name]));
      const view = resolveCheckoutError(error, productNames, t("pos.checkout.error.this_product"));
      if (view.refreshProducts) void refreshPosProducts();
      return {
        success: false,
        error: view.message,
        kind: view.kind,
        outcome,
        failure: {
          title: t(`pos.checkout.error.${view.kind}.title`),
          description: t(`pos.checkout.error.${view.kind}.desc`, view.params),
        },
      };
    } finally {
      setIsSubmitting(false);
    }
  };

  /** "Mulai transaksi baru" setelah 409: lepaskan id lama, Bayar berikutnya memakai id baru. */
  const startNewTransaction = () => savePending(null);

  return {
    processCheckout,
    isSubmitting,
    lastTransaction,
    /** Hasil bayar yang belum pasti atau id yang sudah tercatat untuk penjualan lain. */
    pending,
    startNewTransaction,
  };
}
