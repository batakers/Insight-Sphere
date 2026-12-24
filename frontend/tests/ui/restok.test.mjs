import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

// Saran restok dari penjualan toko sendiri (SPEC 4.7, T6-01). Hitungannya di server; di sini cara menampilkannya.

const restok = await import("../../src/app/lib/restok-view.ts");
const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");

const item = (over = {}) => ({
  product_id: "p1", sku: "KRT-A4-70", name: "Kertas HVS A4 70 gsm", category: "Kertas", unit: "rim", supplier: "PT Sinar",
  store_nbr: 1, branch_name: "Kelapa Gading", state: "critical", current_stock: 2, min_stock: 10, pack_size: 5,
  weeks: [16, 19, 17, 20], weekly_average: 18, two_weeks: 36, needed: 44, quantity: 45, days_left: 0, other_branches: [],
  cost_price: 41_500, cost: 1_867_500, ...over,
});

test("Restok: tab Kritis berisi yang habis dan yang kritis", () => {
  // Status yang masih aman tidak disebut "pesan ulang": artinya sama dengan di Inventaris (SPEC 4.6).
  const items = [item({ state: "out" }), item(), item({ state: "reorder" }), item({ state: "safe" })];
  assert.deepEqual(restok.restokCounts(items), { all: 4, critical: 2, reorder: 1 });
  assert.deepEqual(restok.filterRestok(items, { tab: "critical", query: "" }).map((row) => row.state), ["out", "critical"]);
  assert.deepEqual(restok.filterRestok(items, { tab: "reorder", query: "" }).map((row) => row.state), ["reorder"]);
});

test("Restok: cari nama, SKU, supplier, atau cabang tanpa mengubah urutan server", () => {
  const items = [item(), item({ product_id: "p2", name: "Pulpen", sku: "PLP", supplier: null, branch_name: "Matraman" })];
  const found = (query) => restok.filterRestok(items, { tab: "all", query }).map((row) => row.product_id);
  assert.deepEqual(found(""), ["p1", "p2"]);
  assert.deepEqual(found(" hvs "), ["p1"]);
  assert.deepEqual(found("krt-a4"), ["p1"]);
  assert.deepEqual(found("sinar"), ["p1"]);
  assert.deepEqual(found("matra"), ["p2"]);
  assert.deepEqual(found("tidak ada"), []);
});

test("Restok: perkiraan belanja memisahkan barang tanpa harga modal", () => {
  const items = [item(), item({ cost: null, cost_price: null }), item({ cost: 100_000 })];
  assert.deepEqual(restok.shoppingTotal(items), { amount: 1_967_500, withoutCost: 1 });
  assert.deepEqual(restok.shoppingTotal([]), { amount: 0, withoutCost: 0 });
});

test("Restok: kapan habis", () => {
  const when = (current_stock, days_left) => restok.runsOut(item({ current_stock, days_left }));
  assert.deepEqual(when(0, 0), { key: "restok.left.now" });
  assert.deepEqual(when(-2, 0), { key: "restok.left.now" });
  assert.deepEqual(when(2, 0), { key: "restok.left.today" });
  assert.deepEqual(when(9, 1), { key: "restok.left.one" });
  assert.deepEqual(when(90, 12), { key: "restok.left.days", params: { count: 12 } });
  assert.deepEqual(when(5, null), { key: "restok.left.unknown" });
});

test("Restok: grafik per minggu memakai tanggal awal tiap minggu", () => {
  const bars = restok.weekBars([16, 0, 17, 20], "2026-11-17", "ID");
  assert.deepEqual(bars.map((bar) => bar.label), ["17 Nov", "24 Nov", "1 Des", "8 Des"]);
  assert.deepEqual(bars.map((bar) => bar.sold), [16, 0, 17, 20]);
  assert.deepEqual(bars.map((bar) => bar.percent), [80, 0, 85, 100]);
  assert.deepEqual(restok.weekBars([0, 0, 0, 0], "2026-11-17", "ID").map((bar) => bar.percent), [0, 0, 0, 0]);
});

