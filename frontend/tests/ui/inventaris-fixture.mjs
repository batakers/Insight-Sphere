// R8 (SPEC 7, Tahap 1R): data tetap untuk Inventaris. Bentuknya sama dengan
// `GET /inventory/stock/matrix`; jawabannya dihitung tangan di
// inventaris-view.test.mjs.
//
// Aturan sel (SPEC R8): habis = stok ≤ 0, kritis = stok ≤ minimum,
// pesan ulang = minimum < stok ≤ batas pesan.
//
//                      Cempaka(1) Rawamangun(2) Pulogadung(3) Kelapa Gading(4)   Total
// Buku Gambar A4        0 habis    24            18 pesan       30                  72
// Gunting Kecil         —          —             —              —                    —
// Isi Staples No.10    30          22             4 kritis      25                  81
// Kertas HVS A4 70 gsm 23          66            14 pesan        2 kritis          105
// Lakban Bening 48 mm  40          16             9 pesan       —                   65
// Map Plastik ... F4    3 kritis   64            30 pesan        0 habis            97
// Pulpen ... Hitam     84         152            64             96                 396
// Spidol ... Hitam     22 pesan    36            19 pesan       12 (min 10, batas 8) 89
// Tinta Epson 003 ...   9          10             2 kritis       5 pesan            26
//
// Habis 2, kritis 4, pesan ulang 7, aman 18 (31 baris stok).

const cell = (store_nbr, current_stock, min_stock, reorder_point) => ({
  store_nbr,
  current_stock,
  min_stock,
  reorder_point,
});

const product = (fields, stocks) => ({
  product_id: `p-${fields.sku.toLowerCase()}`,
  category: null,
  unit: "pcs",
  supplier: null,
  image_url: null,
  ...fields,
  stocks,
});

export const BRANCHES = [
  { store_nbr: 1, name: "Cempaka Putih" },
  { store_nbr: 2, name: "Rawamangun" },
  { store_nbr: 3, name: "Pulogadung" },
  { store_nbr: 4, name: "Kelapa Gading" },
];

export const matrixPayload = {
  branches: BRANCHES,
  products: [
    product({ sku: "BGA4", name: "Buku Gambar A4", category: "Buku", price: 6_000, cost_price: 4_500, supplier: "CV Buku Pelajar" }, [
      cell(1, 0, 10, 20),
      cell(2, 24, 10, 20),
      cell(3, 18, 10, 20),
      cell(4, 30, 10, 20),
    ]),
    product({ sku: "GNT", name: "Gunting Kecil", category: "Alat tulis", price: 8_000, cost_price: 0 }, []),
    product({ sku: "STP10", name: "Isi Staples No.10", category: "Alat tulis", unit: "kotak", price: 3_500, cost_price: 2_500 }, [
      cell(1, 30, 6, 10),
      cell(2, 22, 6, 10),
      cell(3, 4, 6, 10),
      cell(4, 25, 6, 10),
    ]),
    product(
      {
        sku: "KRT-A4-70",
        name: "Kertas HVS A4 70 gsm",
        category: "Kertas",
        unit: "rim",
        price: 48_000,
        cost_price: 41_500,
        supplier: "PT Sinar Kertas",
        image_url: "https://example.test/hvs.png",
      },
      [cell(1, 23, 10, 20), cell(2, 66, 10, 20), cell(3, 14, 10, 20), cell(4, 2, 10, 20)],
    ),
    product({ sku: "LKB48", name: "Lakban Bening 48 mm", category: "Perekat", unit: "roll", price: 12_000, cost_price: 9_000 }, [
      cell(1, 40, 6, 10),
      cell(2, 16, 6, 10),
      cell(3, 9, 6, 10),
    ]),
    product({ sku: "MAP-F4", name: "Map Plastik Kancing F4", category: "Map", price: 2_500, cost_price: 1_500 }, [
      cell(1, 3, 24, 36),
      cell(2, 64, 24, 36),
      cell(3, 30, 24, 36),
      cell(4, 0, 24, 36),
    ]),
    product({ sku: "AE7-HTM", name: "Pulpen Standard AE7 Hitam", category: "Alat tulis", price: 2_500, cost_price: 1_800 }, [
      cell(1, 84, 24, 40),
      cell(2, 152, 24, 40),
      cell(3, 64, 24, 40),
      cell(4, 96, 24, 40),
    ]),
    product({ sku: "SPD-HTM", name: "Spidol Whiteboard Hitam", category: "Alat tulis", price: 9_000, cost_price: 6_500 }, [
      cell(1, 22, 12, 24),
      cell(2, 36, 12, 24),
      cell(3, 19, 12, 24),
      cell(4, 12, 10, 8),
    ]),
    product({ sku: "EPS003-BK", name: "Tinta Epson 003 Hitam", category: "Tinta", unit: "botol", price: 85_000, cost_price: 0 }, [
      cell(1, 9, 4, 6),
      cell(2, 10, 4, 6),
      cell(3, 2, 4, 6),
      cell(4, 5, 4, 6),
    ]),
  ],
};

/**
 * `GET /inventory/stock/summary` untuk data yang sama, dihitung tangan dengan aturan
 * backend (`determine_stock_status`, max_stock dianggap 500 sehingga tidak ada overstock).
 * Nilai = Σ stok × harga modal:
 *   72 × 4.500 + 81 × 2.500 + 105 × 41.500 + 65 × 9.000 + 97 × 1.500 + 396 × 1.800 + 89 × 6.500
 *   = 324.000 + 202.500 + 4.357.500 + 585.000 + 145.500 + 712.800 + 578.500 = 6.905.800
 */
export const stockSummary = {
  total_products: 31,
  safe: 20,
  low: 5,
  critical: 4,
  overstock: 0,
  out_of_stock: 2,
  total_inventory_value: 6_905_800,
};

/**
 * Ringkasan untuk cabang 3 (Pulogadung) saja: kritis Isi Staples dan Tinta, tanpa habis.
 * Nilai: 18 × 4.500 + 4 × 2.500 + 14 × 41.500 + 9 × 9.000 + 30 × 1.500 + 64 × 1.800 + 19 × 6.500
 *   = 81.000 + 10.000 + 581.000 + 81.000 + 45.000 + 115.200 + 123.500 = 1.036.700
 */
export const stockSummaryStore3 = {
  total_products: 8,
  critical: 2,
  out_of_stock: 0,
  total_inventory_value: 1_036_700,
};

/** Toko baru: cabang ada, barang belum ada. */
export const emptyPayload = { branches: [BRANCHES[0]], products: [] };
