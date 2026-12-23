/**
 * Diskon di Kasir dengan persetujuan atasan (SPEC 4.1).
 *
 * Diskon diisi sebagai persen, untuk seluruh pesanan atau per barang. Kasir
 * butuh username dan PIN atasan; server menjawab dengan kode yang berlaku
 * 5 menit, sekali pakai, dan hanya untuk isi keranjang itu. Barang, jumlah,
 * atau harga yang berubah membuang kodenya, dan mengembalikan isi keranjang
 * tidak menghidupkannya lagi. Kode dan PIN hanya ada di memori.
 *
 * Hitungannya sama dengan `backend/domains/sales/pricing.py`: promo dulu
 * (`item.promo`, dari lib/promo-view.ts), lalu diskon per barang, lalu diskon
 * pesanan dari sisanya, masing-masing dibulatkan ke rupiah terdekat (setengah ke atas).
 *
 * Fungsi murni tanpa import nilai, supaya bisa dites langsung dengan node:test.
 */
import type {
  CartItem,
  DiscountApprovalRequest,
  DiscountApprovalResponse,
  StoreTransactionCreate,
} from "../types/pos";

export type DiscountScope = "order" | "items";

/** Isian di jendela diskon, apa adanya seperti yang diketik. */
export interface DiscountDraft {
  scope: DiscountScope;
  orderPct: string;
  itemPcts: Record<string, string>;
}

/** Persen yang berlaku. Barang tanpa diskon tidak ada di `itemPcts`. */
export interface DiscountPcts {
  orderPct: number;
  itemPcts: Record<string, number>;
}

export interface PricedDiscount {
  /** Sebelum promo dan diskon. */
  subtotal: number;
  /** Semua potongan promo. */
  promo: number;
  /** Nilai diskon per barang; barang tanpa diskon tidak ada di sini. */
  itemAmounts: Record<string, number>;
  /** Semua diskon: per barang dan pesanan. */
  amount: number;
  total: number;
}

export interface AppliedDiscount extends PricedDiscount {
  draft: DiscountDraft;
  pcts: DiscountPcts;
  /** Isi keranjang yang disetujui. */
  cartKey: string;
  /** null kalau yang login sendiri boleh memberi diskon. */
  approval: { code: string; approverName: string; expiresAt: number } | null;
}

export type DiscountState =
  | { status: "none" }
  | { status: "applied"; discount: AppliedDiscount }
  /** "rejected": server menolak kodenya saat bayar; pesannya tampil di dekat Bayar. */
  | { status: "dropped"; reason: "changed" | "expired" | "rejected"; draft: DiscountDraft };

export const EMPTY_DRAFT: DiscountDraft = { scope: "order", orderPct: "", itemPcts: {} };

/** Pilihan cepat di jendela diskon. */
export const QUICK_PCTS = [5, 10, 15, 20] as const;

/** Peran yang boleh memberi dan menyetujui diskon (SPEC 4.1). */
const APPROVER_ROLES: ReadonlySet<string> = new Set(["admin", "owner", "inventory_manager"]);

export function canGiveDiscount(role: string): boolean {
  return APPROVER_ROLES.has(role);
}

/* -------------------------------------------------------------------------
 * Isian persen
 * -----------------------------------------------------------------------*/

/** 0–100 dengan paling banyak 2 desimal; kosong berarti 0, isian salah berarti null. */
export function parseDiscountPct(raw: string): number | null {
  const text = raw.trim();
  if (!text) return 0;
  if (!/^\d{1,3}([.,]\d{0,2})?$/.test(text)) return null;
  const value = Number(text.replace(",", "."));
  return value <= 100 ? value : null;
}

/** Nilai kolom setelah satu ketikan; ketikan yang bukan persen diabaikan. */
export function nextPctInput(previous: string, raw: string): string {
  return parseDiscountPct(raw) === null ? previous : raw.trim();
}

/** Persen dari pilihan yang aktif saja, untuk barang yang ada di keranjang. null kalau ada isian salah. */
export function draftPcts(draft: DiscountDraft, items: readonly CartItem[]): DiscountPcts | null {
  if (draft.scope === "order") {
    const orderPct = parseDiscountPct(draft.orderPct);
    return orderPct === null ? null : { orderPct, itemPcts: {} };
  }
  const itemPcts: Record<string, number> = {};
  for (const { product_id: id } of items) {
    const pct = parseDiscountPct(draft.itemPcts[id] ?? "");
    if (pct === null) return null;
    if (pct > 0) itemPcts[id] = pct;
  }
  return { orderPct: 0, itemPcts };
}

/* -------------------------------------------------------------------------
 * Hitungan
 * -----------------------------------------------------------------------*/

/** Persen dijadikan bilangan bulat dulu, supaya 33,33% tidak meleset Rp 1 karena pecahan. */
function percentOf(amount: number, pct: number): number {
  return Math.round((amount * Math.round(pct * 100)) / 10_000);
}

/** Potongan promo seluruh baris. */
export function linePromo(item: Pick<CartItem, "quantity" | "promo">): number {
  return (item.promo?.unit ?? 0) * item.quantity;
}

const NO_DISCOUNT: DiscountPcts = { orderPct: 0, itemPcts: {} };

