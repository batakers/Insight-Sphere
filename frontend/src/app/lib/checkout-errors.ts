/**
 * Terjemahkan error checkout dari backend menjadi jenis pesan untuk kasir.
 *
 * Backend mengirim `detail.code`:
 * - `STOK_TIDAK_CUKUP` (409) — jumlah melebihi stok, dengan `available`/`requested`.
 * - `STOK_CONFLICT` (409) — versi stok di keranjang usang karena transaksi lain.
 * - `PRODUK_TIDAK_TERSEDIA` (400) — produk tidak aktif atau sudah dihapus.
 * - `TRANSAKSI_SUDAH_TERCATAT` (409) — `client_txn_id` ini sudah tercatat untuk
 *   penjualan lain; detail membawa `transaction_id` dan `total_amount` kalau
 *   penjualan itu di cabang yang sama.
 * - `DISKON_BUTUH_PERSETUJUAN` (403) dan `PERSETUJUAN_TIDAK_BERLAKU` (409) — diskon
 *   tanpa kode, atau kodenya sudah terpakai atau lewat 5 menit.
 * - `PERSETUJUAN_TIDAK_COCOK` (409) — barang, jumlah, atau harga berubah setelah disetujui.
 * - `SHIFT_BELUM_DIBUKA` dan `SHIFT_CABANG_LAIN` (409) — kasir belum membuka shift,
 *   atau shift terbukanya ada di cabang lain (SPEC 4.3).
 * - `PROMO_BERUBAH` (409) — promo mulai atau berakhir sejak total ditampilkan (SPEC 4.8).
 * - `UANG_DITERIMA_TIDAK_WAJAR` (400) — uang diterima jauh di atas total, biasanya salah ketik.
 * - `METODE_BAYAR_TIDAK_DIKENAL` (400) — selain tunai dan QRIS (SPEC 4.2).
 *
 * Modul ini sengaja tanpa import supaya bisa dites langsung dengan node:test.
 */

export type CheckoutErrorKind =
  | "insufficient_stock"
  | "stock_conflict"
  | "product_unavailable"
  | "already_recorded"
  | "discount_approval"
  | "discount_mismatch"
  | "promo_changed"
  | "no_shift"
  | "other_branch_shift"
  | "cash_too_high"
  | "payment_method"
  | "unknown";

export const ALREADY_RECORDED_CODE = "TRANSAKSI_SUDAH_TERCATAT";

export interface CheckoutErrorView {
  kind: CheckoutErrorKind;
  params: Record<string, string | number>;
  message: string;
  refreshProducts: boolean;
}

interface CheckoutErrorDetail {
  code?: string;
  message?: string;
  product_id?: string;
  available?: number;
  requested?: number;
  transaction_id?: string;
  total_amount?: number;
}

interface HttpErrorLike {
  status?: number;
  message?: string;
  raw?: { detail?: unknown };
}

function httpStatus(error: unknown): number | undefined {
  if (typeof error !== "object" || error === null) return undefined;
  const status = (error as HttpErrorLike).status;
  return typeof status === "number" ? status : undefined;
}

function structuredDetail(error: unknown): CheckoutErrorDetail | undefined {
  const detail = (error as HttpErrorLike | null)?.raw?.detail;
  if (typeof detail === "object" && detail !== null && !Array.isArray(detail)) {
    return detail as CheckoutErrorDetail;
  }
  return undefined;
}

/** Status dari proxy/gateway saat backend tidak terjangkau (`/api/backend` menjawab 503). */
const BACKEND_UNAVAILABLE_STATUSES = new Set([502, 503, 504]);

/**
 * Mode demo boleh memalsukan transaksi hanya kalau backend tidak terjangkau
 * (tanpa status HTTP, atau 502/503/504 dari proxy). Error yang dijawab backend
 * sendiri (4xx, 500) selalu diteruskan ke kasir.
 */
export function shouldUseDemoCheckoutFallback(error: unknown, demoEnabled: boolean): boolean {
  if (!demoEnabled) return false;
  const status = httpStatus(error);
  return status === undefined || BACKEND_UNAVAILABLE_STATUSES.has(status);
}

