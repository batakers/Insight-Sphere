/**
 * Data contoh Pergerakan stok, hanya untuk mode demo (`isDemoDataEnabled()`).
 * Barang, harga modal, dan cabangnya sama dengan `demo/inventaris.ts`. Karena
 * daftar asli disaring dan dibagi halaman oleh server, `demoMovementList`
 * menjawab permintaan yang sama dari data contoh.
 */
import type {
  StockMovementItem,
  StockMovementList,
  StockMovementQuery,
  StockMovementType,
} from "@/app/lib/inventory-client";
import { todayWib } from "@/app/lib/shift-kas-view";
import { DEMO_INVENTARIS } from "./inventaris";

type DemoMovement = [
  daysAgo: number,
  time: string,
  type: StockMovementType,
  sku: string,
  storeNbr: number,
  quantity: number,
  stockAfter: number,
  note: string,
  person: string,
];

const STAFF: DemoMovement[] = [
  [0, "15:12", "OUT", "KRT-A4-70", 2, -4, 66, "Dipakai fotokopi", "Hadi Gunawan"],
  [0, "14:40", "IN", "KRT-A4-70", 2, 40, 70, "PT Sinar Kertas · SJ-2218", "Hadi Gunawan"],
  [0, "13:55", "WASTE", "KRT-F4-70", 2, -2, 20, "Kena air", "Hadi Gunawan"],
  [0, "13:20", "OUT", "EPS-003-BK", 4, -2, 5, "Isi printer kasir", "Dedi Saputra"],
  [0, "11:48", "OUT", "KRT-A4-70", 4, -3, 2, "Dipakai fotokopi", "Dedi Saputra"],
  [0, "11:05", "IN", "STP-10", 2, 12, 22, "CV Alat Tulis Jaya", "Hadi Gunawan"],
  [0, "10:30", "WASTE", "MAP-KCG-F4", 4, -3, 70, "Kancing lepas", "Dedi Saputra"],
  [0, "09:42", "OUT", "PLP-AE7-BK", 4, -2, 96, "Dipakai di meja layanan", "Dedi Saputra"],
  [0, "09:10", "IN", "KRT-F4-70", 2, 10, 22, "PT Sinar Kertas · SJ-2214", "Hadi Gunawan"],
  [0, "08:35", "OUT", "KRT-F4-70", 4, -4, 0, "Dipakai fotokopi", "Dedi Saputra"],
  [0, "08:20", "OUT", "STP-10", 4, -1, 25, "Dipakai penjilidan", "Dedi Saputra"],
  [1, "16:05", "IN", "PLP-AE7-BK", 4, 48, 98, "CV Alat Tulis Jaya", "Dedi Saputra"],
  [1, "10:15", "WASTE", "BKG-A4", 2, -1, 24, "Sampul sobek", "Hadi Gunawan"],
];

const CASHIER: DemoMovement[] = [
  [0, "14:31", "OUT", "PLP-AE7-BK", 2, -3, 152, "Penjualan kasir", "Dimas Prasetyo"],
  [0, "14:02", "OUT", "BKG-A4", 4, -2, 30, "Penjualan kasir", "Bayu Firmansyah"],
  [0, "13:37", "OUT", "MAP-KCG-F4", 2, -5, 64, "Penjualan kasir", "Lia Kartika"],
  [1, "15:48", "OUT", "KRT-A4-70", 2, -1, 30, "Penjualan kasir", "Dimas Prasetyo"],
];

const DAY_MS = 24 * 60 * 60_000;

function demoItem(movement: DemoMovement, index: number, source: StockMovementItem["source"]): StockMovementItem[] {
  const [daysAgo, time, type, sku, storeNbr, quantity, stockAfter, note, person] = movement;
  const product = DEMO_INVENTARIS.products.find((entry) => entry.sku === sku);
  const branch = DEMO_INVENTARIS.branches.find((entry) => entry.store_nbr === storeNbr);
  if (!product || !branch) return [];
  const id = `demo-${source}-${index + 1}`;
  return [
    {
      id,
      movement_type: type,
      source,
      quantity,
      stock_after: stockAfter,
      reason: note,
      reference_id: source === "cashier" ? `f1dc34${index + 10}-0000-4000-8000-000000000000` : null,
      created_at: `${todayWib(Date.now() - daysAgo * DAY_MS)}T${time}:00+07:00`,
      product_id: product.product_id,
      product_name: product.name,
      product_sku: product.sku,
      product_unit: product.unit,
      store_nbr: storeNbr,
      branch_name: branch.name,
      performed_by: null,
      performed_by_name: person,
      other_branch_name: null,
      other_stock_after: null,
    },
  ];
}

export const DEMO_STOCK_MOVEMENTS: StockMovementItem[] = [
  ...STAFF.flatMap((movement, index) => demoItem(movement, index, "staff")),
  ...CASHIER.flatMap((movement, index) => demoItem(movement, index, "cashier")),
];

export const DEMO_MOVEMENT_BRANCHES = DEMO_INVENTARIS.branches;

const TYPES: StockMovementType[] = ["IN", "OUT", "WASTE", "ADJUSTMENT"];

/** Same filters, order, and summary as `GET /inventory/stock/movements`. */
export function demoMovementList(query: StockMovementQuery): StockMovementList {
  const search = query.search?.toLowerCase() ?? "";
  const costs = new Map(DEMO_INVENTARIS.products.map((product) => [product.product_id, product.cost_price]));
  const matches = DEMO_STOCK_MOVEMENTS.filter(
    (item) =>
      (query.day == null || item.created_at.startsWith(query.day)) &&
      (query.store_nbr == null || item.store_nbr === query.store_nbr) &&
      (query.source == null || item.source === query.source) &&
      (query.product_id == null || item.product_id === query.product_id) &&
      (item.product_name.toLowerCase().includes(search) || item.product_sku.toLowerCase().includes(search)),
  ).sort((a, b) => b.created_at.localeCompare(a.created_at));
  const summary = TYPES.map((type) => {
    const rows = matches.filter((item) => item.movement_type === type);
    const value = rows.reduce((sum, item) => sum + Math.abs(item.quantity) * (costs.get(item.product_id) ?? 0), 0);
    return { movement_type: type, count: rows.length, value, without_cost: 0 };
  }).filter((entry) => entry.count > 0);
  const shown = matches.filter((item) => query.movement_type == null || item.movement_type === query.movement_type);
  const skip = query.skip ?? 0;
  return { items: shown.slice(skip, skip + (query.limit ?? 50)), total: shown.length, summary };
}
