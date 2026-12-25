import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

// Stock opname dengan lembar hitung (SPEC 4.6, T3-03): pilih cabang dan kategori,
// hitung tanpa melihat stok sistem, periksa selisih, simpan, hitung ulang yang berubah.

const view = await import("../../src/app/lib/opname-view.ts");

const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");

const product = (id, name, category, stocks, unit = "pcs") => ({
  product_id: id, sku: `SKU-${id}`, name, category, unit, price: 1, cost_price: 1, supplier: null, image_url: null,
  stocks: stocks.map(([store_nbr, current_stock, version = 1]) => ({
    store_nbr, current_stock, version, min_stock: 1, reorder_point: 2,
  })),
});
const MATRIX = {
  branches: [{ store_nbr: 1, name: "Rawamangun" }, { store_nbr: 2, name: "Kelapa Gading" }],
  products: [
    product("a", "Kertas A4", "Kertas", [[1, 5, 3], [2, 66]], "rim"),
    product("b", "Kertas F4", "Kertas", [[1, 18]], "rim"),
    product("c", "Lakban", "Perekat", [[1, 0], [2, 4]]),
    product("d", "Lem", "Perekat", [[2, 9]]),
  ],
};
const sheet = (scope = { kind: "all" }) => view.buildSheet(MATRIX, 1, scope);
const fill = (lines, counts) => lines.map((line) => ({ ...line, counted: counts[line.productId] ?? "" }));

test("Opname: lembar berisi barang yang punya stok di cabang itu, sesuai kategori", () => {
  assert.deepEqual(sheet().map((line) => line.productId), ["a", "b", "c"]);
  assert.deepEqual(sheet({ kind: "category", category: "Kertas" }).map((line) => line.productId), ["a", "b"]);
  assert.deepEqual(sheet({ kind: "product", productId: "c" }).map((line) => line.productId), ["c"]);
  assert.deepEqual(sheet()[0], {
    productId: "a", name: "Kertas A4", sku: "SKU-a", unit: "rim", system: 5, version: 3, counted: "", recount: false,
  });
  assert.deepEqual(view.sheetCategories(MATRIX, 1), [{ name: "Kertas", items: 2 }, { name: "Perekat", items: 1 }]);
});

test("Opname: 0 adalah hitungan yang sah; pecahan, minus, dan huruf ditolak", () => {
  for (const [text, value] of [["0", 0], [" 12 ", 12], ["1.200", 1200], ["1000000", 1_000_000]]) {
    assert.equal(view.parseCount(text), value, text);
  }
  for (const text of ["", "-1", "2,5", "1.5", "12a", "1000001"]) assert.equal(view.parseCount(text), null, text);
});

test("Opname: kemajuan membedakan belum dihitung dari salah isi", () => {
  const lines = fill(sheet(), { a: "5", b: "dua" });
  assert.deepEqual(view.sheetProgress(lines), { total: 3, counted: 1, invalid: ["b"] });
});

test("Opname: pemeriksaan hanya menunjukkan barang yang diisi, selisih terbesar di atas", () => {
  const review = view.reviewSheet(fill(sheet(), { a: "4", b: "28", c: "0" }));
  assert.deepEqual(
    review.differences.map(({ line, counted, difference }) => [line.productId, line.system, counted, difference]),
    [["b", 18, 28, 10], ["a", 5, 4, -1]],
  );
  assert.deepEqual([review.counted, review.matched, review.uncounted], [3, 1, 0]);
  assert.equal(view.reviewSheet(fill(sheet(), { a: "4" })).uncounted, 2);
});

test("Opname: kiriman hanya berisi barang yang diisi, dengan versi stok saat lembar dibuka", () => {
  const lines = fill(sheet(), { a: "4", c: "0" });
  assert.deepEqual(view.countPayload({ lines, storeNbr: 1, note: " Rak A1 ", clientId: "id-1" }), {
    client_id: "id-1",
    store_nbr: 1,
    note: "Rak A1",
    items: [
      { product_id: "a", quantity: 4, version: 3 },
      { product_id: "c", quantity: 0, version: 1 },
    ],
  });
  assert.equal(view.countPayload({ lines: sheet(), storeNbr: 1, note: "", clientId: "id-1" }), null, "belum ada yang diisi");
  assert.equal(view.countPayload({ lines: fill(sheet(), { a: "4", b: "x" }), storeNbr: 1, note: "", clientId: "i" }), null);
});