/**
 * Pakai ulang `client_txn_id` kalau hasil percobaan sebelumnya tidak pasti
 * (timeout, jaringan, 5xx, 408): transaksi mungkin sudah tercatat, dan id yang
 * sama membuat backend mengembalikan transaksi itu, bukan mencatatnya dua kali.
 * Penolakan 4xx lain pasti tidak tercatat, jadi percobaan berikutnya pakai id baru.
 */
export function shouldReuseClientTxnId(error: unknown): boolean {
  const status = httpStatus(error);
  return status === undefined || status === 408 || status >= 500;
}

/**
 * Jenis hasil bayar yang gagal, untuk menentukan nasib `client_txn_id`
 * (lihat pos-pending-checkout): tidak pasti (id dikirim lagi), sudah tercatat
 * untuk penjualan lain (409 TRANSAKSI_SUDAH_TERCATAT), atau ditolak pasti.
 */
export function classifyCheckoutFailure(error: unknown): {
  outcome: "uncertain" | "already_recorded" | "rejected";
  recorded: { transactionId: string | null; total: number | null } | null;
} {
  const detail = structuredDetail(error);
  if (httpStatus(error) === 409 && detail?.code === ALREADY_RECORDED_CODE) {
    return {
      outcome: "already_recorded",
      recorded: {
        transactionId: typeof detail.transaction_id === "string" ? detail.transaction_id : null,
        total: typeof detail.total_amount === "number" ? detail.total_amount : null,
      },
    };
  }
  return { outcome: shouldReuseClientTxnId(error) ? "uncertain" : "rejected", recorded: null };
}

export function resolveCheckoutError(
  error: unknown,
  productNames: Record<string, string>,
  fallbackProduct: string,
): CheckoutErrorView {
  const status = httpStatus(error);
  const detail = structuredDetail(error);
  const message = detail?.message ?? (error instanceof Error ? error.message : String(error));
  const product = (detail?.product_id && productNames[detail.product_id]) || fallbackProduct;

  if (detail?.code === "STOK_TIDAK_CUKUP") {
    return {
      kind: "insufficient_stock",
      params: { product, available: detail.available ?? 0, requested: detail.requested ?? 0 },
      message,
      refreshProducts: true,
    };
  }
  if (detail?.code === ALREADY_RECORDED_CODE) {
    return { kind: "already_recorded", params: { product }, message, refreshProducts: true };
  }
  if (detail?.code === "STOK_CONFLICT" || (status === 409 && !detail?.code)) {
    return { kind: "stock_conflict", params: { product }, message, refreshProducts: true };
  }
  if (detail?.code === "DISKON_BUTUH_PERSETUJUAN" || detail?.code === "PERSETUJUAN_TIDAK_BERLAKU") {
    return { kind: "discount_approval", params: { product }, message, refreshProducts: false };
  }
  if (detail?.code === "PERSETUJUAN_TIDAK_COCOK") {
    return { kind: "discount_mismatch", params: { product }, message, refreshProducts: true };
  }
  if (detail?.code === "PROMO_BERUBAH") {
    return { kind: "promo_changed", params: {}, message, refreshProducts: true };
  }
  if (detail?.code === "SHIFT_BELUM_DIBUKA") {
    return { kind: "no_shift", params: {}, message, refreshProducts: false };
  }
  if (detail?.code === "SHIFT_CABANG_LAIN") {
    return { kind: "other_branch_shift", params: {}, message, refreshProducts: false };
  }
  if (detail?.code === "UANG_DITERIMA_TIDAK_WAJAR") {
    return { kind: "cash_too_high", params: {}, message, refreshProducts: false };
  }
  if (detail?.code === "METODE_BAYAR_TIDAK_DIKENAL") {
    return { kind: "payment_method", params: {}, message, refreshProducts: false };
  }
  if (detail?.code === "PRODUK_TIDAK_TERSEDIA") {
    return { kind: "product_unavailable", params: { product }, message, refreshProducts: true };
  }
  return { kind: "unknown", params: { message }, message, refreshProducts: false };
}
