import { api, toQuery } from "./api";

export type RestockState = "out" | "critical" | "reorder";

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
}

export interface RestockResponse {
  date_from: string;
  date_to: string;
  /** Runs out first comes first. */
  items: RestockItem[];
}

export const fetchRestock = (storeNbr: number | null) =>
  api<RestockResponse>("/restock", { query: toQuery({ store_nbr: storeNbr }) });
