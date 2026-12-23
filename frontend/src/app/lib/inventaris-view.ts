/**
 * Inventaris view rules (Ritma, R8)
 * =================================
 * Pure functions that turn `GET /inventory/stock/matrix` into what the
 * Inventaris page shows: cell states, totals, counts, the stock value at cost,
 * tabs, search, category, the "Paling kritis" sort, and pages. Components only
 * format and lay out; the rules live here and are tested in
 * `tests/ui/inventaris-view.test.mjs` against a fixed payload.
 *
 * Cell state (SPEC 7, R8), the same rule as `determine_stock_status` in the
 * backend stock summary, so habis + kritis = `critical + out_of_stock` (the
 * Beranda card and the sidebar badge):
 * - habis: stock ≤ 0
 * - kritis: stock ≤ min_stock
 * - pesan ulang: min_stock < stock ≤ reorder_point
 * - aman: above both
 * - none: the branch has no stock row for this product ("—")
 */
import type { StockMatrixBranch, StockMatrixCell, StockMatrixResponse } from "./inventory-client";

export type CellState = "habis" | "kritis" | "pesan_ulang" | "aman" | "none";
/** The states that mark a product for restock, most urgent first. */
export type ProblemState = "habis" | "kritis" | "pesan_ulang";

export const PROBLEM_STATES: readonly ProblemState[] = ["habis", "kritis", "pesan_ulang"];

export const INVENTARIS_RULES = {
  /** Rows per page (client-side; the whole matrix comes in one answer). */
  pageSize: 20,
} as const;

const STATE_RANK: Record<CellState, number> = { habis: 0, kritis: 1, pesan_ulang: 2, aman: 3, none: 4 };

/** One collator for every name comparison (sorting thousands of rows stays cheap). */
const COLLATOR = new Intl.Collator("id", { sensitivity: "base" });

/**
 * The mark that is not colour (SPEC 4.11): habis and kritis cells carry ▾, like
 * the red tier of the Beranda heatmap; habis also has a ring around its pill.
 */
export function cellMark(state: CellState): "▾" | null {
  return state === "habis" || state === "kritis" ? "▾" : null;
}

export function cellState(cell: StockMatrixCell | null | undefined): CellState {
  if (!cell) return "none";
  if (cell.current_stock <= 0) return "habis";
  if (cell.current_stock <= cell.min_stock) return "kritis";
  if (cell.current_stock <= cell.reorder_point) return "pesan_ulang";
  return "aman";
}

/** Who sees which branch columns. Branch roles see only their own branch. */
export interface InventarisAccess {
  storeScoped: boolean;
  storeNbr: number | null;
  /** Admin and owner: the branch chosen in the sidebar; empty = every branch. */
  picked?: number | null;
}

export interface ViewCell {
  storeNbr: number;
  branchName: string;
  state: CellState;
  /** null when the branch has no stock row for this product. */
  current: number | null;
  min: number | null;
  reorder: number | null;
}

export interface NumberRange {
  min: number;
  max: number;
}

export interface ProductRow {
  id: string;
  sku: string;
  barcode: string | null;
  name: string;
  /** Lowercased once in `buildInventarisView`, so search does not lowercase per keystroke. */
  searchName: string;
  searchSku: string;
  category: string | null;
  unit: string | null;
  price: number;
  /** null when the cost price is not filled in (0 in the API). */
  costPrice: number | null;
  supplier: string | null;
  /** null: bought per piece. */
  packSize: number | null;
  imageUrl: string | null;
  /** One cell per visible branch column, in column order. */
  cells: ViewCell[];
  /** Sum over the branches that have a row; null when none has ("—", not 0). */
  total: number | null;
  /** total × cost price; null without a cost price or without stock rows. */
  stockValue: number | null;
  counts: Record<ProblemState, number>;
  needsRestock: boolean;
  minRange: NumberRange | null;
  reorderRange: NumberRange | null;
  /** Sort key for "Paling kritis": worst state, then stock against its minimum. */
  urgency: { rank: number; ratio: number };
}

export type StockValue =
  | { kind: "full"; value: number }
  /** Only `covered` of the `stocked` products with stock have a cost price. */
  | { kind: "partial"; value: number; covered: number; stocked: number }
  | { kind: "none" };

export interface InventarisView {
  branches: StockMatrixBranch[];
  /** All products in API order (by name). */
  rows: ProductRow[];
  /** Distinct categories, sorted. */
  categories: string[];
  counts: {
    products: number;
    categories: number;
    /** Products with at least one habis, kritis, or pesan ulang cell. */
    needsRestock: number;
    habis: number;
    kritis: number;
    pesanUlang: number;
    /** habis + kritis cells: the number on the Beranda card and the sidebar badge. */
    alert: number;
  };
  stockValue: StockValue;
}

function rangeOf(values: number[]): NumberRange | null {
  if (values.length === 0) return null;
  return { min: Math.min(...values), max: Math.max(...values) };
}

/** "10" or "10–12"; "—" without data. */
export function formatRange(range: NumberRange | null): string {
  if (!range) return "—";
  return range.min === range.max ? String(range.min) : `${range.min}–${range.max}`;
}

