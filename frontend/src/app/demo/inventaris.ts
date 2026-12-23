/**
 * Data contoh Inventaris (R8), hanya untuk mode demo (`isDemoDataEnabled()`).
 *
 * Satu set angka dengan Beranda contoh (`demo/dashboard.ts`, SPEC 4.11):
 * 12 barang × 10 cabang = 120 baris stok, 3 sel habis + 4 sel kritis = kartu
 * "Stok kritis 7 di 4 cabang", dan nilai stok harga modal Rp 48,50 jt.
 * Kecocokannya dicek di `tests/ui/inventaris-demo.test.mjs`.
 */
import type { StockMatrixResponse } from "@/app/lib/inventory-client";

const BRANCH_NAMES = [
  "Cempaka Putih",
  "Rawamangun",
  "Pulogadung",
  "Kelapa Gading",
  "Bekasi Barat",
  "Bekasi Timur",
  "Jatinegara",
  "Matraman",
  "Pondok Kelapa",
  "Duren Sawit",
];

type DemoRow = {
  sku: string;
  name: string;
  category: string;
  unit: string;
  price: number;
  cost: number;
  supplier: string | null;
  min: number;
  reorder: number;
  /** Stock per branch 1-10. */
  stock: number[];
};

const ROWS: DemoRow[] = [
  { sku: "BKG-A4", name: "Buku Gambar A4", category: "Buku", unit: "pcs", price: 6_000, cost: 4_500, supplier: "CV Buku Pelajar", min: 10, reorder: 20, stock: [0, 24, 18, 30, 22, 26, 27, 21, 25, 28] },
  { sku: "MAP-KCG-F4", name: "Map Plastik Kancing F4", category: "Map & arsip", unit: "pcs", price: 2_500, cost: 1_600, supplier: "CV Arsip Rapi", min: 24, reorder: 36, stock: [3, 64, 52, 70, 58, 30, 61, 56, 55, 66] },
  { sku: "KRT-A4-70", name: "Kertas HVS A4 70 gsm", category: "Kertas", unit: "rim", price: 48_000, cost: 41_500, supplier: "PT Sinar Kertas", min: 10, reorder: 20, stock: [23, 66, 26, 2, 41, 14, 33, 29, 35, 44] },
  { sku: "KRT-F4-70", name: "Kertas HVS F4 70 gsm", category: "Kertas", unit: "rim", price: 52_000, cost: 45_000, supplier: "PT Sinar Kertas", min: 8, reorder: 14, stock: [18, 20, 16, 0, 21, 17, 19, 12, 22, 24] },
  { sku: "EPS-003-BK", name: "Tinta Epson 003 Hitam", category: "Tinta", unit: "botol", price: 85_000, cost: 68_000, supplier: "PT Warna Prima", min: 4, reorder: 6, stock: [9, 10, 0, 5, 10, 9, 11, 9, 10, 12] },
  { sku: "PLP-AE7-BK", name: "Pulpen Standard AE7 Hitam", category: "Alat tulis", unit: "pcs", price: 2_500, cost: 1_800, supplier: "CV Alat Tulis Jaya", min: 24, reorder: 36, stock: [84, 152, 64, 96, 88, 14, 75, 70, 81, 90] },
  { sku: "STP-10", name: "Isi Staples No.10", category: "Alat tulis", unit: "kotak", price: 3_500, cost: 2_800, supplier: "CV Alat Tulis Jaya", min: 6, reorder: 10, stock: [30, 22, 4, 25, 19, 16, 24, 18, 21, 26] },
  { sku: "BKT-SDU-38", name: "Buku Tulis SiDU 38 lembar", category: "Buku", unit: "pcs", price: 4_000, cost: 2_900, supplier: "CV Buku Pelajar", min: 20, reorder: 24, stock: [120, 96, 70, 110, 84, 58, 250, 22, 90, 105] },
  { sku: "LKB-48", name: "Lakban Bening 48 mm", category: "Perekat", unit: "roll", price: 12_000, cost: 8_500, supplier: null, min: 6, reorder: 10, stock: [40, 16, 14, 18, 15, 13, 17, 14, 16, 9] },
  { sku: "SPD-WB-BK", name: "Spidol Whiteboard Snowman Hitam", category: "Alat tulis", unit: "pcs", price: 9_000, cost: 6_500, supplier: "CV Alat Tulis Jaya", min: 12, reorder: 24, stock: [48, 36, 30, 22, 40, 19, 33, 28, 31, 37] },
  { sku: "AMP-CKL-F4", name: "Amplop Coklat F4", category: "Map & arsip", unit: "pcs", price: 500, cost: 350, supplier: "CV Arsip Rapi", min: 50, reorder: 80, stock: [200, 180, 150, 220, 160, 140, 210, 170, 190, 175] },
  { sku: "KRT-FOTO-A4", name: "Kertas Foto Glossy A4", category: "Kertas", unit: "pak", price: 62_000, cost: 49_150, supplier: "PT Warna Prima", min: 6, reorder: 10, stock: [25, 22, 19, 28, 21, 18, 26, 20, 24, 24] },
];

export const DEMO_INVENTARIS: StockMatrixResponse = {
  branches: BRANCH_NAMES.map((name, index) => ({ store_nbr: index + 1, name })),
  products: ROWS.map((row) => ({
    product_id: `demo-${row.sku.toLowerCase()}`,
    sku: row.sku,
    barcode: null,
    name: row.name,
    category: row.category,
    unit: row.unit,
    price: row.price,
    cost_price: row.cost,
    supplier: row.supplier,
    pack_size: null,
    image_url: null,
    stocks: row.stock.map((current, index) => ({
      store_nbr: index + 1,
      current_stock: current,
      min_stock: row.min,
      reorder_point: row.reorder,
      version: 1,
    })),
  })).sort((a, b) => a.name.localeCompare(b.name, "id", { sensitivity: "base" })),
};
