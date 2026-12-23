import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

// Layanan (SPEC 4.8, T4-01): harga bertingkat, perlu ditunggu, dan mati per cabang.

const view = await import("../../src/app/lib/layanan-view.ts");
const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");

const service = (over = {}) => ({
  id: "s1", sku: "FC-A4", name: "Fotokopi A4 hitam-putih", category: "Fotokopi", unit: "lembar", price: 300,
  cost_price: 120, needs_waiting: false, work_minutes: null,
  tiers: [{ min_quantity: 100, price: 250 }, { min_quantity: 500, price: 200 }], off_branches: [], ...over,
});
const filled = (over = {}) => ({ ...view.layananForm(service()), ...over });

test("Layanan: harga ikut jumlah, tingkat tertinggi yang tercapai berlaku untuk semuanya", () => {
  for (const [quantity, price] of [[1, 300], [99, 300], [100, 250], [499, 250], [500, 200], [9_000, 200]]) {
    assert.equal(view.unitPrice(service(), quantity), price, String(quantity));
  }
  assert.equal(view.unitPrice(service({ tiers: [] }), 1_000), 300);
});

test("Layanan: form terisi dari data sekarang, dan kiriman memakai angka", () => {
  const form = view.layananForm(service());
  assert.deepEqual(form.tiers, [{ quantity: "100", price: "250" }, { quantity: "500", price: "200" }]);
  assert.deepEqual(view.layananPayload(form), {
    name: "Fotokopi A4 hitam-putih", category: "Fotokopi", unit: "lembar", price: 300, cost_price: 120,
    needs_waiting: false, work_minutes: null,
    tiers: [{ min_quantity: 100, price: 250 }, { min_quantity: 500, price: 200 }],
  });
  assert.equal(view.layananPayload(filled({ cost: "", price: "1.500" })).price, 1500);
  assert.equal(view.layananPayload(filled({ cost: "" })).cost_price, 0);
  assert.equal(view.layananForm(null).unit, "lembar");
});

test("Layanan: isian yang salah ditunjuk satu per satu", () => {
  assert.deepEqual(view.layananErrors(view.layananForm(null), true), {
    sku: "required", name: "required", category: "required", price: "invalid",
  });
  assert.deepEqual(view.layananErrors(filled(), false), {});
  assert.deepEqual(view.layananErrors(filled({ waiting: true, minutes: "" }), false), { minutes: "invalid" });
  assert.deepEqual(view.layananErrors(filled({ waiting: false, minutes: "" }), false), {});
  const tiers = (...rows) => view.layananErrors(filled({ tiers: rows.map(([quantity, price]) => ({ quantity, price })) }), false);
  assert.deepEqual(tiers(["1", "250"]), { "tier-0": "quantity" });
  assert.deepEqual(tiers(["100", "x"]), { "tier-0": "price" });
  assert.deepEqual(tiers(["100", "300"]), { "tier-0": "order" }, "harus lebih murah dari harga biasa");
  assert.deepEqual(tiers(["500", "250"], ["100", "200"]), { "tier-0": "order" }, "urutan ketik bebas, harganya tidak");
  assert.deepEqual(tiers(["100", "250"], ["100", "200"]), { "tier-1": "order" });
});

test("Layanan: cari lewat nama atau kode, dan saring kategori", () => {
  const rows = [service(), service({ id: "s2", sku: "JLD-SP", name: "Jilid spiral", category: "Jilid" })];
  assert.deepEqual(view.filterServices(rows, { query: "jld", category: null }).map((row) => row.id), ["s2"]);
  assert.deepEqual(view.filterServices(rows, { query: "", category: "Fotokopi" }).map((row) => row.id), ["s1"]);
  assert.deepEqual(view.serviceCategories(rows), ["Fotokopi", "Jilid"]);
});

/* ---------- Layar ---------- */

const files = [
  ...readdirSync(join(root, "src/app/components/layanan")).map((name) => ({ name, source: read(`src/app/components/layanan/${name}`) })),
  { name: "LayananPage.tsx", source: read("src/app/components/pages/LayananPage.tsx") },
  { name: "layanan-ui.ts", source: read("src/app/lib/layanan-ui.ts") },
];

test("Layanan: dibuka dari deretan tab Inventaris, dan hanya admin dan pemilik yang mengubah harganya", () => {
  assert.match(read("src/app/components/inventaris/InventarisToolbar.tsx"), /href="\/inventaris\/layanan"/);
  assert.match(read("src/app/routes.tsx"), /path: "\/inventaris\/layanan"/);
  assert.match(read("src/app/components/pages/LayananPage.tsx"), /const canEdit = hasRole\(ROLE_SETS\.adminOwner, role\)/);
});

test("Layanan: token Ritma dan semua teks ada dalam dua bahasa", () => {
  const used = new Set();
  for (const { name, source } of [...files, { name: "tab", source: read("src/app/components/inventaris/InventarisToolbar.tsx") }]) {
    assert.doesNotMatch(source, /\b(?:bg|text|border|ring)-(?:slate|gray|zinc|red|green|blue|amber|rose|emerald|indigo)-\d{2,3}\b/, name);
    assert.doesNotMatch(source, /#[0-9a-fA-F]{6}\b|text-\[\d+px\]|aria-label="[^"]+"|["'`]\/api\//, name);
    for (const match of source.matchAll(/["`](layanan\.[a-z_.]+)["`]/g)) used.add(match[1]);
  }
  for (const code of ["quantity", "price", "order"]) used.add(`layanan.form.tier_${code}`);
  for (const code of ["sku_taken", "not_found", "forbidden", "session", "invalid_input", "network", "server"]) used.add(`layanan.error.${code}`);
  const i18n = read("src/app/i18n.tsx");
  const enStart = i18n.indexOf("\n  EN: {");
  const keysIn = (block) => [...new Set([...block.matchAll(/"(layanan\.[^"]+)":/g)].map((match) => match[1]))].sort();
  assert.deepEqual(keysIn(i18n.slice(0, enStart)), [...used].sort());
  assert.deepEqual(keysIn(i18n.slice(enStart)), [...used].sort());
});
