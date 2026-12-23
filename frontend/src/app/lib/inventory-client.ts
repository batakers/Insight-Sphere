/**
 * Inventory API Client — Fase 3.
 *
 * Semua request lewat catch-all proxy /api/backend/[...path]
 * yang sudah inject Bearer token dari httpOnly cookie.
 *
 * Gunakan `api` dari @/app/lib/api.ts.
 */

import { api, toQuery } from "@/app/lib/api";

// ============================================================
// Backend response types
// ============================================================

export interface BackendProduct {
  id: string;
  sku: string;
  barcode?: string | null;
  name: string;
  family?: string | null;
  category?: string | null;
  unit?: string | null;
  base_price: number;
  default_price?: number | null;
  cost_price?: number | null;
  supplier?: string | null;
  is_active: boolean;
  image_url?: string | null;
  created_at: string;
  updated_at: string;
}

export interface BackendInventoryItem {
  id: string;           // inventory record ID
  product_id: string;   // product ID
  store_nbr: number;
  current_stock: number;
  min_stock: number;
  max_stock: number;
  reorder_point: number;
  location?: string | null;
  last_restock_date?: string | null;
  version: number;
  created_at: string;
  updated_at: string;

  // Computed by service layer
  status?: string | null;
  days_remaining?: number | null;
  product_name?: string | null;
  product_sku?: string | null;
  product_category?: string | null;
  product_family?: string | null;
  product_unit?: string | null;
  product_price?: number | null;
  product_image_url?: string | null;
}

export interface BackendStockSummary {
  total_products: number;
  safe: number;
  low: number;
  critical: number;
  overstock: number;
  out_of_stock: number;
  /** null for a cashier (SPEC 4.6). */
  total_inventory_value: number | null;
}

/** `GET /inventory/stock/matrix` (R8): active branches in scope, ordered by `store_nbr`. */
export interface StockMatrixBranch {
  store_nbr: number;
  name: string;
}

/** Stock of one product at one branch. The cell state is derived in `inventaris-view.ts`. */
export interface StockMatrixCell {
  store_nbr: number;
  current_stock: number;
  min_stock: number;
  reorder_point: number;
  /** Goes up with every stock change; a count sheet sends it back. */
  version: number;
}

export interface StockMatrixProduct {
  product_id: string;
  sku: string;
  /** Barcode on the packaging; null when not filled in. */
  barcode: string | null;
  name: string;
  category: string | null;
  unit: string | null;
  /** Kasir price: `default_price` when set, otherwise `base_price`. */
  price: number;
  /** Cost price; 0 means not filled in. */
  cost_price: number;
  supplier: string | null;
  /** Pieces per box when buying; null: bought per piece. */
  pack_size: number | null;
  image_url: string | null;
  /** Rows at branches in scope, ordered by `store_nbr`. A branch without a row is absent. */
  stocks: StockMatrixCell[];
}

/** Active products × active branches. Branch roles get only their own branch. */
export interface StockMatrixResponse {
  branches: StockMatrixBranch[];
  /** Active products, ordered by name. */
  products: StockMatrixProduct[];
}

/** One stock movement, newest first in the list. */
export interface StockMovementItem {
  id: string;
  movement_type: ListedMovementType;
  source: StockMovementSource;
  /** Signed: positive adds, negative takes away. */
  quantity: number;
  /** null for records older than this column. */
  stock_after: number | null;
  reason: string;
  /** Transaction id of a cashier sale. */
  reference_id: string | null;
  created_at: string;
  product_id: string;
  product_name: string;
  product_sku: string;
  product_unit: string | null;
  store_nbr: number;
  branch_name: string;
  performed_by: string | null;
  performed_by_name: string | null;
  /** The other branch of a transfer: where it goes when `quantity` is negative. */
  other_branch_name: string | null;
  /** Its stock after the transfer; in a list only while every branch is shown. */
  other_stock_after: number | null;
}

