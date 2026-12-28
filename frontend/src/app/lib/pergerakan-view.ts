/**
 * Pergerakan stok view rules (Ritma, SPEC 4.6, Tahap 2)
 * =====================================================
 * Pure functions between `GET /inventory/stock/movements` and the page: the
 * query, rows, tab counts, facts, and the "Catat pergerakan" form. The server
 * filters and pages, because one day of cashier sales can be thousands of rows,
 * and it alone decides the sign and the stock that remains.
 * Tested in `tests/ui/pergerakan-view.test.mjs`.
 *
 * No value imports (types only), so `node --test` can load this file.
 */
import type {
  ListedMovementType,
  StockMatrixResponse,
  StockMovementItem,
  StockMovementQuery,
  StockMovementRequest,
  StockMovementSource,
  StockMovementSummary,
  StockTransferRequest,
} from "./inventory-client";

export const GERAK_RULES = {
  /** Rows per page (board: "1–10 dari 12"). */
  pageSize: 10,
  /** Last movements in the product panel of Inventaris. */
  recentLimit: 5,
  /** Same limits as the server (`StockMovementCreate`). */
  maxQuantity: 1_000_000,
  maxNote: 200,
  /** Products offered while searching in the form. */
  maxMatches: 5,
} as const;

/* -------------------------------------------------------------------------
 * Rows
 * -----------------------------------------------------------------------*/

/** "out" is recorded by staff (Pemakaian); "sale" left through the cashier, and "refund" came back there. */
export type GerakKind = "in" | "transfer" | "out" | "waste" | "opname" | "sale" | "refund";

const KIND_OF: Record<ListedMovementType, GerakKind> = {
  IN: "in",
  TRANSFER: "transfer",
  OUT: "out",
  WASTE: "waste",
  ADJUSTMENT: "opname",
};

export interface GerakRow {
  id: string;
  /** WIB day, "2026-12-18". */
  day: string;
  /** Minutes after midnight, WIB. */
  minutes: number;
  kind: GerakKind;
  product: string;
  sku: string;
  unit: string | null;
  storeNbr: number;
  /** "Matraman → Rawamangun" for a transfer. */
  branch: string;
  /** Signed by the server: positive adds, negative takes away. */
  quantity: number;
  /** null for records older than this column ("—", not 0). */
  stockAfter: number | null;
  /** Stock at the receiving branch, when the row shows a whole transfer instead of one branch's half. */
  otherStock: number | null;
  note: string;
  /** Receipt number of a cashier sale or refund ("F1DC341A"). */
  saleCode: string | null;
  person: string | null;
  initial: string;
}

const WIB_OFFSET_MS = 7 * 60 * 60_000;

/** The API stores UTC; a time without a zone is UTC too. */
function wibClock(iso: string): { day: string; minutes: number } {
  const zoned = /(?:[zZ]|[+-]\d{2}:?\d{2})$/.test(iso) ? iso : `${iso}Z`;
  const wib = new Date(Date.parse(zoned) + WIB_OFFSET_MS);
  return { day: wib.toISOString().slice(0, 10), minutes: wib.getUTCHours() * 60 + wib.getUTCMinutes() };
}

function branchLabel(item: StockMovementItem): string {
  if (item.other_branch_name == null) return item.branch_name;
  const [from, to] =
    item.quantity < 0 ? [item.branch_name, item.other_branch_name] : [item.other_branch_name, item.branch_name];
  return `${from} → ${to}`;
}

export function buildMovementRows(items: readonly StockMovementItem[]): GerakRow[] {
  return items.map((item) => {
    const cashier = item.source === "cashier";
    const person = item.performed_by_name?.trim() || null;
    return {
      id: item.id,
      ...wibClock(item.created_at),
      kind: cashier ? (item.movement_type === "IN" ? "refund" : "sale") : KIND_OF[item.movement_type],
      product: item.product_name,
      sku: item.product_sku,
      unit: item.product_unit?.trim() || null,
      storeNbr: item.store_nbr,
      branch: branchLabel(item),
      quantity: item.quantity,
      stockAfter: item.stock_after,
      otherStock: item.other_stock_after,
      note: item.reason,
      // Same as `shortTransactionCode` (pos-completed-sale).
      saleCode: cashier && item.reference_id ? item.reference_id.replace(/-/g, "").slice(0, 8).toUpperCase() : null,
      person,
      initial: person ? person.charAt(0).toUpperCase() : "?",
    };
  });
}

/* -------------------------------------------------------------------------
 * Tabs, filters, facts
 * -----------------------------------------------------------------------*/

export type GerakTab = "all" | "in" | "transfer" | "out" | "waste" | "opname";

const TAB_TYPE: Record<GerakTab, ListedMovementType | undefined> = {
  all: undefined,
  in: "IN",
  transfer: "TRANSFER",
  out: "OUT",
  waste: "WASTE",
  opname: "ADJUSTMENT",
};

export interface GerakFilter {
  tab: GerakTab;
  source: StockMovementSource;
  query: string;
  storeNbr: number | null;
}

export const DEFAULT_GERAK_FILTER: GerakFilter = { tab: "all", source: "staff", query: "", storeNbr: null };

