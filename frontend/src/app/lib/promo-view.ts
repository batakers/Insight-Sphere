/**
 * Promo rules (SPEC 4.1 and 4.8)
 * ==============================
 * Pure functions: the price in the cashier, counted like
 * `backend/domains/sales/pricing.py::best_promo`, and the form of the Promo
 * page. The server decides in the end. Tested in `tests/ui/promo.test.mjs`.
 */
import type { CartItem, CartPromo } from "../types/pos";
import type { ActivePromo, PromoItem, PromoKind, PromoRequest, PromoStatus, PromoTarget } from "./promos-client";

/* ---------- Cashier ---------- */

/** Rounded half up in whole numbers, like the server. */
function percentOf(amount: number, pct: number): number {
  return Math.round((amount * Math.round(pct * 100)) / 10_000);
}

export function promoCut(kind: PromoKind, value: number, price: number): number {
  return Math.min(kind === "percent" ? percentOf(price, value) : value, Math.floor(price));
}

/** The promo with the largest cut per unit; promos do not add up. null when none applies. */
export function bestPromo(
  promos: readonly ActivePromo[] | null,
  product: { id: string; category?: string },
  price: number,
): CartPromo | null {
  let best: CartPromo | null = null;
  for (const promo of promos ?? []) {
    if (!promo.product_ids.includes(product.id) && !promo.categories.includes(product.category ?? "")) continue;
    const unit = promoCut(promo.kind, promo.value, price);
    if (unit > (best?.unit ?? 0)) best = { id: promo.id, name: promo.name, unit };
  }
  return best;
}

/** The cart with the promo of every line; the same array when nothing is on promo. */
export function withPromos(
  items: CartItem[],
  products: readonly { id: string; category?: string }[],
  promos: readonly ActivePromo[] | null,
): CartItem[] {
  if (!promos || promos.length === 0) return items;
  const byId = new Map(products.map((product) => [product.id, product]));
  return items.map((item) => {
    const product = byId.get(item.product_id);
    const promo = product ? bestPromo(promos, product, item.price) : null;
    return promo ? { ...item, promo } : item;
  });
}

/* ---------- List ---------- */