export interface StockMovementSummary {
  movement_type: ListedMovementType;
  count: number;
  /** Quantity × today's cost price, without a minus sign. */
  value: number;
  /** Records whose product has no cost price: not in `value`. */
  without_cost: number;
}

export interface StockMovementList {
  items: StockMovementItem[];
  total: number;
  /** Per type, for the same filters without `movement_type`. */
  summary: StockMovementSummary[];
}

export interface BackendFilterOptions {
  families: string[];
  categories: string[];
}

// ============================================================
// Request types
// ============================================================

/** Start stock of a product at one branch; above 0 the server also writes an IN record. */
export interface StockStartRequest {
  store_nbr: number;
  quantity: number;
  min_stock: number;
  reorder_point: number;
}

/** `POST /inventory/products`. The server fills the AI family from the category. */
export interface ProductCreateRequest {
  sku: string;
  barcode: string | null;
  name: string;
  category: string;
  unit: string;
  base_price: number;
  /** 0 means not filled in. */
  cost_price: number;
  supplier: string | null;
  pack_size: number | null;
  /** Branches that are absent do not sell the product. */
  initial_stocks: StockStartRequest[];
}

/** `PUT /inventory/products/{id}`: only the fields that change. */
export interface ProductUpdateRequest {
  name?: string;
  /** null clears it. */
  barcode?: string | null;
  category?: string;
  unit?: string;
  base_price?: number;
  cost_price?: number;
  supplier?: string | null;
  /** null clears it. */
  pack_size?: number | null;
  /** Together with `reorder_point`, for every branch in scope. */
  min_stock?: number;
  reorder_point?: number;
  /** Only branches without a stock row for this product. */
  initial_stocks?: StockStartRequest[];
}

export type StockMovementType = "IN" | "OUT" | "ADJUSTMENT" | "WASTE";
/** A transfer is one row in the list, with its own type. */
export type ListedMovementType = StockMovementType | "TRANSFER";
/** "staff": recorded by a person. "cashier": written by a sale. */
export type StockMovementSource = "staff" | "cashier";

/** `POST /inventory/stock/movement`. The server decides the sign and takes the recorder from the login. */
export interface StockMovementRequest {
  product_id: string;
  store_nbr: number;
  movement_type: StockMovementType;
  /** Always positive. ADJUSTMENT: the counted amount. */
  quantity: number;
  reason: string;
  /** Made once per record, so sending it again after a lost answer counts once. */
  client_id: string;
}

export type ImportRowStatus = "new" | "exists" | "error";

export interface ImportedRow {
  /** Row number in Excel. */
  row: number;
  sku: string | null;
  name: string | null;
  /** Only for a new item. */
  price: number | null;
  /** Start stock of every branch together; only for a new item. */
  stock: number | null;
  status: ImportRowStatus;
  problems: {
    column: string;
    code: "required" | "invalid" | "below_min" | "repeated" | "taken";
    /** The other row, or the item that has the barcode. */
    detail: string | null;
  }[];
}

export interface ProductImportReport {
  /** Set once saved; the failed rows are downloaded with it. */
  job_id: string | null;
  saved: number;
  /** Titles the server does not know: their contents are not used. */
  unknown_columns: string[];
  rows: ImportedRow[];
}

/** `POST /inventory/stock/transfer`: both branches change at once. */
export interface StockTransferRequest {
  product_id: string;
  from_store: number;
  to_store: number;
  quantity: number;
  reason: string;
  client_id: string;
}

/** Another branch that sells the item, with the stock of that item only. */
export interface TransferDestination {
  store_nbr: number;
  name: string;
  current_stock: number;
}

/** `POST /inventory/stock/count`: the counted items of one branch. */
export interface StockCountRequest {
  /** Made once per attempt, so sending it again after a lost answer counts once. */
  client_id: string;
  store_nbr: number;
  note: string;
  items: {
    product_id: string;
    quantity: number;
    /** `version` of the stock when the sheet opened. */
    version: number;
  }[];
}

/** Not saved: the stock changed since the sheet opened. */
export interface StockCountChanged {
  product_id: string;
  current_stock: number;
  version: number;
}