test("Restok: satu baris per barang dan cabang", () => {
  assert.notEqual(restok.restokKey(item()), restok.restokKey(item({ store_nbr: 2 })));
});

test("Restok: barang yang sama di dua cabang tetap dua baris, dan semua teks ada dalam dua bahasa", () => {
  const files = ["components/pages/SaranRestokPage.tsx", "components/restok/RestokRows.tsx", "components/restok/RestokDetail.tsx", "components/restok/RestokBuy.tsx", "components/restok/RestokBasket.tsx", "components/beranda/RestokCard.tsx", "components/inventaris/RestokNote.tsx", "lib/restok-view.ts"];
  const used = new Set(files.flatMap((file) => [...read(`src/app/${file}`).matchAll(/["`](restok\.[a-z_.]+)["`]/g)].map((match) => match[1])));
  for (const name of ["all", "critical", "reorder"]) used.add(`restok.tab.${name}`);
  for (const name of ["out", "critical", "reorder"]) used.add(`restok.state.${name}`);
  for (const name of ["now", "today", "one", "days"]) used.add(`restok.card.${name}`);
  assert.ok(used.size > 25, String(used.size));
  const [id, en] = read("src/app/i18n.tsx").split("\n  EN: {");
  for (const key of used) for (const block of [id, en]) assert.ok(block.includes(`"${key}":`), key);
  const inFile = new Set([...id.matchAll(/"(restok\.[a-z_.]+)":/g)].map((match) => match[1]));
  assert.deepEqual([...inFile].filter((key) => !used.has(key)), []);
});

test("Restok: jumlah lain ikut menghitung biaya, dan tombolnya melangkah per dus", () => {
  assert.equal(restok.withQuantity(item(), undefined).quantity, 45);
  const less = restok.withQuantity(item(), 30);
  assert.deepEqual([less.quantity, less.cost], [30, 1_245_000]);
  assert.equal(restok.withQuantity(item({ cost_price: null, cost: null }), 30).cost, null);

  assert.equal(restok.nextAmount(45, 5, 1), 50);
  assert.equal(restok.nextAmount(45, 5, -1), 40);
  // Jumlah yang diketik di antara dua dus dibulatkan ke dus terdekat searah tombolnya.
  assert.equal(restok.nextAmount(43, 5, 1), 45);
  assert.equal(restok.nextAmount(43, 5, -1), 40);
  assert.equal(restok.nextAmount(5, 5, -1), 5);
  assert.equal(restok.nextAmount(3, 5, -1), 3);
  assert.equal(restok.nextAmount(1, null, -1), 1);
  assert.equal(restok.nextAmount(1, null, 1), 2);
});

test("Restok: transfer tidak melebihi kebutuhan atau kelebihan cabang pengirim", () => {
  const from = { store_nbr: 3, name: "Rawamangun", current_stock: 80, spare: 30 };
  assert.equal(restok.transferAmount(item(), from), 30);
  assert.equal(restok.transferAmount(item(), { ...from, spare: 90 }), 44);
  assert.equal(restok.transferHref(item(), from), "/pergerakan-stok?transfer=p1&dari=3&ke=1&jumlah=30");
  const page = read("src/app/components/pages/StockMovementPage.tsx");
  for (const name of ["transfer", "dari", "ke", "jumlah"]) assert.ok(page.includes(`params.get("${name}")`), name);
});

test("Restok: kartu Beranda hanya untuk barang yang habis dalam seminggu", () => {
  assert.equal(restok.mostUrgent([]), null);
  assert.equal(restok.mostUrgent([item(), item({ store_nbr: 2 })]).store_nbr, 1);
  assert.equal(restok.mostUrgent([item({ days_left: 7 })]).days_left, 7);
  assert.equal(restok.mostUrgent([item({ days_left: 8 })]), null);
  assert.equal(restok.mostUrgent([item({ days_left: null })]), null);
});

test("Restok: halaman lama Prediksi Stok sudah tidak ada", () => {
  const routes = read("src/app/routes.tsx");
  assert.match(routes, /path: "\/saran-restok"/);
  assert.doesNotMatch(routes, /prediksi-stok/);
});
