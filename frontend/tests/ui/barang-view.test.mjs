import assert from "node:assert/strict";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import test from "node:test";

// Barang baru dan Ubah barang (SPEC 4.6, T2-08): apa yang diisi, yang ditolak
// sebelum dikirim, dan yang sampai ke server.

const root = fileURLToPath(new URL("../..", import.meta.url));
const load = (path) => import(pathToFileURL(join(root, path)).href);
const barang = await load("src/app/lib/barang-view.ts");
const inventaris = await load("src/app/lib/inventaris-view.ts");

const BRANCHES = [
  { store_nbr: 1, name: "Rawamangun" },
  { store_nbr: 2, name: "Pulogadung" },
];
const stock = (store_nbr, current_stock, min_stock = 10, reorder_point = 20) => ({
  store_nbr,
  current_stock,
  min_stock,
  reorder_point,
});
const product = (values = {}) => ({
  product_id: "p1",
  sku: "KRT-A4-70",
  name: "Kertas HVS A4 70 gsm",
  category: "Kertas",
  unit: "rim",
  price: 48_000,
  cost_price: 41_500,
  supplier: "PT Sinar Kertas",
  image_url: null,
  stocks: [stock(1, 12)],
  ...values,
});
const rowOf = (values, branches = BRANCHES) =>
  inventaris.buildInventarisView(
    { branches, products: [product(values)] },
    { storeScoped: false, storeNbr: null },
    { fallbackUnit: "pcs" },
  ).rows[0];

const filled = (values = {}) => ({
  ...barang.emptyBarangForm("pcs"),
  sku: " KRT-A4-70 ",
  name: " Kertas HVS A4 70 gsm ",
  category: "Kertas",
  unit: "rim",
  price: "48.000",
  ...values,
});

test("rupiah dan jumlah: titik ribuan boleh, koma dan huruf ditolak", () => {
  for (const [text, value] of [["48.000", 48_000], ["48000", 48_000], [`Rp\u0020${"48.000"}`, 48_000], [" 0 ", 0], ["1.250.000", 1_250_000]]) {
    assert.equal(barang.parseWhole(text), value, text);
  }
  for (const text of ["", "abc", "48,5", "48.00", "-5", "4.8000", "9999999999999"]) assert.equal(barang.parseWhole(text), null, text);
});

test("barang baru: isian wajib ditunjuk satu per satu", () => {
  assert.deepEqual(barang.barangFormErrors(barang.newDraft("pcs"), barang.emptyBarangForm("pcs")), {
    sku: "required",
    name: "required",
    category: "required",
    price: "invalid",
  });
  const errors = (values) => barang.barangFormErrors(barang.newDraft("pcs"), filled(values));
  assert.deepEqual(errors({}), {});
  assert.deepEqual(errors({ price: "0" }), { price: "invalid" });
  assert.deepEqual(errors({ cost: "4,5" }), { cost: "invalid" });
  assert.deepEqual(errors({ min: "" }), { min: "invalid" });
  for (const pack of ["", "1", "10.000"]) assert.deepEqual(errors({ pack }), {}, pack);
  for (const pack of ["0", "2,5", "dus", "10.001"]) assert.deepEqual(errors({ pack }), { pack: "invalid" }, pack);
  assert.deepEqual(errors({ min: "10", reorder: "5" }), { reorder: "below_min" });
  assert.deepEqual(errors({ stock: { 1: "dua" } }), { "stock-1": "invalid" });
});

test("barang baru: kosong berarti tidak dijual di cabang itu, 0 berarti dijual tapi habis", () => {
  const form = filled({ min: "5", reorder: "8", stock: { 1: "12", 2: "" } });
  assert.deepEqual(barang.createPayload(form), {
    sku: "KRT-A4-70",
    barcode: null,
    name: "Kertas HVS A4 70 gsm",
    category: "Kertas",
    unit: "rim",
    base_price: 48_000,
    cost_price: 0,
    supplier: null,
    pack_size: null,
    initial_stocks: [{ store_nbr: 1, quantity: 12, min_stock: 5, reorder_point: 8 }],
  });
  assert.deepEqual(barang.createPayload(filled({ cost: "41.500", supplier: " PT Sinar ", pack: "24", stock: { 2: "0" } })), {
    sku: "KRT-A4-70",
    barcode: null,
    name: "Kertas HVS A4 70 gsm",
    category: "Kertas",
    unit: "rim",
    base_price: 48_000,
    cost_price: 41_500,
    supplier: "PT Sinar",
    pack_size: 24,
    initial_stocks: [{ store_nbr: 2, quantity: 0, min_stock: 10, reorder_point: 20 }],
  });
});

