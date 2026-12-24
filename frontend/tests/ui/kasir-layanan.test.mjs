import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

// Layanan di Kasir (SPEC 4.8, T4-01) dan porsinya di Laporan (T4-06).

const cart = await import("../../src/app/lib/cart-sync.ts");
const catalog = await import("../../src/app/lib/pos-catalog.ts");
const layanan = await import("../../src/app/lib/layanan-view.ts");
const laporan = await import("../../src/app/lib/laporan-view.ts");
const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");

const service = (over = {}) => ({
  id: "s1", sku: "FC-A4", name: "Fotokopi A4", category: "Fotokopi", unit: "lembar", price: 300, cost_price: null,
  needs_waiting: false, work_minutes: null,
  tiers: [{ min_quantity: 100, price: 250 }, { min_quantity: 500, price: 200 }], off_branches: [], ...over,
});
const [copy] = layanan.serviceProducts([service()], 1);
const line = (over = {}) => ({
  product_id: "s1", sku: "FC-A4", name: "Fotokopi A4", price: 300, quantity: 1, unit: "lembar", version_at_add: 0,
  is_service: true, tiers: copy.tiers, ...over,
});

test("Kasir: hanya layanan yang nyala di cabang ini yang dijual, tanpa stok", () => {
  assert.deepEqual(layanan.serviceProducts([service({ off_branches: [1] }), service({ id: "s2", off_branches: [2] })], 1).map((p) => p.id), ["s2"]);
  assert.equal(copy.is_service, true);
  assert.equal(copy.base_price, 300);
  const state = catalog.productCardState(copy, 700);
  assert.deepEqual([state.status, state.canIncrement, state.lowStock], ["available", true, false]);
});

test("Kasir: harga ikut jumlah, tingkat tertinggi yang tercapai berlaku untuk semuanya", () => {
  for (const [quantity, price] of [[1, 300], [99, 300], [100, 250], [499, 250], [500, 200], [9_000, 200]]) {
    assert.equal(cart.withQuantity(line(), quantity).price, price, String(quantity));
  }
  assert.equal(cart.withQuantity(line({ price: 200, quantity: 500 }), 99).price, 300, "turun lagi saat jumlahnya dikurangi");
  assert.equal(cart.withQuantity(line({ tiers: undefined, price: 2_500 }), 40).price, 2_500, "barang tidak bertingkat");
  assert.equal(cart.withQuantity(line({ held_quantity: 5 }), 3).held_quantity, undefined);
});

test("Kasir: harga layanan yang berubah di server mengikuti jumlah yang sudah diketik", () => {
  const items = [line({ quantity: 120, price: 250 })];
  assert.equal(cart.syncCartItems(items, [copy]), items);
  const [cheaper] = layanan.serviceProducts([service({ tiers: [{ min_quantity: 100, price: 240 }] })], 1);
  const [synced] = cart.syncCartItems(items, [cheaper]);
  assert.equal(synced.price, 240);
  assert.equal(cart.withQuantity(synced, 600).price, 240);
});

test("Kasir: cari di tab yang terbuka, tetapi scan barcode barang selalu jalan", () => {
  const goods = [
    { id: "p1", sku: "HVS-A4", barcode: "899123", name: "Kertas HVS A4", category: "Kertas", current_stock: 5 },
    { id: "p2", sku: "PEN-1", name: "Pulpen", category: "Alat Tulis", current_stock: 5 },
  ];
  assert.deepEqual(catalog.searchCatalog([copy], "foto", "all").map((p) => p.id), ["s1"]);
  assert.deepEqual(catalog.searchCatalog(goods, "", "Kertas").map((p) => p.id), ["p1"]);
  assert.deepEqual(catalog.searchCatalog(goods, " 899123 ", "all").map((p) => p.id), ["p1"]);
  // Papan ketik HP menambah spasi di belakang kata.
  assert.deepEqual(catalog.searchCatalog([copy], "foto ", "all").map((p) => p.id), ["s1"]);
  const all = [...goods, copy];
  assert.equal(catalog.findScanMatch([copy], "899123", all)?.id, "p1");
  assert.equal(catalog.findScanMatch([copy], "foto", all)?.id, "s1");
  assert.equal(catalog.findScanMatch([copy], "pulpen", all), null, "nama di tab lain tidak ikut");
});

test("Kasir: jumlah layanan diketik, dan baris layanan bisa dihapus sekali tekan", () => {
  const field = read("src/app/components/pos/QuantityField.tsx");
  assert.match(field, /inputMode="numeric"/);
  assert.match(read("src/app/components/pos/CartPanel.tsx"), /item\.is_service \?/);
  assert.match(read("src/app/components/pos/CartPanel.tsx"), /cart\.deleteItem\(item\.product_id\)/);
  assert.match(read("src/app/components/pos/ProductCard.tsx"), /<QuantityField/);
  const page = read("src/app/components/pages/KasirPage.tsx");
  assert.match(page, /serviceProducts\(services \?\? \[\], storeNbr\)/);
  assert.match(read("src/app/hooks/useCheckout.ts"), /queryKey: \["services"\]/, "layanan ikut dimuat ulang setelah ditolak");
});

test("Refund: layanan tidak bisa ditandai rusak", async () => {
  const refund = await import("../../src/app/lib/refund-view.ts");
  const item = (id, is_service) => ({ id, product_name: id, quantity: 2, refunded_quantity: 0, subtotal: 2_000, is_service });
  const lines = refund.refundLines({ items: [item("fotokopi", true), item("pulpen", false)] });
  const draft = { quantities: { fotokopi: 1, pulpen: 1 }, damaged: {}, reason: "damaged", note: "" };
  assert.deepEqual(refund.refundRequest(lines, draft, null, "k").items.map((row) => [row.item_id, row.damaged]), [["fotokopi", false], ["pulpen", true]]);
});

test("Laporan: porsi layanan dan barang", () => {
  const mix = laporan.buildServiceMix(1_000_000, 570_000);
  assert.deepEqual(mix.map((part) => [part.key, part.total, part.shareLabel]), [["services", 570_000, "57%"], ["goods", 430_000, "43%"]]);
  assert.deepEqual(laporan.buildServiceMix(1_000, 0).map((part) => [part.key, part.shareLabel]), [["goods", "100%"]]);
  assert.deepEqual(laporan.buildServiceMix(0, 0), []);
  assert.match(read("src/app/components/pages/LaporanPage.tsx"), /buildServiceMix\(overview\.totals\.current\.revenue, overview\.services_revenue\)/);
});
