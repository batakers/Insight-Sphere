import assert from "node:assert/strict";
import test from "node:test";
import {
  branchStock,
  buildMovementRows,
  classifyMovementError,
  DEFAULT_GERAK_FILTER,
  emptyMovementForm,
  GERAK_RULES,
  gerakEmptyKind,
  isGerakNarrowed,
  movementCounts,
  movementFacts,
  movementFormErrors,
  movementPage,
  movementPayload,
  movementQuery,
  parseQuantity,
  pickProduct,
  productMatches,
  stepQuantity,
  stockAfterSave,
  visibleTabs,
} from "../../src/app/lib/pergerakan-view.ts";

// Pergerakan stok (SPEC 4.6, Tahap 2): tanda tambah/kurang dan sisa stok datang
// dari server; aturan di sini hanya mengubah jawabannya menjadi baris dan form.

const item = (over = {}) => ({
  id: "11111111-1111-4111-8111-111111111111",
  movement_type: "IN",
  source: "staff",
  quantity: 40,
  stock_after: 106,
  reason: "PT Sinar Kertas · SJ-2218",
  reference_id: null,
  created_at: "2026-12-18T07:31:05Z",
  product_id: "p1",
  product_name: "Kertas HVS A4 70 gsm",
  product_sku: "KRT-A4-70",
  product_unit: "rim",
  store_nbr: 2,
  branch_name: "Rawamangun",
  performed_by: "u1",
  performed_by_name: "Hadi Gunawan",
  other_branch_name: null,
  other_stock_after: null,
  ...over,
});

test("baris: jam WIB, jenis, jumlah bertanda, dan sisa dari server", () => {
  const [row] = buildMovementRows([item()]);
  assert.equal(row.day, "2026-12-18");
  assert.equal(row.minutes, 14 * 60 + 31);
  assert.equal(row.kind, "in");
  assert.equal(row.quantity, 40);
  assert.equal(row.stockAfter, 106);
  assert.equal(row.unit, "rim");
  assert.equal(row.note, "PT Sinar Kertas · SJ-2218");
  assert.equal(row.person, "Hadi Gunawan");
  assert.equal(row.initial, "H");
  assert.equal(row.saleCode, null);
});

test("catatan setelah pukul 17.00 UTC masuk hari berikutnya di WIB", () => {
  const [row] = buildMovementRows([item({ created_at: "2026-12-18T17:05:00Z" })]);
  assert.equal(row.day, "2026-12-19");
  assert.equal(row.minutes, 5);
});

test("waktu tanpa zona dari server dibaca sebagai UTC", () => {
  const [row] = buildMovementRows([item({ created_at: "2026-12-18T07:31:05.123456" })]);
  assert.equal(row.minutes, 14 * 60 + 31);
});

test("jenis: keluar dari staf = pemakaian, keluar dari kasir = penjualan dengan nomor struk", () => {
  const kinds = buildMovementRows([
    item({ id: "a", movement_type: "OUT", quantity: -4 }),
    item({ id: "b", movement_type: "WASTE", quantity: -1 }),
    item({ id: "c", movement_type: "ADJUSTMENT", quantity: -2 }),
    item({
      id: "d",
      movement_type: "OUT",
      source: "cashier",
      quantity: -3,
      reference_id: "f1dc341a-0000-4000-8000-000000000000",
    }),
  ]);
  assert.deepEqual(kinds.map((row) => row.kind), ["out", "waste", "opname", "sale"]);
  assert.equal(kinds[3].saleCode, "F1DC341A");
  // Barang yang kembali lewat kasir adalah refund, bukan penjualan (SPEC 4.4).
  const [back] = buildMovementRows([item({ source: "cashier", movement_type: "IN", quantity: 1 })]);
  assert.equal(back.kind, "refund");
});

test("catatan lama: sisa, satuan, dan pencatat yang tidak ada tetap null", () => {
  const [row] = buildMovementRows([
    item({ stock_after: null, product_unit: null, performed_by: null, performed_by_name: null }),
  ]);
  assert.equal(row.stockAfter, null);
  assert.equal(row.unit, null);
  assert.equal(row.person, null);
  assert.equal(row.initial, "?");
});

test("transfer: satu baris dengan dua cabang; per cabang hanya bagiannya sendiri", () => {
  const sent = { movement_type: "TRANSFER", quantity: -24, stock_after: 56, branch_name: "Matraman", other_branch_name: "Rawamangun" };
  const [both] = buildMovementRows([item({ ...sent, other_stock_after: 66 })]);
  assert.deepEqual([both.kind, both.branch, both.quantity, both.stockAfter, both.otherStock], [
    "transfer", "Matraman → Rawamangun", -24, 56, 66,
  ]);
  const [own] = buildMovementRows([item(sent)]);
  assert.deepEqual([own.branch, own.quantity, own.otherStock], ["Matraman → Rawamangun", -24, null]);
  const [received] = buildMovementRows([
    item({ ...sent, quantity: 24, stock_after: 66, branch_name: "Rawamangun", other_branch_name: "Matraman" }),
  ]);
  assert.deepEqual([received.branch, received.quantity], ["Matraman → Rawamangun", 24]);
});

