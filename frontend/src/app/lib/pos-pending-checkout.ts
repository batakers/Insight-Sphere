/**
 * Bayar yang hasilnya tidak pasti (timeout, jaringan putus, 5xx).
 *
 * Penjualan itu mungkin sudah tercatat, jadi `client_txn_id`-nya dikirim lagi
 * pada Bayar berikutnya sampai server menjawab pasti:
 * - pesanan sama → server mengembalikan penjualan yang tersimpan, atau
 *   mencatatnya kalau yang pertama belum sampai;
 * - pesanan berubah → id lama tetap dikirim dulu. Kalau penjualan lama sudah
 *   tercatat, server menjawab 409 TRANSAKSI_SUDAH_TERCATAT dengan total dan
 *   id-nya, dan kasir memilih "Mulai transaksi baru" (id baru).
 * Catatan "belum jelas" tetap tampil sampai server menjawab, walau pesanan
 * diubah.
 *
 * Id yang tertunda disimpan di localStorage per pengguna dan cabang, dan
 * ditulis sebelum permintaan dikirim, supaya tetap ada setelah halaman dimuat
 * ulang atau kasir masuk lagi. Id dilepas hanya setelah jawaban pasti dari
 * server, atau saat kasir memilih "Mulai transaksi baru".
 *
 * Fungsi murni tanpa import nilai, supaya bisa dites langsung dengan node:test.
 */

export interface SaleLine {
  product_id: string;
  quantity: number;
}

/** Hasil satu percobaan bayar menurut jawaban server. */
export type CheckoutOutcome = "success" | "uncertain" | "already_recorded" | "rejected";

/** Penjualan lain yang sudah tercatat dengan id ini (null di cabang lain). */
export interface RecordedSale {
  transactionId: string | null;
  total: number | null;
}

export interface PendingCheckout {
  clientTxnId: string;
  /** Sidik penjualan pada percobaan pertama yang hasilnya tidak pasti. */
  fingerprint: string;
  /** "unclear": belum ada jawaban pasti; "recorded": id ini sudah dipakai penjualan lain. */
  status: "unclear" | "recorded";
  recorded: RecordedSale | null;
  /** Kapan hasil tidak pasti pertama kali terjadi (ISO 8601). */
  startedAt: string;
}

/** Persen diskon yang dikirim bersama penjualan (lihat pos-discount). */
export interface SaleDiscountPcts {
  orderPct: number;
  itemPcts: Readonly<Record<string, number>>;
}

function discountFingerprint(discount: SaleDiscountPcts | null): string {
  if (!discount) return "";
  const parts = Object.entries(discount.itemPcts)
    .filter(([, pct]) => pct > 0)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([id, pct]) => `${id}:${pct}`);
  if (discount.orderPct > 0) parts.unshift(`${discount.orderPct}`);
  return parts.length > 0 ? `|${parts.join(",")}` : "";
}

/**
 * Sidik penjualan: metode bayar, jumlah per produk, dan persen diskon, sama
 * dengan yang dibandingkan server. Urutan dan pecahan baris tidak berpengaruh.
 */
export function saleFingerprint(
  items: readonly SaleLine[],
  method: string,
  discount: SaleDiscountPcts | null = null,
): string {
  const lines = new Map<string, number>();
  for (const item of items) lines.set(item.product_id, (lines.get(item.product_id) ?? 0) + item.quantity);
  const body = [...lines.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([id, quantity]) => `${id}:${quantity}`)
    .join(",");
  return `${method}|${body}${discountFingerprint(discount)}`;
}

export interface CheckoutAttempt {
  clientTxnId: string;
  fingerprint: string;
  /** Id lama dikirim lagi karena hasil sebelumnya belum pasti. */
  reusesPending: boolean;
  /** Pesanan sama dengan percobaan yang hasilnya belum pasti. */
  sameSale: boolean;
}

/** Id untuk Bayar berikutnya: selama ada hasil yang belum pasti, selalu id lama. */
export function checkoutAttempt(
  pending: PendingCheckout | null,
  fingerprint: string,
  newId: () => string,
): CheckoutAttempt {
  if (!pending) return { clientTxnId: newId(), fingerprint, reusesPending: false, sameSale: true };
  return {
    clientTxnId: pending.clientTxnId,
    fingerprint,
    reusesPending: true,
    sameSale: pending.fingerprint === fingerprint,
  };
}