export interface StockCountResponse {
  saved: number;
  changed: StockCountChanged[];
}

export interface StockMovementQuery {
  /** WIB day; every day when absent. */
  day?: string;
  store_nbr?: number;
  movement_type?: ListedMovementType;
  source?: StockMovementSource;
  product_id?: string;
  search?: string;
  skip?: number;
  limit?: number;
}

// ============================================================
// API helpers
// ============================================================

export const fetchInventoryStock = (params?: { store_nbr?: number; limit?: number; skip?: number }) =>
  api<BackendInventoryItem[]>("/inventory/stock", {
    query: toQuery({
      store_nbr: params?.store_nbr,
      limit: params?.limit ?? 500,
      skip: params?.skip,
    }),
  });

export const fetchStockSummary = (store_nbr?: number) =>
  api<BackendStockSummary>("/inventory/stock/summary", {
    query: toQuery({ store_nbr }),
  });

/** Products × branches for Inventaris (R8), in two queries on the server whatever the branch count. */
export const fetchStockMatrix = (store_nbr?: number) =>
  api<StockMatrixResponse>("/inventory/stock/matrix", {
    query: toQuery({ store_nbr }),
  });

export const fetchFilterOptions = () =>
  api<BackendFilterOptions>("/inventory/products/filters");

export const createProduct = (data: ProductCreateRequest) =>
  api<BackendProduct>("/inventory/products", {
    method: "POST",
    body: data,
  });

export const updateProduct = (id: string, data: ProductUpdateRequest) =>
  api<BackendProduct>(`/inventory/products/${id}`, {
    method: "PUT",
    body: data,
  });

/** Check a workbook, or save its new items when `save` is true. */
export const importProducts = (file: File, save: boolean) => {
  const body = new FormData();
  body.append("file", file);
  return api<ProductImportReport>("/inventory/products/import", {
    method: "POST",
    query: { save },
    body,
    // Thousands of rows on a remote database.
    timeout: 120_000,
  });
};

/** Active items with their stock per branch, in the columns of the import template. */
export const downloadProductList = (store_nbr?: number) =>
  api<Blob, "blob">("/inventory/products/export", {
    query: toQuery({ store_nbr }),
    responseType: "blob",
    timeout: 60_000,
  });

export const downloadImportTemplate = () =>
  api<Blob, "blob">("/inventory/products/import/template", { responseType: "blob" });

/** The rows that failed, with the reason in the last column. */
export const downloadFailedImportRows = (jobId: string) =>
  api<Blob, "blob">(`/inventory/products/import/${jobId}/failed`, { responseType: "blob" });

export const softDeleteProduct = (id: string) =>
  api<{ message: string }>(`/inventory/products/${id}`, {
    method: "DELETE",
  });

/** Record stock in, used, broken, or counted. The answer carries the stock that remains. */
export const recordStockMovement = (data: StockMovementRequest) =>
  api<StockMovementItem>("/inventory/stock/movement", {
    method: "POST",
    body: data,
  });

/** Send stock to another branch. The answer carries the stock that remains at both. */
export const recordStockTransfer = (data: StockTransferRequest) =>
  api<StockMovementItem>("/inventory/stock/transfer", {
    method: "POST",
    body: data,
  });

/** Where this item can go from `from_store`. */
export const fetchTransferDestinations = (product_id: string, from_store: number) =>
  api<TransferDestination[]>("/inventory/stock/transfer/destinations", {
    query: toQuery({ product_id, from_store }),
  });

/** Save a count sheet. Items whose stock changed meanwhile come back in `changed`, unsaved. */
export const recordStockCount = (data: StockCountRequest) =>
  api<StockCountResponse>("/inventory/stock/count", {
    method: "POST",
    body: data,
  });

/** Movements of a day, branch, type, source, or product; filtered and paged on the server. */
export const fetchStockMovements = (query: StockMovementQuery) =>
  api<StockMovementList>("/inventory/stock/movements", {
    query: toQuery({ ...query }),
  });
