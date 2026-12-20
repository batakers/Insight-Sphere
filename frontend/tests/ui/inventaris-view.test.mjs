import assert from "node:assert/strict";
import test from "node:test";

import { BRANCHES, emptyPayload, matrixPayload, stockSummary, stockSummaryStore3 } from "./inventaris-fixture.mjs";

// R8 (SPEC 7, Tahap 1R): aturan Inventaris diuji lewat helper murni yang juga
// dipakai halaman, terhadap data tetap dengan jawaban yang dihitung tangan.

const view = await import("../../src/app/lib/inventaris-view.ts");
const {
  buildInventarisView,
  cellMark,
  cellState,
  filterRows,
  formatRange,
  INVENTARIS_RULES,
  inventarisEmptyKind,
  inventarisScreen,
  isFiltered,
  paginate,
  problemChips,
  shouldFetchMatrix,
  tabKeyTarget,
} = view;

const ALL = { storeScoped: false, storeNbr: null };
const DEFAULT_FILTER = { tab: "all", query: "", category: null, sort: "critical" };
const names = (rows) => rows.map((row) => row.name);
const byName = (built, name) => built.rows.find((row) => row.name === name);

test("R8 cell states: habis ≤ 0, kritis ≤ minimum, pesan ulang ≤ batas pesan", () => {
  const c = (current_stock, min_stock, reorder_point) => ({ store_nbr: 1, current_stock, min_stock, reorder_point });

  assert.equal(cellState(c(0, 10, 20)), "habis");
  assert.equal(cellState(c(-2, 10, 20)), "habis");
  assert.equal(cellState(c(0, 0, 0)), "habis");
  assert.equal(cellState(c(1, 10, 20)), "kritis");
  assert.equal(cellState(c(10, 10, 20)), "kritis"); // tepat minimum
  assert.equal(cellState(c(11, 10, 20)), "pesan_ulang");
  assert.equal(cellState(c(20, 10, 20)), "pesan_ulang"); // tepat batas pesan
  assert.equal(cellState(c(21, 10, 20)), "aman");
  assert.equal(cellState(c(3, 5, 2)), "kritis"); // batas pesan di bawah minimum
  assert.equal(cellState(c(6, 5, 5)), "aman"); // batas pesan = minimum: tidak ada pesan ulang
  assert.equal(cellState(c(1, 0, 0)), "aman");
  assert.equal(cellState(null), "none"); // tanpa baris stok di cabang itu
  assert.equal(cellState(undefined), "none");
});

test("R8 table: one cell per branch column, aligned, with the total", () => {
  const built = buildInventarisView(matrixPayload, ALL);

  assert.deepEqual(built.branches, BRANCHES);
  assert.deepEqual(names(built.rows), [
    "Buku Gambar A4",
    "Gunting Kecil",
    "Isi Staples No.10",
    "Kertas HVS A4 70 gsm",
    "Lakban Bening 48 mm",
    "Map Plastik Kancing F4",
    "Pulpen Standard AE7 Hitam",
    "Spidol Whiteboard Hitam",
    "Tinta Epson 003 Hitam",
  ]);

  const hvs = byName(built, "Kertas HVS A4 70 gsm");
  assert.deepEqual(
    hvs.cells.map((cell) => [cell.storeNbr, cell.branchName, cell.state, cell.current]),
    [
      [1, "Cempaka Putih", "aman", 23],
      [2, "Rawamangun", "aman", 66],
      [3, "Pulogadung", "pesan_ulang", 14],
      [4, "Kelapa Gading", "kritis", 2],
    ],
  );
  assert.equal(hvs.total, 105);

  const lakban = byName(built, "Lakban Bening 48 mm");
  assert.deepEqual(lakban.cells.map((cell) => [cell.state, cell.current]), [
    ["aman", 40],
    ["aman", 16],
    ["pesan_ulang", 9],
    ["none", null],
  ]);
  assert.equal(lakban.total, 65);

  const totals = Object.fromEntries(built.rows.map((row) => [row.name, row.total]));
  assert.deepEqual(totals, {
    "Buku Gambar A4": 72,
    "Gunting Kecil": null, // tanpa baris stok: "—", bukan 0
    "Isi Staples No.10": 81,
    "Kertas HVS A4 70 gsm": 105,
    "Lakban Bening 48 mm": 65,
    "Map Plastik Kancing F4": 97,
    "Pulpen Standard AE7 Hitam": 396,
    "Spidol Whiteboard Hitam": 89,
    "Tinta Epson 003 Hitam": 26,
  });
});

