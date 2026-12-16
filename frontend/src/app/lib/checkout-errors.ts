/**
 * Terjemahkan error checkout dari backend menjadi jenis pesan untuk kasir.
 *
 * Backend mengirim `detail.code`:
 * - `STOK_TIDAK_CUKUP` (409) — jumlah melebihi stok, dengan `available`/`requested`.
 * - `STOK_CONFLICT` (409) — versi stok di keranjang usang karena transaksi lain.
 * - `PRODUK_TIDAK_TERSEDIA` (400) — produk tidak aktif atau sudah dihapus.
 *
 * Modul ini sengaja tanpa import supaya bisa dites langsung dengan node:test.
 */

export type CheckoutErrorKind = "insufficient_stock" | "stock_conflict" | "product_unavailable" | "unknown";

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

/**
 * Mode demo boleh memalsukan transaksi hanya kalau backend tidak terjangkau
 * (tidak ada status HTTP). Error dari backend selalu diteruskan ke kasir.
 */
export function shouldUseDemoCheckoutFallback(error: unknown, demoEnabled: boolean): boolean {
  return demoEnabled && httpStatus(error) === undefined;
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
  if (detail?.code === "STOK_CONFLICT" || (status === 409 && !detail?.code)) {
    return { kind: "stock_conflict", params: { product }, message, refreshProducts: true };
  }
  if (detail?.code === "PRODUK_TIDAK_TERSEDIA") {
    return { kind: "product_unavailable", params: { product }, message, refreshProducts: true };
  }
  return { kind: "unknown", params: { message }, message, refreshProducts: false };
}