/** "24 Des, 08.00" in WIB, on any device clock. */
export function formatWib(iso: string, lang: string): string {
  return new Intl.DateTimeFormat(lang === "ID" ? "id-ID" : "en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  }).format(new Date(iso));
}

export type PromoTab = "all" | PromoStatus;
export const PROMO_TABS: readonly PromoTab[] = ["all", "running", "scheduled", "finished"];

export function promoCounts(promos: readonly PromoItem[]): Record<PromoTab, number> {
  const counts = { all: promos.length, running: 0, scheduled: 0, finished: 0 };
  for (const promo of promos) counts[promo.status] += 1;
  return counts;
}

export function filterPromos(promos: readonly PromoItem[], filter: { tab: PromoTab; query: string }): PromoItem[] {
  const query = filter.query.trim().toLowerCase();
  return promos.filter(
    (promo) => (filter.tab === "all" || promo.status === filter.tab) && promo.name.toLowerCase().includes(query),
  );
}

/** When the next scheduled promo starts, or null. */
export function nextStart(promos: readonly PromoItem[]): string | null {
  const starts = promos.filter((promo) => promo.status === "scheduled").map((promo) => promo.starts_at);
  return starts.length === 0 ? null : starts.reduce((first, start) => (Date.parse(start) < Date.parse(first) ? start : first));
}

/* ---------- Form ---------- */

const WIB_MS = 7 * 60 * 60_000;
const DAY_MS = 24 * 60 * 60_000;

export interface PromoChoice {
  /** Product id, or the category name. */
  id: string;
  label: string;
}

export interface PromoForm {
  name: string;
  kind: PromoKind;
  value: string;
  target: PromoTarget;
  chosen: PromoChoice[];
  everywhere: boolean;
  storeNbrs: number[];
  /** "2026-12-24T08:00" in WIB, as a datetime-local field writes it. */
  startsAt: string;
  endsAt: string;
}

/** A moment as a WIB datetime-local value, on any device clock. */
function wibInput(ms: number): string {
  return new Date(ms + WIB_MS).toISOString().slice(0, 16);
}

/** A new promo starts now and runs a week, until closing time. */
export function promoForm(promo: PromoItem | null, now: number): PromoForm {
  if (!promo) {
    return {
      name: "",
      kind: "amount",
      value: "",
      target: "product",
      chosen: [],
      everywhere: true,
      storeNbrs: [],
      startsAt: wibInput(now),
      endsAt: `${wibInput(now + 7 * DAY_MS).slice(0, 10)}T21:00`,
    };
  }
  return {
    name: promo.name,
    kind: promo.kind,
    value: String(promo.value).replace(".", ","),
    target: promo.target,
    chosen:
      promo.target === "category"
        ? promo.categories.map((category) => ({ id: category, label: category }))
        : promo.products.map((product) => ({ id: product.id, label: product.name })),
    everywhere: promo.store_nbrs.length === 0,
    storeNbrs: promo.store_nbrs,
    startsAt: wibInput(Date.parse(promo.starts_at)),
    endsAt: wibInput(Date.parse(promo.ends_at)),
  };
}

/** The typed cut: whole rupiah, or a percent with at most two decimals. null when it is not usable. */
export function promoValue(form: Pick<PromoForm, "kind" | "value">): number | null {
  const text = form.value.trim();
  if (form.kind === "amount") {
    const amount = Number(text.replace(/\./g, ""));
    return /^[\d.]+$/.test(text) && amount > 0 && amount <= 1_000_000_000 ? amount : null;
  }
  const percent = Number(text.replace(",", "."));
  return /^\d{1,3}([.,]\d{1,2})?$/.test(text) && percent > 0 && percent <= 100 ? percent : null;
}

export type PromoField = "name" | "value" | "chosen" | "branches" | "startsAt" | "endsAt";

export function promoErrors(form: PromoForm): Partial<Record<PromoField, "required" | "order" | PromoKind>> {
  const errors: Partial<Record<PromoField, "required" | "order" | PromoKind>> = {};
  if (!form.name.trim()) errors.name = "required";
  if (promoValue(form) === null) errors.value = form.kind;
  if (form.chosen.length === 0) errors.chosen = "required";
  if (!form.everywhere && form.storeNbrs.length === 0) errors.branches = "required";
  if (!form.startsAt) errors.startsAt = "required";
  if (!form.endsAt) errors.endsAt = "required";
  // Same format on both sides, so the text sorts like the time.
  else if (form.startsAt && form.endsAt <= form.startsAt) errors.endsAt = "order";
  return errors;
}

export function promoPayload(form: PromoForm): PromoRequest {
  const ids = form.chosen.map((choice) => choice.id);
  return {
    name: form.name.trim(),
    kind: form.kind,
    value: promoValue(form) ?? 0,
    target: form.target,
    product_ids: form.target === "category" ? [] : ids,
    categories: form.target === "category" ? ids : [],
    store_nbrs: form.everywhere ? [] : form.storeNbrs,
    starts_at: `${form.startsAt}:00+07:00`,
    ends_at: `${form.endsAt}:00+07:00`,
  };
}

export type PromoFailure =
  | "not_found"
  | "finished"
  | "too_many"
  | "too_many_today"
  | "past"
  | "target_missing"
  | "forbidden"
  | "session"
  | "invalid_input"
  | "network"
  | "server";

const FAILURE_BY_CODE: Readonly<Record<string, PromoFailure>> = {
  PROMO_TIDAK_ADA: "not_found",
  PROMO_SUDAH_SELESAI: "finished",
  PROMO_TERLALU_BANYAK: "too_many",
  PROMO_HARI_INI_PENUH: "too_many_today",
  PROMO_SUDAH_LEWAT: "past",
  PROMO_BARANG_TIDAK_ADA: "target_missing",
  CABANG_TIDAK_ADA: "target_missing",
};

/** `status` 0: no answer from the server. */
export function classifyPromoError(status: number, raw: unknown): PromoFailure {
  const code = (raw as { detail?: { code?: unknown } } | null)?.detail?.code;
  if (typeof code === "string" && FAILURE_BY_CODE[code]) return FAILURE_BY_CODE[code];
  if (status === 0) return "network";
  if (status === 401) return "session";
  if (status === 403) return "forbidden";
  return status === 422 ? "invalid_input" : "server";
}