test("R8 header and legend counts; habis + kritis equals the stock summary", () => {
  const built = buildInventarisView(matrixPayload, ALL);

  assert.deepEqual(built.counts, {
    products: 9,
    categories: 6,
    needsRestock: 7,
    habis: 2,
    kritis: 4,
    pesanUlang: 7,
    alert: 6,
  });
  // Same number as the Beranda card and the sidebar badge.
  assert.equal(built.counts.alert, stockSummary.critical + stockSummary.out_of_stock);
  assert.deepEqual(built.categories, ["Alat tulis", "Buku", "Kertas", "Map", "Perekat", "Tinta"]);
});

test("R8 stock value at cost: shown with its coverage when some products lack a cost price", () => {
  const built = buildInventarisView(matrixPayload, ALL);
  // Tinta has stock but no cost price; Gunting has no stock at all.
  assert.deepEqual(built.stockValue, { kind: "partial", value: 6_905_800, covered: 7, stocked: 8 });
  assert.equal(built.stockValue.value, stockSummary.total_inventory_value);

  const allCosted = {
    ...matrixPayload,
    products: matrixPayload.products.map((p) => (p.sku === "EPS003-BK" ? { ...p, cost_price: 70_000 } : p)),
  };
  // + 26 × 70.000 = 1.820.000
  assert.deepEqual(buildInventarisView(allCosted, ALL).stockValue, { kind: "full", value: 8_725_800 });

  const noCost = { ...matrixPayload, products: matrixPayload.products.map((p) => ({ ...p, cost_price: 0 })) };
  assert.deepEqual(buildInventarisView(noCost, ALL).stockValue, { kind: "none" });
  assert.deepEqual(buildInventarisView(emptyPayload, ALL).stockValue, { kind: "none" });
});

test("R8 sort 'Paling kritis': worst cell first, then the lowest stock against its minimum", () => {
  const built = buildInventarisView(matrixPayload, ALL);
  const rows = filterRows(built.rows, DEFAULT_FILTER);

  assert.deepEqual(names(rows), [
    "Map Plastik Kancing F4", // habis, plus kritis
    "Buku Gambar A4", // habis
    "Kertas HVS A4 70 gsm", // kritis 2/10
    "Tinta Epson 003 Hitam", // kritis 2/4
    "Isi Staples No.10", // kritis 4/6
    "Lakban Bening 48 mm", // pesan ulang 9/6
    "Spidol Whiteboard Hitam", // pesan ulang 19/12
    "Pulpen Standard AE7 Hitam", // aman 64/24
    "Gunting Kecil", // tanpa stok
  ]);

  assert.deepEqual(names(filterRows(built.rows, { ...DEFAULT_FILTER, sort: "name" })), names(built.rows));
});

test("R8 tabs and filters: Perlu restok, search by name or SKU, Kategori", () => {
  const built = buildInventarisView(matrixPayload, ALL);
  const run = (filter) => names(filterRows(built.rows, { ...DEFAULT_FILTER, ...filter }));

  assert.deepEqual(run({ tab: "restock" }), [
    "Map Plastik Kancing F4",
    "Buku Gambar A4",
    "Kertas HVS A4 70 gsm",
    "Tinta Epson 003 Hitam",
    "Isi Staples No.10",
    "Lakban Bening 48 mm",
    "Spidol Whiteboard Hitam",
  ]);
  assert.deepEqual(run({ query: "hitam" }), ["Tinta Epson 003 Hitam", "Spidol Whiteboard Hitam", "Pulpen Standard AE7 Hitam"]);
  assert.deepEqual(run({ query: "krt-a4" }), ["Kertas HVS A4 70 gsm"]);
  assert.deepEqual(run({ query: "  HVS  " }), ["Kertas HVS A4 70 gsm"]);
  assert.deepEqual(run({ category: "Alat tulis" }), [
    "Isi Staples No.10",
    "Spidol Whiteboard Hitam",
    "Pulpen Standard AE7 Hitam",
    "Gunting Kecil",
  ]);
  assert.deepEqual(run({ tab: "restock", category: "Alat tulis" }), ["Isi Staples No.10", "Spidol Whiteboard Hitam"]);
  assert.deepEqual(run({ query: "zzz" }), []);

  assert.equal(isFiltered(DEFAULT_FILTER), false);
  assert.equal(isFiltered({ ...DEFAULT_FILTER, tab: "restock" }), false);
  assert.equal(isFiltered({ ...DEFAULT_FILTER, query: "  " }), false);
  assert.equal(isFiltered({ ...DEFAULT_FILTER, query: "hvs" }), true);
  assert.equal(isFiltered({ ...DEFAULT_FILTER, category: "Kertas" }), true);
});