test("ubah barang: terisi dari data sekarang, dan hanya yang berubah yang dikirim", () => {
  const draft = barang.editDraft(rowOf());
  assert.deepEqual(draft.initial, {
    sku: "KRT-A4-70",
    barcode: "",
    name: "Kertas HVS A4 70 gsm",
    category: "Kertas",
    unit: "rim",
    price: "48.000",
    cost: "41.500",
    supplier: "PT Sinar Kertas",
    pack: "",
    min: "10",
    reorder: "20",
    stock: {},
  });
  assert.deepEqual(barang.updatePayload(draft, draft.initial), {}, "tidak ada yang berubah");
  assert.deepEqual(barang.updatePayload(draft, { ...draft.initial, name: "Kertas A4 ", price: "49.000" }), {
    name: "Kertas A4",
    base_price: 49_000,
  });
  assert.deepEqual(barang.updatePayload(draft, { ...draft.initial, cost: "", supplier: " " }), {
    cost_price: 0,
    supplier: null,
  });
  assert.deepEqual(
    barang.updatePayload(draft, { ...draft.initial, reorder: "25" }),
    { min_stock: 10, reorder_point: 25 },
    "minimum dan batas pesan selalu berdua",
  );
});

test("ubah barang: isi per dus bisa diisi dan dikosongkan", () => {
  const empty = barang.editDraft(rowOf());
  assert.deepEqual(barang.updatePayload(empty, { ...empty.initial, pack: "5" }), { pack_size: 5 });
  const boxed = barang.editDraft(rowOf({ pack_size: 5 }));
  assert.equal(boxed.initial.pack, "5");
  assert.deepEqual(barang.updatePayload(boxed, { ...boxed.initial, pack: " " }), { pack_size: null });
});

test("ubah barang: cabang yang belum punya barang ini bisa diberi stok awal", () => {
  const row = rowOf();
  const draft = barang.editDraft(row);
  assert.deepEqual(barang.openBranches(row), [{ storeNbr: 2, name: "Pulogadung" }]);
  assert.deepEqual(barang.updatePayload(draft, { ...draft.initial, min: "4", reorder: "6", stock: { 2: "30" } }), {
    min_stock: 4,
    reorder_point: 6,
    initial_stocks: [{ store_nbr: 2, quantity: 30, min_stock: 4, reorder_point: 6 }],
  });
});

test("ubah barang: batas yang berbeda per cabang tidak disamakan diam-diam", () => {
  const branches = [...BRANCHES, { store_nbr: 3, name: "Cakung" }];
  const draft = barang.editDraft(rowOf({ stocks: [stock(1, 12), stock(2, 9, 5, 8)] }, branches));
  assert.equal(draft.initial.min, "");
  assert.equal(draft.initial.reorder, "");
  assert.equal(draft.limitsDiffer, true);
  assert.deepEqual(barang.barangFormErrors(draft, draft.initial), {});
  assert.deepEqual(barang.updatePayload(draft, { ...draft.initial, stock: { 3: "4" } }), {
    initial_stocks: [{ store_nbr: 3, quantity: 4, min_stock: 10, reorder_point: 20 }],
  });
  assert.deepEqual(barang.barangFormErrors(draft, { ...draft.initial, min: "5" }), { reorder: "invalid" });
});

test("ubah barang: isian lama yang tidak disentuh tidak pernah menahan simpan", () => {
  // Kategori kosong dan harga pecahan dari data lama.
  const draft = barang.editDraft(rowOf({ category: null, unit: null, price: 48_000.5, cost_price: 0 }));
  assert.equal(draft.initial.cost, "", "0 berarti belum diisi");
  assert.equal(draft.initial.unit, "pcs");
  assert.deepEqual(barang.barangFormErrors(draft, { ...draft.initial, name: "Baru" }), {});
  assert.deepEqual(barang.updatePayload(draft, { ...draft.initial, name: "Baru" }), { name: "Baru" });
  assert.deepEqual(barang.barangFormErrors(draft, { ...draft.initial, name: " " }), { name: "required" });
});

