/**
 * Barang baru and Ubah barang rules (SPEC 4.6, Tahap 2)
 * =====================================================
 * Pure functions between the form in Inventaris and `POST /inventory/products`
 * or `PUT /inventory/products/{id}`: what is typed, what is refused before it
 * is sent, and what goes to the server. Tested in `tests/ui/barang-view.test.mjs`.
 *
 * A branch without a start stock does not sell the product; "0" means it does,
 * but has none yet. Stock that exists changes only through Pergerakan stok.
 */
import type { ProductRow } from "./inventaris-view";
import type { ProductCreateRequest, ProductUpdateRequest, StockStartRequest } from "./inventory-client";

export const BARANG_RULES = {
  /** Same defaults as the server for a branch that starts selling a product. */
  min: 10,
  reorder: 20,
  maxStock: 1_000_000,
  maxMoney: 1_000_000_000,
  maxSku: 50,
  maxBarcode: 50,
  maxName: 200,
  maxCategory: 100,
  maxPack: 10_000,
} as const;

/** Everything is text while typing. `stock` holds the start stock per `store_nbr`. */
export interface BarangForm {
  sku: string;
  barcode: string;
  name: string;
  category: string;
  unit: string;
  price: string;
  cost: string;
  supplier: string;
  /** Isi per dus; kosong = dibeli satuan. */
  pack: string;
  min: string;
  reorder: string;
  stock: Record<number, string>;
}

export interface BarangDraft {
  mode: "new" | "edit";
  /** The form as it opened: a field that still reads the same is not sent. */
  initial: BarangForm;
  /** Minimum or reorder point differs per branch, so both fields start empty. */
  limitsDiffer: boolean;
}

export type BarangErrors = Partial<Record<string, "required" | "invalid" | "below_min">>;

export interface OpenBranch {
  storeNbr: number;
  name: string;
}

const THOUSANDS = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 });

/** "Rp 48.000", "48.000", and "48000" are 48000. Decimals, minus signs, and words are refused. */
export function parseWhole(text: string, max: number = BARANG_RULES.maxMoney): number | null {
  const trimmed = text.trim().replace(/^rp\s*/i, "");
  if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+)$/.test(trimmed)) return null;
  const value = Number(trimmed.replace(/\./g, ""));
  return value <= max ? value : null;
}

/** The number with its thousands dots, or the text as typed when it is not a whole number. */
export function formatWhole(text: string): string {
  const value = parseWhole(text);
  return value == null ? text : THOUSANDS.format(value);
}

export function emptyBarangForm(unit: string): BarangForm {
  return {
    sku: "",
    barcode: "",
    name: "",
    category: "",
    unit,
    price: "",
    cost: "",
    supplier: "",
    pack: "",
    min: String(BARANG_RULES.min),
    reorder: String(BARANG_RULES.reorder),
    stock: {},
  };
}

export function newDraft(unit: string): BarangDraft {
  return { mode: "new", initial: emptyBarangForm(unit), limitsDiffer: false };
}

export function editDraft(row: ProductRow): BarangDraft {
  const { minRange, reorderRange } = row;
  const limitsDiffer = Boolean(
    minRange && reorderRange && (minRange.min !== minRange.max || reorderRange.min !== reorderRange.max),
  );
  return {
    mode: "edit",
    limitsDiffer,
    initial: {
      sku: row.sku,
      barcode: row.barcode ?? "",
      name: row.name,
      category: row.category ?? "",
      unit: row.unit ?? "",
      price: THOUSANDS.format(row.price),
      cost: row.costPrice == null ? "" : THOUSANDS.format(row.costPrice),
      supplier: row.supplier ?? "",
      pack: row.packSize == null ? "" : String(row.packSize),
      min: limitsDiffer ? "" : String(minRange?.min ?? BARANG_RULES.min),
      reorder: limitsDiffer ? "" : String(reorderRange?.min ?? BARANG_RULES.reorder),
      stock: {},
    },
  };
}

/** Something was typed that closing the form would lose. */
export function barangFormChanged(draft: BarangDraft, form: BarangForm): boolean {
  const { stock, ...fields } = form;
  return (
    Object.values(stock).some((text) => text.trim() !== "") ||
    Object.entries(fields).some(([field, text]) => text.trim() !== draft.initial[field as keyof typeof fields].trim())
  );
}

/** Branches in view that do not sell this product yet. */
export function openBranches(row: ProductRow): OpenBranch[] {
  return row.cells
    .filter((cell) => cell.current == null)
    .map((cell) => ({ storeNbr: cell.storeNbr, name: cell.branchName }));
}

const parsePack = (text: string) => parseWhole(text, BARANG_RULES.maxPack) || null;
const parseStock = (text: string) => parseWhole(text, BARANG_RULES.maxStock);

/** Both limits left empty because they differ per branch: nothing changes there. */
const keepsLimits = (draft: BarangDraft, form: BarangForm) =>
  draft.limitsDiffer && !form.min.trim() && !form.reorder.trim();