test("R8 branch roles see only their own branch column", () => {
  const built = buildInventarisView(matrixPayload, { storeScoped: true, storeNbr: 3 });

  assert.deepEqual(built.branches, [{ store_nbr: 3, name: "Pulogadung" }]);
  assert.deepEqual(byName(built, "Buku Gambar A4").cells.map((cell) => [cell.storeNbr, cell.state, cell.current]), [
    [3, "pesan_ulang", 18],
  ]);
  assert.equal(byName(built, "Buku Gambar A4").total, 18);
  assert.equal(byName(built, "Gunting Kecil").total, null);
  assert.deepEqual(built.counts, {
    products: 9,
    categories: 6,
    needsRestock: 7,
    habis: 0,
    kritis: 2,
    pesanUlang: 5,
    alert: 2,
  });
  assert.equal(built.counts.alert, stockSummaryStore3.critical + stockSummaryStore3.out_of_stock);
  assert.deepEqual(built.stockValue, { kind: "partial", value: stockSummaryStore3.total_inventory_value, covered: 7, stocked: 8 });

  const unset = buildInventarisView(matrixPayload, { storeScoped: true, storeNbr: null });
  assert.deepEqual(unset.branches, []);
  assert.equal(unset.counts.alert, 0);
  assert.ok(unset.rows.every((row) => row.cells.length === 0 && row.total === null));
});

test("R8 product panel facts: problem chips per state, minimum and reorder ranges", () => {
  const built = buildInventarisView(matrixPayload, ALL);

  assert.deepEqual(problemChips(byName(built, "Map Plastik Kancing F4")), [
    { state: "habis", branches: ["Kelapa Gading"] },
    { state: "kritis", branches: ["Cempaka Putih"] },
    { state: "pesan_ulang", branches: ["Pulogadung"] },
  ]);
  assert.deepEqual(problemChips(byName(built, "Spidol Whiteboard Hitam")), [
    { state: "pesan_ulang", branches: ["Cempaka Putih", "Pulogadung"] },
  ]);
  assert.deepEqual(problemChips(byName(built, "Pulpen Standard AE7 Hitam")), []);

  const spidol = byName(built, "Spidol Whiteboard Hitam");
  assert.deepEqual(spidol.minRange, { min: 10, max: 12 });
  assert.deepEqual(spidol.reorderRange, { min: 8, max: 24 });
  assert.equal(formatRange(spidol.minRange), "10–12");
  assert.equal(formatRange(byName(built, "Buku Gambar A4").minRange), "10");
  assert.equal(byName(built, "Gunting Kecil").minRange, null);
  assert.equal(formatRange(null), "—");

  const hvs = byName(built, "Kertas HVS A4 70 gsm");
  assert.equal(hvs.costPrice, 41_500);
  assert.equal(hvs.stockValue, 105 * 41_500);
  assert.equal(hvs.imageUrl, "https://example.test/hvs.png");
  assert.equal(byName(built, "Tinta Epson 003 Hitam").costPrice, null); // 0 = belum diisi
  assert.equal(byName(built, "Tinta Epson 003 Hitam").stockValue, null);

  // A product without a unit shows the backend column default, passed in by the page.
  const noUnit = { ...matrixPayload, products: [{ ...matrixPayload.products[0], unit: "" }] };
  assert.equal(buildInventarisView(noUnit, ALL).rows[0].unit, null);
  assert.equal(buildInventarisView(noUnit, ALL, { fallbackUnit: "pcs" }).rows[0].unit, "pcs");
});

test("R8 pagination: clamped pages and the 'from–to of total' facts", () => {
  const built = buildInventarisView(matrixPayload, ALL);
  const rows = filterRows(built.rows, DEFAULT_FILTER);

  assert.equal(INVENTARIS_RULES.pageSize, 20);
  const last = paginate(rows, 3, 4);
  assert.deepEqual([last.page, last.pageCount, last.from, last.to, last.total], [3, 3, 9, 9, 9]);
  assert.deepEqual(names(last.items), ["Gunting Kecil"]);
  assert.equal(paginate(rows, 9, 4).page, 3);
  assert.equal(paginate(rows, 0, 4).page, 1);
  const first = paginate(rows, 1, 4);
  assert.deepEqual([first.from, first.to], [1, 4]);

  const none = paginate([], 2, 4);
  assert.deepEqual([none.page, none.pageCount, none.from, none.to, none.total, none.items.length], [1, 1, 0, 0, 0, 0]);
});

test("R8 empty states: new store, no branch, empty filter result, nothing to restock", () => {
  const built = buildInventarisView(matrixPayload, ALL);
  const kind = (b, filter, count) => inventarisEmptyKind(b, { ...DEFAULT_FILTER, ...filter }, count);

  assert.equal(kind(buildInventarisView(emptyPayload, ALL), {}, 0), "store");
  assert.equal(kind(buildInventarisView(matrixPayload, { storeScoped: true, storeNbr: null }), {}, 9), "no_branches");
  assert.equal(kind(built, { query: "zzz" }, 0), "filter");
  assert.equal(kind(built, { tab: "restock", query: "zzz" }, 0), "filter");
  assert.equal(kind(built, { tab: "restock" }, 0), "restock_none");
  assert.equal(kind(built, {}, 9), null);
});