export type GerakCounts = Record<GerakTab, number>;

export function movementCounts(summary: readonly StockMovementSummary[]): GerakCounts {
  const count = (type: ListedMovementType) =>
    summary.filter((entry) => entry.movement_type === type).reduce((sum, entry) => sum + entry.count, 0);
  return {
    all: summary.reduce((sum, entry) => sum + entry.count, 0),
    in: count("IN"),
    transfer: count("TRANSFER"),
    out: count("OUT"),
    waste: count("WASTE"),
    opname: count("ADJUSTMENT"),
  };
}

/** The cashier side is sales with a rare refund, so it is not split. */
export function visibleTabs(source: StockMovementSource): readonly GerakTab[] {
  return source === "cashier" ? [] : ["all", "in", "transfer", "out", "waste", "opname"];
}

export interface GerakFacts {
  count: number;
  /** Quantity × today's cost price, without a minus sign. */
  inValue: number;
  outValue: number;
  wasteValue: number;
  /** Records whose product has no cost price yet: missing from the values. */
  withoutCost: number;
}

export function movementFacts(summary: readonly StockMovementSummary[]): GerakFacts {
  const value = (type: ListedMovementType) =>
    summary.filter((entry) => entry.movement_type === type).reduce((sum, entry) => sum + entry.value, 0);
  return {
    count: summary.reduce((sum, entry) => sum + entry.count, 0),
    inValue: value("IN"),
    outValue: value("OUT"),
    wasteValue: value("WASTE"),
    withoutCost: summary.reduce((sum, entry) => sum + entry.without_cost, 0),
  };
}

export function movementQuery(input: { day: string; filter: GerakFilter; page: number }): StockMovementQuery {
  const { day, filter, page } = input;
  return {
    day,
    store_nbr: filter.storeNbr ?? undefined,
    movement_type: filter.source === "cashier" ? undefined : TAB_TYPE[filter.tab],
    source: filter.source,
    search: filter.query.trim() || undefined,
    skip: (page - 1) * GERAK_RULES.pageSize,
    limit: GERAK_RULES.pageSize,
  };
}

export interface GerakPage {
  page: number;
  pageCount: number;
  from: number;
  to: number;
  total: number;
}

/** "21–25 dari 25" for a page the server already cut. */
export function movementPage(total: number, page: number, shown: number): GerakPage {
  const pageCount = Math.max(1, Math.ceil(total / GERAK_RULES.pageSize));
  const current = Math.min(Math.max(1, page), pageCount);
  const start = (current - 1) * GERAK_RULES.pageSize;
  return { page: current, pageCount, from: shown > 0 ? start + 1 : 0, to: shown > 0 ? start + shown : 0, total };
}

/** Search or branch narrows the list; the tab has its own count. */
export function isGerakNarrowed(filter: GerakFilter): boolean {
  return filter.query.trim() !== "" || filter.storeNbr != null;
}

/** No record that day, nothing left after search or branch, or an empty tab. */
export type GerakEmptyKind = "day" | "filter" | "tab";

export function gerakEmptyKind(filter: GerakFilter, counts: GerakCounts, total: number): GerakEmptyKind | null {
  if (total > 0) return null;
  if (counts.all > 0) return "tab";
  return isGerakNarrowed(filter) ? "filter" : "day";
}

/* -------------------------------------------------------------------------
 * "Catat pergerakan" form
 * -----------------------------------------------------------------------*/

/** What staff can record here; a count belongs to Opname (`opname-view.ts`). */
export type RecordKind = "in" | "transfer" | "out" | "waste";
export const RECORD_KINDS: readonly RecordKind[] = ["in", "transfer", "out", "waste"];

export interface MovementForm {
  kind: RecordKind;
  productId: string | null;
  /** The branch whose stock changes; for a transfer the one that sends. */
  storeNbr: number | null;
  /** The receiving branch, only for a transfer. */
  toStore: number | null;
  quantity: string;
  note: string;
}

export function emptyMovementForm(storeNbr: number | null = null): MovementForm {
  return { kind: "in", productId: null, storeNbr, toStore: null, quantity: "", note: "" };
}

type FormMatrix = Pick<StockMatrixResponse, "branches"> & {
  products: readonly Pick<
    StockMatrixResponse["products"][number],
    "product_id" | "sku" | "name" | "unit" | "image_url" | "stocks"
  >[];
};

export interface ProductChoice {
  id: string;
  sku: string;
  name: string;
  unit: string | null;
  imageUrl: string | null;
}

/** Products by name or SKU. Without a stock row there is no branch to record at. */
export function productMatches(matrix: FormMatrix, query: string): ProductChoice[] {
  const needle = query.trim().toLowerCase();
  return matrix.products
    .filter(
      (product) =>
        product.stocks.length > 0 &&
        (product.name.toLowerCase().includes(needle) || product.sku.toLowerCase().includes(needle)),
    )
    .map((product) => ({
      id: product.product_id,
      sku: product.sku,
      name: product.name,
      unit: product.unit?.trim() || null,
      imageUrl: product.image_url,
    }));
}

