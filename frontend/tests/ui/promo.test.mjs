import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

// Promo otomatis (SPEC 4.1 dan 4.8, T4-05): hitungannya sama dengan server, dan halaman untuk mengaturnya.

const promo = await import("../../src/app/lib/promo-view.ts");
const discount = await import("../../src/app/lib/pos-discount.ts");
const completed = await import("../../src/app/lib/pos-completed-sale.ts");
const { buildReceiptHtml } = await import("../../src/app/lib/pos-receipt.ts");
const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");

const active = (id, kind, value, over = {}) => ({ id, name: id, kind, value, product_ids: [], categories: [], ...over });
const paper = { id: "p1", category: "Kertas" };

/* ---------- Hitungan, sama dengan test_the_cut_is_per_unit_and_never_more_than_the_price ---------- */

test("Promo: potongan per satuan, paling banyak seharga barangnya", () => {
  for (const [kind, value, price, cut] of [
    ["percent", 15, 2_500, 375], ["percent", 33.33, 1_000, 333], ["percent", 100, 2_500, 2_500], ["percent", 10, 5, 1],
    ["amount", 5_000, 48_000, 5_000], ["amount", 5_000, 3_000, 3_000],
  ]) {
    assert.equal(promo.bestPromo([active("a", kind, value, { product_ids: ["p1"] })], paper, price).unit, cut, `${kind} ${value}`);
  }
});

test("Promo: hanya potongan terbesar, untuk barang atau kategorinya", () => {
  const rows = [active("kecil", "amount", 300, { product_ids: ["p1"] }), active("besar", "percent", 20, { categories: ["Kertas"] })];
  assert.deepEqual(promo.bestPromo(rows, paper, 2_500), { id: "besar", name: "besar", unit: 500 });
  assert.equal(promo.bestPromo(rows, paper, 1_000).id, "kecil");
  assert.equal(promo.bestPromo(rows, { id: "p2", category: "Map" }, 1_000), null);
  assert.equal(promo.bestPromo(null, paper, 1_000), null);
});

test("Promo: keranjang memakai harga tingkat, dan diskon dihitung setelah promo", () => {
  const items = [
    { product_id: "p1", name: "Kertas", price: 48_000, quantity: 2 },
    { product_id: "p2", name: "Pulpen", price: 2_500, quantity: 1 },
  ];
  const products = [paper, { id: "p2", category: "Alat Tulis" }];
  const priced = promo.withPromos(items, products, [active("hemat", "amount", 5_000, { product_ids: ["p1"] })]);
  assert.deepEqual(priced.map((item) => item.promo?.unit), [5_000, undefined]);
  // Sama dengan test_the_promo_is_taken_before_the_manual_discount di backend.
  const result = discount.priceDiscount(priced, { orderPct: 10, itemPcts: {} });
  assert.deepEqual([result.subtotal, result.promo, result.amount, result.total], [98_500, 10_000, 8_850, 79_650]);
  assert.equal(promo.withPromos(items, products, []), items, "tanpa promo, keranjangnya tidak disalin");
});

test("Promo: persetujuan diskon gugur kalau promonya berubah", () => {
  const items = promo.withPromos([{ product_id: "p1", name: "Kertas", price: 10_000, quantity: 1 }], [paper], [
    active("a", "amount", 1_000, { product_ids: ["p1"] }),
  ]);
  const own = discount.applyOwnDiscount(items, { scope: "order", orderPct: "10", itemPcts: {} });
  const state = { status: "applied", discount: own };
  assert.equal(discount.nextDiscountState(state, items, 0), state);
  const without = items.map((item) => ({ ...item, promo: undefined }));
  assert.equal(discount.nextDiscountState(state, without, 0).status, "dropped");
});

/* ---------- Struk ---------- */

const LABELS = {
  title: "Struk", number: "No.", subtotal: "Subtotal", promo: "Promo", discount: "Diskon", total: "TOTAL", cash: "Tunai",
  change: "Kembalian", amountDue: "Kurang", paid: "LUNAS", thanks: "Terima kasih", madeWith: "dibuat dengan",
};
const money = (value) => String(value);

