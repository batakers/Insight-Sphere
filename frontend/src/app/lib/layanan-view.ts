/**
 * Layanan rules (SPEC 4.8, Tahap 4)
 * =================================
 * Pure functions between `GET /services` and the pages: the price for a
 * quantity, the form with its price tiers, search, and what goes to the
 * server. Tested in `tests/ui/layanan.test.mjs`.
 *
 * No value imports (types only), so `node --test` can load this file.
 */
import type { Product } from "../types/pos";
import type { ServiceItem, ServiceUpdateRequest } from "./services-client";

export const LAYANAN_UNITS = ["lembar", "buku", "foto", "set"] as const;

/** Same limits as the server. */
export const LAYANAN_RULES = {
  maxName: 200,
  maxSku: 50,
  maxCategory: 100,
  maxMoney: 1_000_000_000,
  maxQuantity: 1_000_000,
  maxMinutes: 14 * 24 * 60,
  maxTiers: 10,
} as const;

/**
 * The services this branch sells, as cashier products: no stock, and the normal
 * price as the first tier (`withQuantity` in cart-sync.ts picks the tier).
 */
export function serviceProducts(services: readonly ServiceItem[], storeNbr: number): Product[] {
  return services
    .filter((service) => !service.off_branches.includes(storeNbr))
    .map((service) => ({
      id: service.id,
      sku: service.sku,
      name: service.name,
      category: service.category,
      family: "LAYANAN",
      unit: service.unit,
      base_price: service.price,
      tiers: [{ min_quantity: 1, price: service.price }, ...service.tiers],
      current_stock: 0,
      version: 0,
      is_service: true,
      waiting: service.needs_waiting,
      work_minutes: service.work_minutes,
    }));
}

/* ---------- Form ---------- */

export interface LayananForm {
  sku: string;
  name: string;
  category: string;
  unit: string;
  price: string;
  cost: string;
  waiting: boolean;
  minutes: string;
  tiers: { quantity: string; price: string }[];
}

export function layananForm(service: ServiceItem | null): LayananForm {
  return {
    sku: service?.sku ?? "",
    name: service?.name ?? "",
    category: service?.category ?? "",
    unit: service?.unit ?? LAYANAN_UNITS[0],
    price: service ? String(service.price) : "",
    cost: service?.cost_price ? String(service.cost_price) : "",
    waiting: service?.needs_waiting ?? false,
    minutes: service?.work_minutes ? String(service.work_minutes) : "",
    tiers: (service?.tiers ?? []).map((tier) => ({ quantity: String(tier.min_quantity), price: String(tier.price) })),
  };
}

/** "1.500" and "1500" are 1500; decimals and words are refused. */
function whole(text: string, most: number): number | null {
  const trimmed = text.trim();
  if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+)$/.test(trimmed)) return null;
  const value = Number(trimmed.replace(/\./g, ""));
  return value <= most ? value : null;
}

export type LayananErrors = Partial<Record<string, "required" | "invalid" | "quantity" | "price" | "order">>;

/** Keyed by field; `tier-<index>` for a price tier. `isNew`: the code is still open. */
export function layananErrors(form: LayananForm, isNew: boolean): LayananErrors {
  const errors: LayananErrors = {};
  for (const field of ["sku", "name", "category"] as const) {
    if ((field !== "sku" || isNew) && !form[field].trim()) errors[field] = "required";
  }
  const price = whole(form.price, LAYANAN_RULES.maxMoney);
  if (!price) errors.price = "invalid";
  if (form.cost.trim() && whole(form.cost, LAYANAN_RULES.maxMoney) == null) errors.cost = "invalid";
  const minutes = form.minutes.trim() ? whole(form.minutes, LAYANAN_RULES.maxMinutes) : null;
  if (form.minutes.trim() ? !minutes : form.waiting) errors.minutes = "invalid";

  const steps: { index: number; quantity: number; price: number }[] = [];
  form.tiers.forEach((tier, index) => {
    const quantity = whole(tier.quantity, LAYANAN_RULES.maxQuantity);
    const tierPrice = whole(tier.price, LAYANAN_RULES.maxMoney);
    if (quantity == null || quantity < 2) errors[`tier-${index}`] = "quantity";
    else if (!tierPrice) errors[`tier-${index}`] = "price";
    else steps.push({ index, quantity, price: tierPrice });
  });
  steps.sort((a, b) => a.quantity - b.quantity);
  let last = { quantity: 1, price: price ?? Infinity };
  for (const step of steps) {
    if (step.quantity === last.quantity || step.price >= last.price) errors[`tier-${step.index}`] = "order";
    last = step;
  }
  return errors;
}

/** Call only when `layananErrors` is empty. */
export function layananPayload(form: LayananForm): ServiceUpdateRequest {
  return {
    name: form.name.trim(),
    category: form.category.trim(),
    unit: form.unit,
    price: whole(form.price, LAYANAN_RULES.maxMoney) ?? 0,
    cost_price: whole(form.cost, LAYANAN_RULES.maxMoney) ?? 0,
    needs_waiting: form.waiting,
    work_minutes: whole(form.minutes, LAYANAN_RULES.maxMinutes),
    tiers: form.tiers.map((tier) => ({
      min_quantity: whole(tier.quantity, LAYANAN_RULES.maxQuantity) ?? 0,
      price: whole(tier.price, LAYANAN_RULES.maxMoney) ?? 0,
    })),
  };
}

/* ---------- List ---------- */

export interface LayananFilter {
  query: string;
  category: string | null;
}

export function serviceCategories(services: readonly ServiceItem[]): string[] {
  return [...new Set(services.map((service) => service.category))].sort((a, b) => a.localeCompare(b, "id"));
}

export function filterServices(services: readonly ServiceItem[], filter: LayananFilter): ServiceItem[] {
  const needle = filter.query.trim().toLowerCase();
  return services.filter(
    (service) =>
      (filter.category == null || service.category === filter.category) &&
      (!needle || service.name.toLowerCase().includes(needle) || service.sku.toLowerCase().includes(needle)),
  );
}

export type LayananFailure =
  | "sku_taken"
  | "too_many"
  | "not_found"
  | "forbidden"
  | "session"
  | "invalid_input"
  | "network"
  | "server";

export function classifyServiceError(status: number, body: unknown): LayananFailure {
  const detail = (body as { detail?: { code?: unknown } } | null | undefined)?.detail;
  if (detail?.code === "SKU_SUDAH_DIPAKAI") return "sku_taken";
  if (detail?.code === "BARANG_TERLALU_BANYAK") return "too_many";
  if (status === 0 || status === 502 || status === 503 || status === 504) return "network";
  if (status === 401) return "session";
  if (status === 403) return "forbidden";
  if (status === 404) return "not_found";
  return status === 422 ? "invalid_input" : "server";
}