export interface BranchStock {
  storeNbr: number;
  name: string;
  current: number;
}

/** Branches that hold a stock row for this product, in the matrix order. */
export function branchStock(matrix: FormMatrix, productId: string | null): BranchStock[] {
  const product = matrix.products.find((entry) => entry.product_id === productId);
  if (!product) return [];
  const stocks = new Map(product.stocks.map((stock) => [stock.store_nbr, stock.current_stock]));
  return matrix.branches.flatMap((branch) => {
    const current = stocks.get(branch.store_nbr);
    return current == null ? [] : [{ storeNbr: branch.store_nbr, name: branch.name, current }];
  });
}

/** Keeps the chosen branch when the product is stocked there; a single branch fills itself in. */
export function pickProduct(form: MovementForm, matrix: FormMatrix, productId: string): MovementForm {
  const branches = branchStock(matrix, productId);
  const kept = branches.some((branch) => branch.storeNbr === form.storeNbr);
  return {
    ...form,
    productId,
    toStore: null,
    storeNbr: kept ? form.storeNbr : branches.length === 1 ? branches[0].storeNbr : null,
  };
}

/** Whole units from 1; "1.200" is read as 1200, "2,5" is refused. */
export function parseQuantity(text: string): number | null {
  const trimmed = text.trim();
  if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+)$/.test(trimmed)) return null;
  const value = Number(trimmed.replace(/\./g, ""));
  return value >= 1 && value <= GERAK_RULES.maxQuantity ? value : null;
}

/** The − and + buttons stay between 1 and the largest quantity. */
export function stepQuantity(text: string, delta: 1 | -1): string {
  const next = (parseQuantity(text) ?? 0) + delta;
  return String(Math.min(Math.max(1, next), GERAK_RULES.maxQuantity));
}

/**
 * Preview of "Setelah disimpan" from the stock on screen. The server counts
 * again under a lock, so this never decides whether the record is accepted.
 */
export function stockAfterSave(
  kind: RecordKind,
  current: number | null,
  quantity: number | null,
): { value: number; enough: true } | { value: null; enough: false } | null {
  if (current == null || quantity == null) return null;
  const value = kind === "in" ? current + quantity : current - quantity;
  return value < 0 ? { value: null, enough: false } : { value, enough: true };
}

export interface MovementFormErrors {
  productId?: "required";
  storeNbr?: "required";
  toStore?: "required";
  quantity?: "invalid";
  note?: "required" | "too_long";
}

export function movementFormErrors(form: MovementForm): MovementFormErrors {
  const errors: MovementFormErrors = {};
  if (form.productId == null) errors.productId = "required";
  if (form.storeNbr == null) errors.storeNbr = "required";
  if (form.kind === "transfer" && (form.toStore == null || form.toStore === form.storeNbr)) errors.toStore = "required";
  if (parseQuantity(form.quantity) == null) errors.quantity = "invalid";
  const note = form.note.trim();
  if (note === "") errors.note = "required";
  else if (note.length > GERAK_RULES.maxNote) errors.note = "too_long";
  return errors;
}

const KIND_TYPE = { in: "IN", out: "OUT", waste: "WASTE" } as const;

/** The request, or null while the form is incomplete. The server fills in who records it. */
export function movementPayload(
  form: MovementForm,
  clientId: string,
): StockMovementRequest | StockTransferRequest | null {
  const quantity = parseQuantity(form.quantity);
  if (form.productId == null || form.storeNbr == null || quantity == null) return null;
  if (Object.keys(movementFormErrors(form)).length > 0) return null;
  const record = { product_id: form.productId, quantity, reason: form.note.trim(), client_id: clientId };
  if (form.kind !== "transfer") return { ...record, store_nbr: form.storeNbr, movement_type: KIND_TYPE[form.kind] };
  return form.toStore == null ? null : { ...record, from_store: form.storeNbr, to_store: form.toStore };
}

export type MovementFailure =
  | { code: "not_enough"; available: number }
  | {
      code: "already_saved" | "no_stock_row" | "counted_enough" | "forbidden" | "session" | "invalid_input" | "network" | "server";
    };

/** `status` 0 means no answer: the record may or may not be saved, so the same `client_id` is sent again. */
export function classifyMovementError(status: number, body: unknown): MovementFailure {
  const detail = (body as { detail?: unknown } | undefined)?.detail;
  const { code, available } =
    detail && typeof detail === "object" ? (detail as { code?: unknown; available?: unknown }) : {};
  if (code === "STOK_TIDAK_CUKUP" && typeof available === "number") return { code: "not_enough", available };
  if (code === "CATATAN_SUDAH_DIPAKAI") return { code: "already_saved" };
  if (code === "STOK_TIDAK_DITEMUKAN") return { code: "no_stock_row" };
  if (code === "OPNAME_HARI_INI_PENUH") return { code: "counted_enough" };
  if (status === 0 || status === 502 || status === 503 || status === 504) return { code: "network" };
  if (status === 401) return { code: "session" };
  if (status === 403) return { code: "forbidden" };
  if (status === 422) return { code: "invalid_input" };
  return { code: "server" };
}
