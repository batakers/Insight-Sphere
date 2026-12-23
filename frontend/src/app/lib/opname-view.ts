/**
 * Stock opname rules (SPEC 4.6, Tahap 3)
 * ======================================
 * Pure functions between the stock matrix and `POST /inventory/stock/count`:
 * the count sheet, what may be typed, the review, and what stays on the sheet
 * after saving. The sheet never shows the system stock; the review does, for
 * counted items only. Tested in `tests/ui/opname.test.mjs`.
 *
 * No value imports (types only), so `node --test` can load this file.
 */
import type { StockCountChanged, StockCountRequest, StockMatrixResponse } from "./inventory-client";

/** Same limit as the server (`StockCountItem`). */
const MAX_COUNT = 1_000_000;

export type CountScope = { kind: "all" } | { kind: "category"; category: string } | { kind: "product"; productId: string };

export interface CountLine {
  productId: string;
  name: string;
  sku: string;
  unit: string | null;
  /** Stock when the sheet opened. */
  system: number;
  /** Goes back to the server, which refuses the count when the stock changed since. */
  version: number;
  /** As typed; empty means not counted. */
  counted: string;
  /** The stock changed while counting, so this item is counted again. */
  recount: boolean;
}

/** Items of one branch in the matrix order (by name), nothing counted yet. */
export function buildSheet(matrix: StockMatrixResponse, storeNbr: number, scope: CountScope): CountLine[] {
  return matrix.products.flatMap((product) => {
    if (scope.kind === "category" && product.category !== scope.category) return [];
    if (scope.kind === "product" && product.product_id !== scope.productId) return [];
    const stock = product.stocks.find((entry) => entry.store_nbr === storeNbr);
    if (!stock) return [];
    return [
      {
        productId: product.product_id,
        name: product.name,
        sku: product.sku,
        unit: product.unit?.trim() || null,
        system: stock.current_stock,
        version: stock.version,
        counted: "",
        recount: false,
      },
    ];
  });
}

export interface SheetCategory {
  name: string;
  items: number;
}

/** Categories with at least one item at this branch, sorted by name. */
export function sheetCategories(matrix: StockMatrixResponse, storeNbr: number): SheetCategory[] {
  const items = new Map<string, number>();
  for (const product of matrix.products) {
    if (!product.category || !product.stocks.some((stock) => stock.store_nbr === storeNbr)) continue;
    items.set(product.category, (items.get(product.category) ?? 0) + 1);
  }
  return [...items].map(([name, count]) => ({ name, items: count })).sort((a, b) => a.name.localeCompare(b.name, "id"));
}

/** Whole units from 0; "1.200" is read as 1200. */
export function parseCount(text: string): number | null {
  const trimmed = text.trim();
  if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+)$/.test(trimmed)) return null;
  const value = Number(trimmed.replace(/\./g, ""));
  return value <= MAX_COUNT ? value : null;
}

const isFilled = (line: CountLine) => line.counted.trim() !== "";

export interface SheetProgress {
  total: number;
  counted: number;
  /** Items with something typed that is not a count. */
  invalid: string[];
}

export function sheetProgress(lines: readonly CountLine[]): SheetProgress {
  const filled = lines.filter(isFilled);
  const invalid = filled.filter((line) => parseCount(line.counted) == null).map((line) => line.productId);
  return { total: lines.length, counted: filled.length - invalid.length, invalid };
}

export interface CountDifference {
  line: CountLine;
  counted: number;
  /** Counted − system: negative means goods are missing. */
  difference: number;
}

export interface CountReview {
  /** Largest difference first. */
  differences: CountDifference[];
  counted: number;
  matched: number;
  uncounted: number;
}

export function reviewSheet(lines: readonly CountLine[]): CountReview {
  const checked = lines.flatMap((line) => {
    const counted = parseCount(line.counted);
    return counted == null ? [] : [{ line, counted, difference: counted - line.system }];
  });
  const differences = checked
    .filter((entry) => entry.difference !== 0)
    .sort((a, b) => Math.abs(b.difference) - Math.abs(a.difference));
  return {
    differences,
    counted: checked.length,
    matched: checked.length - differences.length,
    uncounted: lines.length - checked.length,
  };
}

/** The request, or null while nothing is counted or something typed is not a count. */
export function countPayload(input: {
  lines: readonly CountLine[];
  storeNbr: number;
  note: string;
  clientId: string;
}): StockCountRequest | null {
  const progress = sheetProgress(input.lines);
  if (progress.counted === 0 || progress.invalid.length > 0) return null;
  return {
    client_id: input.clientId,
    store_nbr: input.storeNbr,
    note: input.note.trim(),
    items: input.lines.flatMap((line) => {
      const quantity = parseCount(line.counted);
      return quantity == null ? [] : [{ product_id: line.productId, quantity, version: line.version }];
    }),
  };
}

/** Saved items leave the sheet. Items whose stock changed come first, empty, with the new stock. */
export function afterSave(lines: readonly CountLine[], changed: readonly StockCountChanged[]): CountLine[] {
  const fresh = new Map(changed.map((entry) => [entry.product_id, entry]));
  const again = lines.flatMap((line) => {
    const now = fresh.get(line.productId);
    return now ? [{ ...line, system: now.current_stock, version: now.version, counted: "", recount: true }] : [];
  });
  return [...again, ...lines.filter((line) => !fresh.has(line.productId) && !isFilled(line))];
}

export function filterLines(lines: readonly CountLine[], query: string): readonly CountLine[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return lines;
  return lines.filter((line) => line.name.toLowerCase().includes(needle) || line.sku.toLowerCase().includes(needle));
}