const SUMMARY = [
  { movement_type: "IN", count: 3, value: 2_460_000, without_cost: 0 },
  { movement_type: "OUT", count: 6, value: 568_000, without_cost: 1 },
  { movement_type: "WASTE", count: 2, value: 225_300, without_cost: 0 },
];

test("hitungan tab dari ringkasan server, bukan dari baris di layar", () => {
  assert.deepEqual(movementCounts(SUMMARY), { all: 11, in: 3, transfer: 0, out: 6, waste: 2, opname: 0 });
  assert.deepEqual(movementCounts([]), { all: 0, in: 0, transfer: 0, out: 0, waste: 0, opname: 0 });
});

test("tab per jenis untuk catatan staf; catatan kasir tidak punya tab", () => {
  assert.deepEqual(visibleTabs("staff"), ["all", "in", "transfer", "out", "waste", "opname"]);
  assert.deepEqual(visibleTabs("cashier"), []);
});

test("kalimat fakta: nilai modal per jenis dan berapa catatan tanpa harga modal", () => {
  assert.deepEqual(movementFacts(SUMMARY), {
    count: 11,
    inValue: 2_460_000,
    outValue: 568_000,
    wasteValue: 225_300,
    withoutCost: 1,
  });
});

test("permintaan ke server: hari, cabang, jenis, sumber, cari, dan halaman", () => {
  const filter = { ...DEFAULT_GERAK_FILTER, tab: "waste", query: "  kertas ", storeNbr: 2 };
  assert.deepEqual(movementQuery({ day: "2026-12-18", filter, page: 3 }), {
    day: "2026-12-18",
    store_nbr: 2,
    movement_type: "WASTE",
    source: "staff",
    search: "kertas",
    skip: 20,
    limit: GERAK_RULES.pageSize,
  });
  const cashier = movementQuery({ day: "2026-12-18", filter: { ...filter, source: "cashier" }, page: 1 });
  assert.equal(cashier.movement_type, undefined, "catatan kasir semuanya penjualan");
  assert.equal(cashier.source, "cashier");
});

test("halaman: 21–25 dari 25, dan halaman yang sudah tidak ada", () => {
  assert.deepEqual(movementPage(25, 3, 5), { page: 3, pageCount: 3, from: 21, to: 25, total: 25 });
  assert.deepEqual(movementPage(0, 1, 0), { page: 1, pageCount: 1, from: 0, to: 0, total: 0 });
  assert.equal(movementPage(12, 5, 0).page, 2);
});

test("keadaan kosong: hari kosong, filter tanpa hasil, tab kosong", () => {
  const counts = movementCounts(SUMMARY);
  const none = movementCounts([]);
  assert.equal(gerakEmptyKind(DEFAULT_GERAK_FILTER, counts, 11), null);
  assert.equal(gerakEmptyKind(DEFAULT_GERAK_FILTER, none, 0), "day");
  assert.equal(gerakEmptyKind({ ...DEFAULT_GERAK_FILTER, query: "zzz" }, none, 0), "filter");
  assert.equal(gerakEmptyKind({ ...DEFAULT_GERAK_FILTER, tab: "waste" }, { ...counts, waste: 0 }, 0), "tab");
  assert.equal(isGerakNarrowed({ ...DEFAULT_GERAK_FILTER, tab: "in" }), false);
  assert.equal(isGerakNarrowed({ ...DEFAULT_GERAK_FILTER, storeNbr: 2 }), true);
});

const MATRIX = {
  branches: [
    { store_nbr: 1, name: "Cempaka Putih" },
    { store_nbr: 2, name: "Rawamangun" },
    { store_nbr: 3, name: "Pulogadung" },
  ],
  products: [
    {
      product_id: "p1",
      sku: "KRT-A4-70",
      name: "Kertas HVS A4 70 gsm",
      unit: "rim",
      image_url: null,
      stocks: [
        { store_nbr: 1, current_stock: 23, min_stock: 10, reorder_point: 20 },
        { store_nbr: 2, current_stock: 66, min_stock: 10, reorder_point: 20 },
      ],
    },
    {
      product_id: "p2",
      sku: "STP-10",
      name: "Isi Staples No.10",
      unit: null,
      image_url: null,
      stocks: [{ store_nbr: 3, current_stock: 4, min_stock: 6, reorder_point: 10 }],
    },
    { product_id: "p3", sku: "BARU", name: "Barang tanpa stok", unit: "pcs", image_url: null, stocks: [] },
  ],
};

test("pilihan cabang hanya yang punya baris stok untuk barang itu", () => {
  assert.deepEqual(branchStock(MATRIX, "p1"), [
    { storeNbr: 1, name: "Cempaka Putih", current: 23 },
    { storeNbr: 2, name: "Rawamangun", current: 66 },
  ]);
  assert.deepEqual(branchStock(MATRIX, "p3"), []);
  assert.deepEqual(branchStock(MATRIX, null), []);
});