export function visibleBranches(branches: StockMatrixBranch[], access: InventarisAccess): StockMatrixBranch[] {
  if (!access.storeScoped) {
    const { picked } = access;
    return picked == null ? branches : branches.filter((branch) => branch.store_nbr === picked);
  }
  return branches.filter((branch) => access.storeNbr != null && branch.store_nbr === access.storeNbr);
}

export interface InventarisViewOptions {
  /** Unit for a product without one (the backend column default), so rows never read "· min 10" alone. */
  fallbackUnit?: string | null;
}

export function buildInventarisView(
  matrix: StockMatrixResponse,
  access: InventarisAccess,
  options: InventarisViewOptions = {},
): InventarisView {
  const branches = visibleBranches(matrix.branches, access);
  const counts = { habis: 0, kritis: 0, pesanUlang: 0 };
  let value = 0;
  let stocked = 0;
  let covered = 0;

  const rows = matrix.products.map<ProductRow>((product) => {
    const byStore = new Map(product.stocks.map((stock) => [stock.store_nbr, stock]));
    const rowCounts: Record<ProblemState, number> = { habis: 0, kritis: 0, pesan_ulang: 0 };
    let total: number | null = null;
    let urgency = { rank: STATE_RANK.none, ratio: Number.POSITIVE_INFINITY };
    let hasStock = false;

    const cells = branches.map<ViewCell>((branch) => {
      const stock = byStore.get(branch.store_nbr) ?? null;
      const state = cellState(stock);
      if (stock) {
        total = (total ?? 0) + stock.current_stock;
        if (stock.current_stock > 0) hasStock = true;
        const key = { rank: STATE_RANK[state], ratio: stock.current_stock / Math.max(stock.min_stock, 1) };
        if (key.rank < urgency.rank || (key.rank === urgency.rank && key.ratio < urgency.ratio)) urgency = key;
      }
      if (state === "habis" || state === "kritis" || state === "pesan_ulang") rowCounts[state] += 1;
      return {
        storeNbr: branch.store_nbr,
        branchName: branch.name,
        state,
        current: stock ? stock.current_stock : null,
        min: stock ? stock.min_stock : null,
        reorder: stock ? stock.reorder_point : null,
      };
    });

    counts.habis += rowCounts.habis;
    counts.kritis += rowCounts.kritis;
    counts.pesanUlang += rowCounts.pesan_ulang;

    const costPrice = product.cost_price > 0 ? product.cost_price : null;
    const rowTotal: number | null = total;
    // Same formula as the backend summary: Σ stock × cost price over the rows.
    if (costPrice != null && rowTotal != null) value += rowTotal * costPrice;
    if (hasStock) {
      stocked += 1;
      if (costPrice != null) covered += 1;
    }

    const withRows = cells.filter((cell) => cell.current != null);
    return {
      id: product.product_id,
      sku: product.sku,
      barcode: product.barcode ?? null,
      name: product.name,
      searchName: product.name.toLocaleLowerCase("id"),
      searchSku: product.sku.toLocaleLowerCase("id"),
      category: product.category?.trim() ? product.category : null,
      unit: product.unit?.trim() ? product.unit : (options.fallbackUnit ?? null),
      price: product.price,
      costPrice,
      supplier: product.supplier?.trim() ? product.supplier : null,
      packSize: product.pack_size ?? null,
      imageUrl: product.image_url?.trim() ? product.image_url : null,
      cells,
      total: rowTotal,
      stockValue: costPrice != null && rowTotal != null ? rowTotal * costPrice : null,
      counts: rowCounts,
      needsRestock: rowCounts.habis + rowCounts.kritis + rowCounts.pesan_ulang > 0,
      minRange: rangeOf(withRows.map((cell) => cell.min as number)),
      reorderRange: rangeOf(withRows.map((cell) => cell.reorder as number)),
      urgency,
    };
  });

  const categories = [...new Set(rows.map((row) => row.category).filter((c): c is string => c != null))].sort(
    COLLATOR.compare,
  );

  let stockValue: StockValue;
  if (stocked === 0 || covered === 0) stockValue = { kind: "none" };
  else if (covered === stocked) stockValue = { kind: "full", value };
  else stockValue = { kind: "partial", value, covered, stocked };

  return {
    branches,
    rows,
    categories,
    counts: {
      products: rows.length,
      categories: categories.length,
      needsRestock: rows.filter((row) => row.needsRestock).length,
      habis: counts.habis,
      kritis: counts.kritis,
      pesanUlang: counts.pesanUlang,
      alert: counts.habis + counts.kritis,
    },
    stockValue,
  };
}

/* ---------------------------------------------------------------------------
 * Tabs, filters, sort, pages
 * -------------------------------------------------------------------------*/

export type InventarisTab = "all" | "restock";
export type InventarisSort = "critical" | "name";

export interface InventarisFilter {
  tab: InventarisTab;
  query: string;
  /** null = all categories. */
  category: string | null;
  sort: InventarisSort;
}

export const DEFAULT_INVENTARIS_FILTER: InventarisFilter = { tab: "all", query: "", category: null, sort: "critical" };