export function priceDiscount(items: readonly CartItem[], pcts: DiscountPcts = NO_DISCOUNT): PricedDiscount {
  let subtotal = 0;
  let promo = 0;
  let itemTotal = 0;
  const itemAmounts: Record<string, number> = {};
  for (const item of items) {
    const gross = Math.round(item.price * item.quantity);
    subtotal += gross;
    promo += linePromo(item);
    const amount = percentOf(gross - linePromo(item), pcts.itemPcts[item.product_id] ?? 0);
    if (amount > 0) itemAmounts[item.product_id] = amount;
    itemTotal += amount;
  }
  const amount = itemTotal + percentOf(subtotal - promo - itemTotal, pcts.orderPct);
  return { subtotal, promo, itemAmounts, amount, total: subtotal - promo - amount };
}

/* -------------------------------------------------------------------------
 * Persetujuan
 * -----------------------------------------------------------------------*/

function discountCartKey(items: readonly CartItem[]): string {
  return items
    .map((item) => `${item.product_id}:${item.quantity}:${item.price}:${item.promo?.unit ?? 0}`)
    .sort()
    .join("|");
}

export function approvalRequest(
  items: readonly CartItem[],
  pcts: DiscountPcts,
  approver: { username: string; pin: string; storeNbr: number | null },
): DiscountApprovalRequest {
  return {
    username: approver.username.trim(),
    pin: approver.pin,
    store_nbr: approver.storeNbr,
    discount_pct: pcts.orderPct,
    items: items.map((item) => ({
      product_id: item.product_id,
      quantity: item.quantity,
      discount_pct: pcts.itemPcts[item.product_id] ?? 0,
    })),
  };
}

/** Diskon dari admin, pemilik, atau manajer stok yang login sendiri: tanpa PIN. */
export function applyOwnDiscount(items: readonly CartItem[], draft: DiscountDraft): AppliedDiscount | null {
  const pcts = draftPcts(draft, items);
  if (!pcts) return null;
  return { ...priceDiscount(items, pcts), draft, pcts, cartKey: discountCartKey(items), approval: null };
}

/**
 * Pasang persetujuan dari server. Kalau angkanya beda dengan yang dilihat
 * atasan (harga produk baru saja berubah), diskonnya tidak dipasang.
 * `requestedAt` diambil sebelum permintaan dikirim, jadi batas 5 menit di
 * layar tidak pernah lebih lama dari batas di server.
 */
export function applyApproval(
  items: readonly CartItem[],
  draft: DiscountDraft,
  response: Pick<
    DiscountApprovalResponse,
    "approval_code" | "expires_in_seconds" | "approved_by" | "subtotal_amount" | "total_amount"
  >,
  requestedAt: number,
): { kind: "applied"; discount: AppliedDiscount } | { kind: "price_changed" } {
  const own = applyOwnDiscount(items, draft);
  if (!own || own.subtotal !== response.subtotal_amount || own.total !== response.total_amount) {
    return { kind: "price_changed" };
  }
  return {
    kind: "applied",
    discount: {
      ...own,
      approval: {
        code: response.approval_code,
        approverName: response.approved_by.name,
        expiresAt: requestedAt + response.expires_in_seconds * 1000,
      },
    },
  };
}

/** Keadaan diskon untuk isi keranjang dan waktu sekarang; objek yang sama kalau tidak berubah. */
export function nextDiscountState(state: DiscountState, items: readonly CartItem[], now: number): DiscountState {
  if (state.status === "none") return state;
  if (items.length === 0) return { status: "none" };
  if (state.status === "dropped") return state;
  const { discount } = state;
  if (discount.cartKey !== discountCartKey(items)) {
    return { status: "dropped", reason: "changed", draft: discount.draft };
  }
  if (discount.approval && now >= discount.approval.expiresAt) {
    return { status: "dropped", reason: "expired", draft: discount.draft };
  }
  return state;
}

export const APPROVAL_ERRORS = [
  "rejected",
  "not_allowed",
  "locked",
  "rate_limited",
  "price_changed",
  "product_unavailable",
  "unreachable",
  "unknown",
] as const;

export type ApprovalError = (typeof APPROVAL_ERRORS)[number];

const ERROR_BY_CODE: Readonly<Record<string, ApprovalError>> = {
  PENYETUJU_DITOLAK: "rejected",
  PENYETUJU_TIDAK_BERHAK: "not_allowed",
  PENYETUJU_TERKUNCI: "locked",
  PRODUK_TIDAK_TERSEDIA: "product_unavailable",
};

export function classifyApprovalError(error: unknown): ApprovalError {
  const { status, raw } = (error ?? {}) as { status?: unknown; raw?: { detail?: unknown } };
  const code = (raw?.detail as { code?: unknown } | null | undefined)?.code;
  if (typeof code === "string" && ERROR_BY_CODE[code]) return ERROR_BY_CODE[code];
  if (status === 429) return "rate_limited";
  // Tanpa status: permintaan tidak sampai. 502–504: proxy tidak menjangkau backend.
  if (typeof status !== "number" || (status >= 502 && status <= 504)) return "unreachable";
  return "unknown";
}

/* -------------------------------------------------------------------------
 * Bayar
 * -----------------------------------------------------------------------*/

/** Tambahkan persen dan kode persetujuan ke penjualan yang dikirim; server yang menghitung nilainya. */
export function withDiscountFields(
  payload: StoreTransactionCreate,
  discount: AppliedDiscount | null,
): StoreTransactionCreate {
  if (!discount) return payload;
  return {
    ...payload,
    discount_pct: discount.pcts.orderPct,
    ...(discount.approval ? { discount_approval_code: discount.approval.code } : {}),
    items: payload.items.map((item) => ({
      ...item,
      discount_pct: discount.pcts.itemPcts[item.product_id] ?? 0,
    })),
  };
}