test("R8 review: habis and kritis carry a mark that is not only colour (SPEC 4.11)", () => {
  assert.equal(cellMark("habis"), "▾");
  assert.equal(cellMark("kritis"), "▾");
  for (const state of ["pesan_ulang", "aman", "none"]) assert.equal(cellMark(state), null);
});

test("R8 review: a branch role without a branch never fetches and sees 'no branch', not an error", () => {
  const scopedNone = { storeScoped: true, storeNbr: null };
  const scoped = { storeScoped: true, storeNbr: 3 };

  assert.equal(shouldFetchMatrix(scopedNone), false);
  assert.equal(shouldFetchMatrix(scoped), true);
  assert.equal(shouldFetchMatrix(ALL), true);

  const screen = (patch) =>
    inventarisScreen({ access: ALL, hasData: false, isLoading: false, isError: false, errorStatus: null, ...patch });
  assert.equal(screen({ access: scopedNone }), "no_branches");
  assert.equal(screen({ access: scopedNone, isError: true, errorStatus: 403 }), "no_branches");
  assert.equal(screen({ isError: true, errorStatus: 403 }), "no_branches"); // server says: not your branch
  assert.equal(screen({ isError: true, errorStatus: 503 }), "error");
  assert.equal(screen({ isError: true, errorStatus: null }), "error"); // network down
  assert.equal(screen({ hasData: true, isError: true, errorStatus: 503 }), "data"); // old numbers stay, note on top
  assert.equal(screen({ isLoading: true }), "loading");
  assert.equal(screen({ hasData: true }), "data");
});

test("R8 review: tabs move with the arrow keys, Home, and End (roving tabindex)", () => {
  assert.equal(tabKeyTarget("ArrowRight", 0, 2), 1);
  assert.equal(tabKeyTarget("ArrowRight", 1, 2), 0);
  assert.equal(tabKeyTarget("ArrowLeft", 0, 2), 1);
  assert.equal(tabKeyTarget("Home", 1, 2), 0);
  assert.equal(tabKeyTarget("End", 0, 2), 1);
  assert.equal(tabKeyTarget("Enter", 0, 2), null);
});

test("R8 review: negative stock (offline sales, SPEC 4.2) counts in totals and the stock value", () => {
  const payload = {
    branches: BRANCHES.slice(0, 2),
    products: [
      {
        product_id: "p-minus",
        sku: "MINUS",
        name: "Kertas Minus",
        category: "Kertas",
        unit: "rim",
        price: 50_000,
        cost_price: 40_000,
        supplier: null,
        image_url: null,
        stocks: [
          { store_nbr: 1, current_stock: -2, min_stock: 5, reorder_point: 10 },
          { store_nbr: 2, current_stock: 7, min_stock: 5, reorder_point: 10 },
        ],
      },
    ],
  };
  const built = buildInventarisView(payload, ALL);
  const row = built.rows[0];

  assert.deepEqual(row.cells.map((cell) => [cell.state, cell.current]), [
    ["habis", -2],
    ["pesan_ulang", 7],
  ]);
  assert.equal(row.total, 5); // -2 + 7
  assert.equal(row.stockValue, 200_000); // 5 × 40.000, the summary formula
  assert.deepEqual(built.stockValue, { kind: "full", value: 200_000 });
  assert.equal(built.counts.alert, 1);
});

test("R8 review: chips are grouped by state, so a row has at most three", () => {
  const built = buildInventarisView(matrixPayload, ALL);
  for (const row of built.rows) assert.ok(problemChips(row).length <= 3);
});

test("R8 review: search and sort use precomputed keys and one collator", () => {
  const built = buildInventarisView(matrixPayload, ALL);
  const hvs = byName(built, "Kertas HVS A4 70 gsm");
  assert.equal(hvs.searchName, "kertas hvs a4 70 gsm");
  assert.equal(hvs.searchSku, "krt-a4-70");
  // Case and accents do not split the order (sensitivity "base").
  const rows = [
    { ...hvs, name: "édisi", urgency: { rank: 3, ratio: 1 } },
    { ...hvs, name: "Edisi B", urgency: { rank: 3, ratio: 1 } },
    { ...hvs, name: "dasar", urgency: { rank: 3, ratio: 1 } },
  ];
  assert.deepEqual(names(filterRows(rows, { ...DEFAULT_FILTER, sort: "name" })), ["dasar", "édisi", "Edisi B"]);
});