/** Keadaan id setelah server menjawab percobaan `attempt`. */
export function nextPending(
  pending: PendingCheckout | null,
  attempt: Pick<CheckoutAttempt, "clientTxnId" | "fingerprint">,
  outcome: CheckoutOutcome,
  recorded: RecordedSale | null = null,
  now: Date = new Date(),
): PendingCheckout | null {
  // Tercatat, atau ditolak pasti oleh server (id ini belum dipakai): selesai.
  if (outcome === "success" || outcome === "rejected") return null;
  const fingerprint = pending?.fingerprint ?? attempt.fingerprint;
  const startedAt = pending?.startedAt ?? now.toISOString();
  if (outcome === "uncertain") {
    return { clientTxnId: attempt.clientTxnId, fingerprint, status: "unclear", recorded: null, startedAt };
  }
  return {
    clientTxnId: attempt.clientTxnId,
    fingerprint,
    status: "recorded",
    recorded: recorded ?? { transactionId: null, total: null },
    startedAt,
  };
}

/**
 * Yang disimpan sebelum permintaan dikirim: kalau halaman dimuat ulang
 * sebelum server menjawab, hasilnya dianggap belum jelas. Yang sudah tertunda
 * tidak diganti.
 */
export function pendingBeforeSend(
  pending: PendingCheckout | null,
  attempt: Pick<CheckoutAttempt, "clientTxnId" | "fingerprint">,
  now: Date = new Date(),
): PendingCheckout {
  return (
    pending ?? {
      clientTxnId: attempt.clientTxnId,
      fingerprint: attempt.fingerprint,
      status: "unclear",
      recorded: null,
      startedAt: now.toISOString(),
    }
  );
}

/* -------------------------------------------------------------------------
 * Penyimpanan di perangkat
 * -----------------------------------------------------------------------*/

const STORAGE_PREFIX = "pos_pending_checkout_v1";

/** Kunci localStorage per pengguna dan cabang, supaya tidak terbawa ke sesi orang lain. */
export function pendingStorageKey(userId: string, storeNbr: number | null): string {
  return `${STORAGE_PREFIX}:${userId}:${storeNbr ?? "none"}`;
}

export function serializePending(pending: PendingCheckout): string {
  return JSON.stringify(pending);
}

function isRecordedSale(value: unknown): value is RecordedSale {
  if (typeof value !== "object" || value === null) return false;
  const { transactionId, total } = value as Record<string, unknown>;
  return (
    (transactionId === null || typeof transactionId === "string") &&
    (total === null || (typeof total === "number" && Number.isFinite(total)))
  );
}

/** Isi localStorage yang rusak atau tidak dikenal dianggap tidak ada (null). */
export function parseStoredPending(raw: string | null): PendingCheckout | null {
  if (!raw) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const { clientTxnId, fingerprint, status, recorded, startedAt } = value as Record<string, unknown>;
  if (typeof clientTxnId !== "string" || !clientTxnId) return null;
  if (typeof fingerprint !== "string") return null;
  if (typeof startedAt !== "string" || Number.isNaN(Date.parse(startedAt))) return null;
  if (status === "unclear") {
    return { clientTxnId, fingerprint, status, recorded: null, startedAt };
  }
  if (status === "recorded" && isRecordedSale(recorded)) {
    return {
      clientTxnId,
      fingerprint,
      status,
      recorded: { transactionId: recorded.transactionId, total: recorded.total },
      startedAt,
    };
  }
  return null;
}

export type PendingNotice =
  | { kind: "unclear"; changed: boolean; startedAt: string }
  | { kind: "recorded"; total: number | null; transactionId: string | null };

/** Catatan di dekat tombol Bayar, atau null kalau tidak ada yang tertunda. */
export function pendingNotice(pending: PendingCheckout | null, currentFingerprint: string): PendingNotice | null {
  if (!pending) return null;
  if (pending.status === "recorded") {
    return {
      kind: "recorded",
      total: pending.recorded?.total ?? null,
      transactionId: pending.recorded?.transactionId ?? null,
    };
  }
  return { kind: "unclear", changed: pending.fingerprint !== currentFingerprint, startedAt: pending.startedAt };
}
