import { api, toQuery } from "./api";

export type RestockState = "out" | "critical" | "reorder" | "safe";

/** One product in one branch that needs buying; every number comes from the server (SPEC 4.7). */
export interface RestockItem {
  product_id: string;
  sku: string;
  name: string;
  category: string;
  unit: string;
  supplier: string | null;
  store_nbr: number;
  branch_name: string;
  state: RestockState;
  current_stock: number;
  min_stock: number;
  /** null: bought per piece. */
  pack_size: number | null;
  /** Sold per week after refunds, oldest first. */
  weeks: number[];
  weekly_average: number;
  two_weeks: number;
  needed: number;
  quantity: number;
  /** null: nothing sold, so there is no estimate. */
  days_left: number | null;
  /** null: not filled in. */
  cost_price: number | null;
  cost: number | null;
  /** Other branches with more than they need, most first. Empty for a stock manager. */
  other_branches: BranchWithSpare[];
}

export interface BranchWithSpare {
  store_nbr: number;
  name: string;
  current_stock: number;
  spare: number;
}

export interface RestockResponse {
  date_from: string;
  date_to: string;
  /** Runs out first comes first; at most 1,000. */
  items: RestockItem[];
  /** Everything that needs buying, also what is not in `items`. */
  total_items: number;
}

export const fetchRestock = (storeNbr: number | null) =>
  api<RestockResponse>("/restock", { query: toQuery({ store_nbr: storeNbr }) });

/** The chosen items as an Excel file, sorted by supplier. Nothing is recorded. */
export const downloadShoppingList = (items: readonly Pick<RestockItem, "product_id" | "store_nbr" | "quantity">[]) =>
  api<Blob, "blob">("/restock/shopping-list", {
    method: "POST",
    body: { items: items.map(({ product_id, store_nbr, quantity }) => ({ product_id, store_nbr, quantity })) },
    responseType: "blob",
    timeout: 60_000,
  });