test("cari barang: nama atau SKU, huruf besar kecil sama, barang tanpa stok tidak ditawarkan", () => {
  assert.deepEqual(productMatches(MATRIX, "").map((product) => product.id), ["p1", "p2"]);
  assert.deepEqual(productMatches(MATRIX, "krt").map((product) => product.id), ["p1"]);
  assert.deepEqual(productMatches(MATRIX, "STAPLES").map((product) => product.id), ["p2"]);
  assert.deepEqual(productMatches(MATRIX, "baru"), []);
});

test("memilih barang: cabang yang sudah dipilih tetap, satu-satunya cabang langsung terisi", () => {
  const form = { ...emptyMovementForm(), storeNbr: 2, toStore: 1 };
  assert.equal(pickProduct(form, MATRIX, "p1").storeNbr, 2);
  assert.equal(pickProduct(form, MATRIX, "p1").toStore, null, "tujuan dipilih lagi untuk barang lain");
  assert.equal(pickProduct(form, MATRIX, "p2").storeNbr, 3);
  assert.equal(pickProduct(emptyMovementForm(), MATRIX, "p1").storeNbr, null);
});

test("jumlah: hanya angka bulat 1 sampai 1.000.000", () => {
  assert.equal(parseQuantity("30"), 30);
  assert.equal(parseQuantity(" 1.200 "), 1200);
  for (const bad of ["", "0", "-4", "2,5", "abc", "1000001"]) assert.equal(parseQuantity(bad), null, bad);
  assert.equal(stepQuantity("", 1), "1");
  assert.equal(stepQuantity("30", 1), "31");
  assert.equal(stepQuantity("1", -1), "1");
  assert.equal(stepQuantity("1000000", 1), "1000000");
});

test("setelah disimpan: masuk menambah, pemakaian dan rusak mengurangi, kurang stok ditandai", () => {
  assert.deepEqual(stockAfterSave("in", 66, 30), { value: 96, enough: true });
  assert.deepEqual(stockAfterSave("out", 66, 30), { value: 36, enough: true });
  assert.deepEqual(stockAfterSave("waste", 4, 5), { value: null, enough: false });
  assert.deepEqual(stockAfterSave("transfer", 66, 30), { value: 36, enough: true });
  assert.equal(stockAfterSave("in", null, 30), null);
  assert.equal(stockAfterSave("in", 66, null), null);
});

test("form: semua wajib diisi, catatan paling panjang 200 huruf", () => {
  assert.deepEqual(movementFormErrors(emptyMovementForm()), {
    productId: "required",
    storeNbr: "required",
    quantity: "invalid",
    note: "required",
  });
  const form = { kind: "out", productId: "p1", storeNbr: 2, quantity: "30", note: "Dipakai fotokopi" };
  assert.deepEqual(movementFormErrors(form), {});
  assert.deepEqual(movementFormErrors({ ...form, note: "x".repeat(201) }), { note: "too_long" });
});

test("kiriman: jumlah selalu positif, tanpa pencatat, dengan id sekali kirim", () => {
  const form = { kind: "waste", productId: "p1", storeNbr: 2, quantity: "3", note: "  Kena air  " };
  assert.deepEqual(movementPayload(form, "client-1"), {
    product_id: "p1",
    store_nbr: 2,
    movement_type: "WASTE",
    quantity: 3,
    reason: "Kena air",
    client_id: "client-1",
  });
  assert.equal(movementPayload(emptyMovementForm(), "client-1"), null);
});

test("transfer: butuh cabang tujuan yang berbeda, dan dikirim sebagai transfer", () => {
  const form = { kind: "transfer", productId: "p1", storeNbr: 2, toStore: null, quantity: "30", note: "Stok kritis" };
  assert.deepEqual(movementFormErrors(form), { toStore: "required" });
  assert.deepEqual(movementFormErrors({ ...form, toStore: 2 }), { toStore: "required" });
  assert.equal(movementPayload(form, "client-1"), null);
  assert.deepEqual(movementPayload({ ...form, toStore: 1 }, "client-1"), {
    product_id: "p1", from_store: 2, to_store: 1, quantity: 30, reason: "Stok kritis", client_id: "client-1",
  });
  // Jenis lain tidak memakai tujuan yang tertinggal di form.
  assert.deepEqual(movementFormErrors({ ...form, kind: "out" }), {});
});

test("pesan gagal dari kode server", () => {
  const structured = (code, extra = {}) => ({ detail: { code, message: "x", ...extra } });
  assert.deepEqual(classifyMovementError(409, structured("STOK_TIDAK_CUKUP", { available: 4 })), {
    code: "not_enough",
    available: 4,
  });
  assert.deepEqual(classifyMovementError(409, structured("CATATAN_SUDAH_DIPAKAI")), { code: "already_saved" });
  assert.deepEqual(classifyMovementError(404, structured("STOK_TIDAK_DITEMUKAN")), { code: "no_stock_row" });
  assert.deepEqual(classifyMovementError(403, undefined), { code: "forbidden" });
  assert.deepEqual(classifyMovementError(422, { detail: [] }), { code: "invalid_input" });
  assert.deepEqual(classifyMovementError(0, undefined), { code: "network" });
  assert.deepEqual(classifyMovementError(500, undefined), { code: "server" });
});