test("ubah barang: batas lama yang terbalik hanya dinilai kalau dipakai", () => {
  const draft = barang.editDraft(rowOf({ stocks: [stock(1, 12, 20, 5)] }));
  assert.deepEqual(barang.barangFormErrors(draft, { ...draft.initial, name: "Baru" }), {});
  assert.deepEqual(barang.barangFormErrors(draft, { ...draft.initial, stock: { 2: "3" } }), { reorder: "below_min" });
});

test("jawaban server menjadi alasan yang bisa dibaca", () => {
  const code = (status, detail) => barang.classifyBarangError(status, { detail });
  assert.equal(code(409, { code: "SKU_SUDAH_DIPAKAI" }), "sku_taken");
  assert.equal(code(409, { code: "STOK_SUDAH_ADA" }), "stock_exists");
  assert.equal(code(404, { code: "CABANG_TIDAK_DITEMUKAN" }), "branch_missing");
  assert.equal(code(404, { code: "BARANG_TIDAK_DITEMUKAN" }), "not_found");
  assert.equal(code(403, "x"), "forbidden");
  assert.equal(code(401, "x"), "session");
  assert.equal(code(422, []), "invalid_input");
  assert.equal(barang.classifyBarangError(0, null), "network");
  assert.equal(code(503, "x"), "network");
  assert.equal(code(500, "x"), "server");
});

test("barcode: opsional, tanpa spasi di tengah, dan bisa dikosongkan lagi", () => {
  const draft = barang.newDraft("pcs");
  const filled = { ...draft.initial, sku: "A", name: "A", category: "Kertas", price: "1.000" };
  assert.deepEqual(barang.barangFormErrors(draft, filled), {});
  assert.equal(barang.createPayload(filled).barcode, null);
  assert.equal(barang.createPayload({ ...filled, barcode: " 8991234567890 " }).barcode, "8991234567890");
  assert.equal(barang.barangFormErrors(draft, { ...filled, barcode: "899 123" }).barcode, "invalid");

  const saved = { mode: "edit", limitsDiffer: false, initial: { ...filled, barcode: "8991234567890" } };
  assert.deepEqual(barang.updatePayload(saved, { ...saved.initial, barcode: "" }), { barcode: null });
  assert.deepEqual(barang.updatePayload(saved, saved.initial), {});
  const taken = { detail: { code: "BARCODE_SUDAH_DIPAKAI", product_name: "Pulpen" } };
  assert.equal(barang.classifyBarangError(409, taken), "barcode_taken");
  assert.equal(barang.barcodeHolder(taken), "Pulpen");
  assert.equal(barang.barcodeHolder({ detail: "x" }), null);
});

test("Inventaris: barcode lengkap menemukan barangnya, potongannya tidak", () => {
  const view = inventaris.buildInventarisView(
    { branches: BRANCHES, products: [product({ barcode: "899ABC", stocks: [stock(1, 5)] })] },
    { storeScoped: false, storeNbr: null },
  );
  assert.equal(inventaris.matchesQuery(view.rows[0], " 899abc "), true);
  assert.equal(inventaris.matchesQuery(view.rows[0], "899"), false);
});

test("Isian dianggap berubah hanya kalau ada yang bisa hilang (K-18)", () => {
  const start = barang.newDraft("pcs");
  const typed = (values) => barang.barangFormChanged(start, { ...start.initial, ...values });
  assert.equal(typed({}), false, "baru dibuka");
  assert.equal(typed({ name: "  " }), false, "spasi saja");
  assert.equal(typed({ stock: { 1: "" } }), false, "stok yang diisi lalu dihapus lagi");
  assert.equal(typed({ name: "Pensil" }), true);
  assert.equal(typed({ unit: "rim" }), true);
  assert.equal(typed({ stock: { 1: "5" } }), true);

  const edit = barang.editDraft(rowOf());
  assert.equal(barang.barangFormChanged(edit, edit.initial), false);
  assert.equal(barang.barangFormChanged(edit, { ...edit.initial, price: "50.000" }), true);
  assert.equal(barang.barangFormChanged(edit, { ...edit.initial, supplier: "" }), true, "dikosongkan juga perubahan");
});
