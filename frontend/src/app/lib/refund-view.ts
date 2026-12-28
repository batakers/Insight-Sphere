/**
 * Refund (SPEC 4.4): isian, nilai, dan arti jawaban server.
 *
 * Nilainya dihitung sama dengan `refund_amount` di
 * `backend/domains/sales/pricing.py`. Totalnya ikut dikirim, jadi server menolak
 * kalau angkanya berbeda dari yang dilihat atasan.
 *
 * Fungsi murni tanpa import nilai, supaya bisa dites langsung dengan node:test.
 */
import type { RefundReason, RefundRequest, TransactionDetail } from "../types/pos";

export const REFUND_REASONS: readonly RefundReason[] = ["damaged", "wrong_item", "changed_mind", "other"];
export const MAX_REFUND_NOTE = 200;

/** Baris yang masih bisa di-refund. */
export interface RefundLine {
  id: string;
  name: string;
  /** Yang dibeli dan yang sudah pernah kembali. */
  quantity: number;
  refunded: number;
  left: number;
  /** Uang yang dibayar untuk seluruh baris, setelah diskon. */
  subtotal: number;
  /** Layanan tidak punya stok, jadi tidak ada tanda rusak. */
  isService: boolean;
}

export interface RefundDraft {
  quantities: Record<string, number>;
  /** Hanya yang diubah sendiri; sisanya mengikuti alasan (lihat `isDamaged`). */
  damaged: Record<string, boolean>;
  reason: RefundReason | null;
  note: string;
}

const COLLATOR = new Intl.Collator("id", { sensitivity: "base" });

export function refundLines(detail: Pick<TransactionDetail, "items">): RefundLine[] {
  return detail.items
    .map((item) => ({
      id: item.id,
      name: item.product_name,
      quantity: item.quantity,
      refunded: item.refunded_quantity,
      left: item.quantity - item.refunded_quantity,
      subtotal: Math.round(item.subtotal),
      isService: item.is_service,
    }))
    .filter((line) => line.left > 0)
    .sort((a, b) => COLLATOR.compare(a.name, b.name));
}

/** Satu barang yang tersisa langsung terpilih, karena tidak ada pilihan lain. */
export function emptyRefund(lines: readonly RefundLine[]): RefundDraft {
  const only = lines.length === 1 && lines[0].left === 1 ? { [lines[0].id]: 1 } : {};
  return { quantities: only, damaged: {}, reason: null, note: "" };
}

/** Selisih kumulatif, jadi refund sedikit demi sedikit tepat sama dengan yang dibayar. */
export function refundAmount(line: Pick<RefundLine, "subtotal" | "quantity" | "refunded">, returned: number): number {
  // Pembulatan setengah ke atas dengan bilangan bulat, sama seperti ROUND_HALF_UP di server.
  const paidFor = (count: number) => Math.floor((2 * line.subtotal * count + line.quantity) / (2 * line.quantity));
  return paidFor(line.refunded + returned) - paidFor(line.refunded);
}

/** Barang dianggap rusak kalau alasannya rusak, kecuali tandanya diubah sendiri. */
export function isDamaged(draft: RefundDraft, id: string): boolean {
  return draft.damaged[id] ?? draft.reason === "damaged";
}

function chosen(lines: readonly RefundLine[], draft: RefundDraft): RefundLine[] {
  return lines.filter((line) => (draft.quantities[line.id] ?? 0) > 0);
}

export function refundTotal(lines: readonly RefundLine[], draft: RefundDraft): number {
  return chosen(lines, draft).reduce((sum, line) => sum + refundAmount(line, draft.quantities[line.id]), 0);
}

export function isRefundReady(lines: readonly RefundLine[], draft: RefundDraft): boolean {
  return (
    chosen(lines, draft).length > 0 &&
    draft.reason !== null &&
    (draft.reason !== "other" || draft.note.trim() !== "")
  );
}

/** `approver` null untuk admin dan pemilik, yang boleh memproses langsung. */
export function refundRequest(
  lines: readonly RefundLine[],
  draft: RefundDraft,
  approver: { username: string; pin: string } | null,
  clientId: string,
): RefundRequest | null {
  if (!isRefundReady(lines, draft) || draft.reason === null) return null;
  return {
    items: chosen(lines, draft).map((line) => ({
      item_id: line.id,
      quantity: draft.quantities[line.id],
      damaged: !line.isService && isDamaged(draft, line.id),
    })),
    reason: draft.reason,
    note: draft.note.trim() || null,
    total_amount: refundTotal(lines, draft),
    client_refund_id: clientId,
    ...(approver ? { username: approver.username.trim(), pin: approver.pin } : {}),
  };
}

/** "#f1dc-341a" menjadi "F1DC341A"; null kalau belum 8 huruf dan angka yang mungkin. */
export function receiptNumber(raw: string): string | null {
  const number = raw.replace(/[\s#-]/g, "").toUpperCase();
  return /^[0-9A-F]{8}$/.test(number) ? number : null;
}

/* -------------------------------------------------------------------------
 * Jawaban server
 * -----------------------------------------------------------------------*/

export const REFUND_ERRORS = [
  "not_found",
  "expired",
  "done",
  "changed",
  "too_many",
  "already_saved",
  "no_shift",
  "other_branch_shift",
  "rejected",
  "not_allowed",
  "locked",
  "rate_limited",
  "unreachable",
  "unknown",
  "search_unreachable",
  "search_unknown",
] as const;

export type RefundError = (typeof REFUND_ERRORS)[number];

const ERROR_BY_CODE: Readonly<Record<string, RefundError>> = {
  TRANSAKSI_TIDAK_DITEMUKAN: "not_found",
  REFUND_LEWAT_WAKTU: "expired",
  REFUND_MELEBIHI_PEMBELIAN: "changed",
  REFUND_BERUBAH: "changed",
  REFUND_TERLALU_BANYAK: "too_many",
  REFUND_SUDAH_TERCATAT: "already_saved",
  SHIFT_BELUM_DIBUKA: "no_shift",
  SHIFT_CABANG_LAIN: "other_branch_shift",
  PENYETUJU_DITOLAK: "rejected",
  PENYETUJU_TIDAK_BERHAK: "not_allowed",
  PENYETUJU_TERKUNCI: "locked",
};

export function classifyRefundError(error: unknown): RefundError {
  const { status, raw } = (error ?? {}) as { status?: unknown; raw?: { detail?: unknown } };
  const code = (raw?.detail as { code?: unknown } | null | undefined)?.code;
  if (typeof code === "string" && Object.hasOwn(ERROR_BY_CODE, code)) return ERROR_BY_CODE[code];
  if (status === 429) return "rate_limited";
  // Tanpa status atau 0: permintaan tidak sampai. 502–504: proxy tidak menjangkau backend.
  if (typeof status !== "number" || status === 0 || (status >= 502 && status <= 504)) return "unreachable";
  return "unknown";
}

/** Mencari nomor struk belum menyimpan apa pun, jadi pesannya tidak boleh menyebut refund. */
export function classifySearchError(error: unknown): RefundError {
  const kind = classifyRefundError(error);
  if (kind === "unreachable") return "search_unreachable";
  return kind === "unknown" ? "search_unknown" : kind;
}