test("Struk: barang dicetak dengan harga biasa, lalu Subtotal, Promo, Diskon, dan Total yang cocok", () => {
  const sale = completed.buildCompletedSale(
    { items: [{ product_id: "p1", name: "Kertas", price: 48_000, quantity: 2 }], method: "CASH", cashReceived: 100_000 },
    {
      id: "f1dc341a-0000", total_amount: 77_400, promo_amount: 10_000, discount_amount: 8_600, discount_pct: 10,
      items: [{ product_id: "p1", quantity: 2, unit_price_at_time: 48_000, promo_amount: 10_000, discount_amount: 0,
        transaction_discount_amount: 8_600, subtotal: 77_400 }],
    },
  );
  assert.equal(sale.promo, 10_000);
  assert.equal(sale.lines[0].lineTotal, 96_000);
  const html = buildReceiptHtml(sale, LABELS, "id-ID", new Date(0), money);
  const rows = [...html.matchAll(/<div class="row[^"]*"><span>([^<]+)<\/span><span class="num">([^<]+)<\/span>/g)].map((m) => [m[1], m[2]]);
  assert.deepEqual(rows.slice(0, 4), [["Subtotal", "96000"], ["Promo", "-10000"], ["Diskon 10%", "-8600"], ["TOTAL", "77400"]]);
});

test("Kasir: total promo yang dilihat ikut dikirim, dan promo yang berubah menahan penjualan", async () => {
  const { resolveCheckoutError } = await import("../../src/app/lib/checkout-errors.ts");
  const view = resolveCheckoutError({ status: 409, raw: { detail: { code: "PROMO_BERUBAH", message: "x" } } }, {}, "barang");
  assert.deepEqual([view.kind, view.refreshProducts], ["promo_changed", true]);
  const checkout = read("src/app/hooks/useCheckout.ts");
  assert.match(checkout, /promo_amount/);
  assert.match(checkout, /queryKey: \["promos"\]/);
  assert.match(read("src/app/components/pages/KasirPage.tsx"), /withPromos\(cart\.items, everything, promos\)/);
});

/* ---------- Mengatur promo ---------- */

const row = (over = {}) => ({
  id: "x", name: "Kertas hemat", kind: "amount", value: 5_000, target: "product",
  products: [{ id: "p1", name: "Kertas HVS", unit: "rim" }], categories: [], target_count: 1, store_nbrs: [],
  starts_at: "2026-12-24T01:00:00Z", ends_at: "2026-12-31T14:00:00Z", status: "scheduled", sold_quantity: 0, promo_amount: 0, ...over,
});

test("Promo: jam diisi dan ditampilkan dalam WIB, apa pun zona waktu perangkatnya", () => {
  const form = promo.promoForm(row(), 0);
  assert.deepEqual([form.startsAt, form.endsAt], ["2026-12-24T08:00", "2026-12-31T21:00"]);
  const payload = promo.promoPayload(form);
  assert.deepEqual([payload.starts_at, payload.ends_at], ["2026-12-24T08:00:00+07:00", "2026-12-31T21:00:00+07:00"]);
  const fresh = promo.promoForm(null, Date.parse("2026-12-23T07:20:00Z"));
  assert.deepEqual([fresh.startsAt, fresh.endsAt], ["2026-12-23T14:20", "2026-12-30T21:00"]);
});

test("Promo: kiriman memakai angka dan hanya sasaran yang dipilih", () => {
  const form = promo.promoForm(row({ store_nbrs: [2] }), 0);
  assert.deepEqual(promo.promoPayload({ ...form, value: "5.000" }), {
    name: "Kertas hemat", kind: "amount", value: 5_000, target: "product", product_ids: ["p1"], categories: [], store_nbrs: [2],
    starts_at: "2026-12-24T08:00:00+07:00", ends_at: "2026-12-31T21:00:00+07:00",
  });
  const percent = promo.promoPayload({ ...form, kind: "percent", value: "12,5", target: "category", chosen: [{ id: "Kertas", label: "Kertas" }], everywhere: true });
  assert.deepEqual([percent.value, percent.product_ids, percent.categories, percent.store_nbrs], [12.5, [], ["Kertas"], []]);
});

test("Promo: isian yang salah ditunjuk satu per satu", () => {
  const empty = promo.promoForm(null, 0);
  assert.deepEqual(promo.promoErrors(empty), { name: "required", value: "amount", chosen: "required" });
  const form = promo.promoForm(row(), 0);
  assert.deepEqual(promo.promoErrors(form), {});
  assert.deepEqual(promo.promoErrors({ ...form, kind: "percent", value: "120" }), { value: "percent" });
  assert.deepEqual(promo.promoErrors({ ...form, everywhere: false, storeNbrs: [] }), { branches: "required" });
  assert.deepEqual(promo.promoErrors({ ...form, endsAt: form.startsAt }), { endsAt: "order" });
  assert.deepEqual(promo.promoErrors({ ...form, startsAt: "" }), { startsAt: "required" });
});

test("Promo: tab menghitung statusnya, dan pencarian memakai nama", () => {
  const rows = [row(), row({ id: "y", name: "Pulpen 15%", status: "running" }), row({ id: "z", name: "Fotokopi 11.11", status: "finished" })];
  assert.deepEqual(promo.promoCounts(rows), { all: 3, running: 1, scheduled: 1, finished: 1 });
  assert.deepEqual(promo.filterPromos(rows, { tab: "running", query: "" }).map((r) => r.id), ["y"]);
  assert.deepEqual(promo.filterPromos(rows, { tab: "all", query: "foto" }).map((r) => r.id), ["z"]);
  assert.equal(promo.nextStart(rows), "2026-12-24T01:00:00Z");
});

/* ---------- Layar ---------- */

const files = [
  ...readdirSync(join(root, "src/app/components/promo")).map((name) => ({ name, source: read(`src/app/components/promo/${name}`) })),
  { name: "PromoPage.tsx", source: read("src/app/components/pages/PromoPage.tsx") },
  { name: "promo-ui.ts", source: read("src/app/lib/promo-ui.ts") },
];

test("Promo: halaman untuk admin dan pemilik, ada di menu Penjualan", () => {
  assert.match(read("src/app/routes.tsx"), /id: "promo",[\s\S]{0,160}allowedRoles: ROLE_SETS\.adminOwner/);
  assert.match(read("src/app/lib/nav-menu.ts"), /routeId: "promo"/);
});

test("Promo: pesan, formulir, baris daftar, dan \"Yakin?\" memakai komponen shadcn/ui", () => {
  const source = (name) => files.find((file) => file.name === name).source;
  const parts = (name) => [...source(name).matchAll(/components\/ui\/([a-z-]+)"/g)].map((match) => match[1]);
  const has = (name, ...wanted) => assert.deepEqual(wanted.filter((part) => !parts(name).includes(part)), [], name);
  has("PromoForm.tsx", "field");
  has("PromoRows.tsx", "item");
  assert.match(source("PromoDetail.tsx"), /<ConfirmDialog\b/);
  assert.doesNotMatch(source("PromoForm.tsx"), /<(?:label|fieldset|legend)\b/);
  assert.doesNotMatch(source("PromoDetail.tsx"), /role="alertdialog"/);
  const notes = read("src/app/components/Notes.tsx");
  assert.match(notes, /<Alert\b/);
  assert.match(notes, /<Empty\b/);
});

test("Promo: formulir ubah diisi dari promo lengkap, bukan dari daftar yang hanya memuat barang pertama", () => {
  const page = files.find((file) => file.name === "PromoPage.tsx").source;
  assert.match(page, /usePromo\(selected\?\.id \?\? null\)/);
  assert.match(page, /const edited = editor && whole\?\.id === editor\.id \? whole : null;/);
  assert.match(files.find((file) => file.name === "PromoDetail.tsx").source, /onClick=\{onEdit\} disabled=\{!whole\}/);
});

test("Promo: jendela \"Yakin?\" tetap terbuka selama menunggu server, dan fokus tidak hilang setelahnya", () => {
  const detail = read("src/app/components/ConfirmDialog.tsx");
  assert.match(detail, /<AlertDialogTitle>/);
  assert.match(detail, /<AlertDialogDescription>/);
  assert.match(detail, /if \(!busy\) setOpen\(next\)/);
  assert.match(detail, /onCloseAutoFocus/);
});

test("Promo: formulir tanpa cabang menandai pilihan cabangnya, jadi fokus sampai ke sana", () => {
  const form = files.find((file) => file.name === "PromoForm.tsx").source;
  assert.equal(form.match(/<CheckField\b/g)?.length, 2);
  assert.equal(form.match(/\{\.\.\.branchState\}/g)?.length, 2);
});

test("Promo: token Ritma dan semua teks ada dalam dua bahasa", () => {
  const used = new Set();
  for (const { name, source } of files) {
    assert.doesNotMatch(source, /\b(?:bg|text|border|ring)-(?:slate|gray|zinc|red|green|blue|amber|rose|emerald|indigo)-\d{2,3}\b/, name);
    assert.doesNotMatch(source, /#[0-9a-fA-F]{6}\b|text-\[\d+px\]|aria-label="[^"]+"|["'`]\/api\//, name);
    for (const match of source.matchAll(/["`](promo\.[a-z_.]+)["`]/g)) used.add(match[1]);
  }
  for (const code of ["not_found", "finished", "too_many", "too_many_today", "past", "target_missing", "forbidden", "session", "invalid_input", "network", "server"]) used.add(`promo.error.${code}`);
  for (const code of ["all", "running", "scheduled", "finished"]) used.add(`promo.tab.${code}`);
  for (const code of ["running", "scheduled", "finished"]) used.add(`promo.status.${code}`);
  for (const code of ["product", "category", "service"]) used.add(`promo.target.${code}`);
  const i18n = read("src/app/i18n.tsx");
  const enStart = i18n.indexOf("\n  EN: {");
  const keysIn = (block) => [...new Set([...block.matchAll(/"(promo\.[^"]+)":/g)].map((match) => match[1]))].sort();
  assert.deepEqual(keysIn(i18n.slice(0, enStart)), [...used].sort());
  assert.deepEqual(keysIn(i18n.slice(enStart)), [...used].sort());
});