const byName = (a: ProductRow, b: ProductRow) => COLLATOR.compare(a.name, b.name);

/**
 * "Paling kritis": the worst cell first (habis, kritis, pesan ulang, aman, no
 * stock), then the lowest stock against its minimum, then more habis, kritis,
 * and pesan ulang cells, then the name.
 */
function byUrgency(a: ProductRow, b: ProductRow): number {
  return (
    a.urgency.rank - b.urgency.rank ||
    a.urgency.ratio - b.urgency.ratio ||
    b.counts.habis - a.counts.habis ||
    b.counts.kritis - a.counts.kritis ||
    b.counts.pesan_ulang - a.counts.pesan_ulang ||
    byName(a, b)
  );
}

/**
 * `needle` is already trimmed and lowercased (once per filter, not per row). A
 * barcode counts only as a whole: parts of it look like numbers in other names.
 */
function matchesNeedle(row: ProductRow, needle: string): boolean {
  return (
    !needle ||
    row.searchName.includes(needle) ||
    row.searchSku.includes(needle) ||
    row.barcode?.toLocaleLowerCase("id") === needle
  );
}

export function matchesQuery(row: ProductRow, query: string): boolean {
  return matchesNeedle(row, query.trim().toLocaleLowerCase("id"));
}

export function filterRows(rows: ProductRow[], filter: InventarisFilter): ProductRow[] {
  const needle = filter.query.trim().toLocaleLowerCase("id");
  const result = rows.filter(
    (row) =>
      (filter.tab === "all" || row.needsRestock) &&
      (filter.category == null || row.category === filter.category) &&
      matchesNeedle(row, needle),
  );
  return result.sort(filter.sort === "name" ? byName : byUrgency);
}

/** Search or category narrows the list (the tab alone is not a filter to clear). */
export function isFiltered(filter: InventarisFilter): boolean {
  return filter.query.trim() !== "" || filter.category != null;
}

export interface PageSlice<T> {
  items: T[];
  /** 1-based, clamped to the available pages. */
  page: number;
  pageCount: number;
  /** 1-based position of the first and last row shown; 0 when empty. */
  from: number;
  to: number;
  total: number;
}

export function paginate<T>(rows: T[], page: number, pageSize: number = INVENTARIS_RULES.pageSize): PageSlice<T> {
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const current = Math.min(Math.max(1, Math.floor(page) || 1), pageCount);
  const start = (current - 1) * pageSize;
  const items = rows.slice(start, start + pageSize);
  return {
    items,
    page: current,
    pageCount,
    from: items.length ? start + 1 : 0,
    to: start + items.length,
    total: rows.length,
  };
}

export type InventarisEmptyKind = "store" | "no_branches" | "filter" | "restock_none";

/** Which empty state to show, or null when there are rows. */
export function inventarisEmptyKind(
  view: InventarisView,
  filter: InventarisFilter,
  resultCount: number,
): InventarisEmptyKind | null {
  if (view.rows.length === 0) return "store";
  if (view.branches.length === 0) return "no_branches";
  if (resultCount > 0) return null;
  if (isFiltered(filter)) return "filter";
  return filter.tab === "restock" ? "restock_none" : null;
}

/** A branch role without a branch would only get 403: do not ask (review R8). */
export function shouldFetchMatrix(access: InventarisAccess): boolean {
  return !(access.storeScoped && access.storeNbr == null);
}

export type InventarisScreen = "loading" | "error" | "no_branches" | "data";

/**
 * What the page shows. A branch role without a branch, or a 403 from the
 * server, is the "no active branch" state and never "cannot reach the server",
 * because retrying cannot fix it. With data on screen a failed refresh keeps
 * the old numbers (the page adds one note on top).
 */
export function inventarisScreen(input: {
  access: InventarisAccess;
  hasData: boolean;
  isLoading: boolean;
  isError: boolean;
  /** HTTP status of the failed request; null for a network error. */
  errorStatus: number | null;
}): InventarisScreen {
  if (!shouldFetchMatrix(input.access)) return "no_branches";
  if (input.isError && input.errorStatus === 403) return "no_branches";
  if (input.hasData) return "data";
  if (input.isError) return "error";
  return "loading";
}

/** Roving tabindex for the tablist: the tab to focus and select, or null. */
export function tabKeyTarget(key: string, index: number, count: number): number | null {
  if (count <= 0) return null;
  if (key === "ArrowRight") return (index + 1) % count;
  if (key === "ArrowLeft") return (index - 1 + count) % count;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return null;
}

/* ---------------------------------------------------------------------------
 * Panel and phone list
 * -------------------------------------------------------------------------*/

export interface ProblemChip {
  state: ProblemState;
  branches: string[];
}

/** Problem branches grouped by state, most urgent first (panel chips, phone rows). */
export function problemChips(row: ProductRow): ProblemChip[] {
  return PROBLEM_STATES.map((state) => ({
    state,
    branches: row.cells.filter((cell) => cell.state === state).map((cell) => cell.branchName),
  })).filter((chip) => chip.branches.length > 0);
}