test("Opname: yang tersimpan keluar dari lembar, yang berubah naik ke atas untuk dihitung ulang", () => {
  const lines = fill(sheet(), { a: "4", c: "0" });
  const left = view.afterSave(lines, [{ product_id: "c", current_stock: 7, version: 2 }]);
  assert.deepEqual(left.map((line) => [line.productId, line.counted, line.recount, line.system, line.version]), [
    ["c", "", true, 7, 2],
    ["b", "", false, 18, 1],
  ]);
  // Sudah dihitung ulang dan tersimpan: hanya yang belum dihitung yang tersisa.
  assert.deepEqual(view.afterSave(fill(left, { c: "7" }), []).map((line) => line.productId), ["b"]);
});

test("Opname: cari barang di lembar lewat nama atau SKU", () => {
  assert.deepEqual(view.filterLines(sheet(), "f4").map((line) => line.productId), ["b"]);
  assert.deepEqual(view.filterLines(sheet(), "sku-c").map((line) => line.productId), ["c"]);
  assert.equal(view.filterLines(sheet(), " ").length, 3);
});

/* ---------- Layar ---------- */

const dir = "src/app/components/opname";
const files = [
  ...readdirSync(join(root, dir)).map((name) => ({ name, source: read(`${dir}/${name}`) })),
  { name: "OpnamePage.tsx", source: read("src/app/components/pages/OpnamePage.tsx") },
  { name: "opname-ui.ts", source: read("src/app/lib/opname-ui.ts") },
  { name: "useOpname.ts", source: read("src/app/hooks/useOpname.ts") },
];
const source = (name) => files.find((file) => file.name === name).source;

test("Opname: lembar hitung tidak pernah menunjukkan stok sistem", () => {
  assert.doesNotMatch(source("OpnameSheet.tsx"), /\.system|\.version|current_stock/);
  assert.match(source("OpnameReview.tsx"), /line\.system/);
});

test("Opname: lembar dibuka dengan stok terbaru, dan pesan tersimpan memakai jawaban server", () => {
  const page = source("OpnamePage.tsx");
  assert.match(page, /await fetchStockMatrix\(store\)/);
  assert.match(page, /result\.data;/);
  assert.match(page, /if \(!payload \|\| busy\) return;/);
  assert.match(source("useOpname.ts"), /recordStockCount\(payload\)/);
  assert.match(read("src/app/lib/inventory-client.ts"), /api<StockCountResponse>\("\/inventory\/stock\/count"/);
});

test("Opname: tombolnya ada di Pergerakan stok dan di panel barang Inventaris", () => {
  assert.match(read("src/app/components/pergerakan/GerakHeader.tsx"), /href: "\/pergerakan-stok\/opname"/);
  assert.match(read("src/app/components/inventaris/ProductDetail.tsx"), /\/pergerakan-stok\/opname\?barang=\$\{row\.id\}/);
  assert.match(read("src/app/routes.tsx"), /path: "\/pergerakan-stok\/opname"/);
});

test("Opname: token Ritma, angka di keyboard HP, dan tombol 44 px", () => {
  for (const { name, source: text } of files) {
    assert.doesNotMatch(text, /\b(?:bg|text|border|ring)-(?:slate|gray|zinc|red|green|blue|amber|rose|emerald|indigo)-\d{2,3}\b/, name);
    assert.doesNotMatch(text, /#[0-9a-fA-F]{6}\b|text-\[\d+px\]|aria-label="[^"]+"/, name);
    assert.doesNotMatch(text, /["'`]\/api\/|https?:\/\//, name);
  }
  assert.match(source("OpnameSheet.tsx"), /inputMode="numeric"/);
  // `Input` dan `Button` bersama tingginya 44 px (komponen-dasar.test.mjs).
  assert.match(source("OpnameSheet.tsx"), /<Input\b/);
  for (const { name, source: text } of files) assert.doesNotMatch(text, /<button\b/, name);
});

test("Opname: semua teks ada dalam bahasa Indonesia dan Inggris, dan semuanya dipakai", () => {
  const i18n = read("src/app/i18n.tsx");
  const enStart = i18n.indexOf("\n  EN: {");
  const keysIn = (block) => new Set([...block.matchAll(/"(opname\.[^"]+)":/g)].map((match) => match[1]));
  const idKeys = keysIn(i18n.slice(0, enStart));
  const enKeys = keysIn(i18n.slice(enStart));
  const used = new Set();
  for (const { source: text } of [...files, { source: read("src/app/components/pergerakan/GerakHeader.tsx") }]) {
    for (const match of text.matchAll(/["`](opname\.[a-z_.]+)["`]/g)) used.add(match[1]);
  }
  assert.ok(used.size > 20);
  assert.deepEqual([...idKeys].sort(), [...used].sort());
  assert.deepEqual([...enKeys].sort(), [...used].sort());
});