/** Keyed by field, `stock-<store_nbr>` for a start stock. Untouched fields of an old product are not judged. */
export function barangFormErrors(draft: BarangDraft, form: BarangForm): BarangErrors {
  const errors: BarangErrors = {};
  const { initial } = draft;
  const judged = (field: Exclude<keyof BarangForm, "stock">) => draft.mode === "new" || form[field] !== initial[field];

  for (const field of ["sku", "name", "category"] as const) {
    if (judged(field) && !form[field].trim()) errors[field] = "required";
  }
  if (judged("barcode") && /\s/.test(form.barcode.trim())) errors.barcode = "invalid";
  if (judged("price") && !parseWhole(form.price)) errors.price = "invalid";
  if (judged("pack") && form.pack.trim() && parsePack(form.pack) == null) errors.pack = "invalid";
  if (judged("cost") && form.cost.trim() && parseWhole(form.cost) == null) errors.cost = "invalid";

  const usesLimits = judged("min") || judged("reorder") || Object.values(form.stock).some((text) => text.trim());
  if (usesLimits && !keepsLimits(draft, form)) {
    const min = parseStock(form.min);
    const reorder = parseStock(form.reorder);
    if (min == null) errors.min = "invalid";
    if (reorder == null) errors.reorder = "invalid";
    else if (min != null && reorder < min) errors.reorder = "below_min";
  }
  for (const [storeNbr, text] of Object.entries(form.stock)) {
    if (text.trim() && parseStock(text) == null) errors[`stock-${storeNbr}`] = "invalid";
  }
  return errors;
}

function startStocks(form: BarangForm): StockStartRequest[] {
  return Object.entries(form.stock)
    .filter(([, text]) => text.trim() !== "")
    .map(([storeNbr, text]) => ({
      store_nbr: Number(storeNbr),
      quantity: parseStock(text) ?? 0,
      min_stock: parseStock(form.min) ?? BARANG_RULES.min,
      reorder_point: parseStock(form.reorder) ?? BARANG_RULES.reorder,
    }));
}

/** Call only when `barangFormErrors` is empty. A cost price of 0 means not filled in. */
export function createPayload(form: BarangForm): ProductCreateRequest {
  return {
    sku: form.sku.trim(),
    barcode: form.barcode.trim() || null,
    name: form.name.trim(),
    category: form.category.trim(),
    unit: form.unit,
    base_price: parseWhole(form.price) ?? 0,
    cost_price: parseWhole(form.cost) ?? 0,
    supplier: form.supplier.trim() || null,
    pack_size: parsePack(form.pack),
    initial_stocks: startStocks(form),
  };
}

/** Only what changed; an empty object means there is nothing to save. */
export function updatePayload(draft: BarangDraft, form: BarangForm): ProductUpdateRequest {
  const { initial } = draft;
  const changed = (field: Exclude<keyof BarangForm, "stock">) => form[field].trim() !== initial[field].trim();
  const payload: ProductUpdateRequest = {};
  if (changed("name")) payload.name = form.name.trim();
  if (changed("barcode")) payload.barcode = form.barcode.trim() || null;
  if (changed("category")) payload.category = form.category.trim();
  if (changed("unit")) payload.unit = form.unit;
  if (changed("price")) payload.base_price = parseWhole(form.price) ?? undefined;
  if (changed("cost")) payload.cost_price = parseWhole(form.cost) ?? 0;
  if (changed("supplier")) payload.supplier = form.supplier.trim() || null;
  if (changed("pack")) payload.pack_size = parsePack(form.pack);
  if ((changed("min") || changed("reorder")) && !keepsLimits(draft, form)) {
    payload.min_stock = parseStock(form.min) ?? undefined;
    payload.reorder_point = parseStock(form.reorder) ?? undefined;
  }
  const stocks = startStocks(form);
  if (stocks.length > 0) payload.initial_stocks = stocks;
  return payload;
}

export type BarangFailure =
  | "sku_taken"
  | "too_many"
  | "barcode_taken"
  | "stock_exists"
  | "branch_missing"
  | "not_found"
  | "forbidden"
  | "session"
  | "invalid_input"
  | "network"
  | "server";

const CODES: Record<string, BarangFailure> = {
  SKU_SUDAH_DIPAKAI: "sku_taken",
  BARANG_TERLALU_BANYAK: "too_many",
  BARCODE_SUDAH_DIPAKAI: "barcode_taken",
  STOK_SUDAH_ADA: "stock_exists",
  CABANG_TIDAK_DITEMUKAN: "branch_missing",
  BARANG_TIDAK_DITEMUKAN: "not_found",
};

/** `status` 0 means no answer: the product may or may not be saved. */
export function classifyBarangError(status: number, body: unknown): BarangFailure {
  const detail = (body as { detail?: unknown } | null | undefined)?.detail;
  const code = detail && typeof detail === "object" ? (detail as { code?: unknown }).code : undefined;
  if (typeof code === "string" && CODES[code]) return CODES[code];
  if (status === 0 || status === 502 || status === 503 || status === 504) return "network";
  if (status === 401) return "session";
  if (status === 403) return "forbidden";
  if (status === 422) return "invalid_input";
  return "server";
}

/** The product that already has the barcode; null when the server does not name one. */
export function barcodeHolder(body: unknown): string | null {
  const detail = (body as { detail?: { product_name?: unknown } } | null | undefined)?.detail;
  return typeof detail?.product_name === "string" ? detail.product_name : null;
}
