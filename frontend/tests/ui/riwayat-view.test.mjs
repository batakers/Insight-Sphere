import assert from "node:assert/strict";
import test from "node:test";

// Riwayat transaksi (SPEC 7 Tahap 2): aturan halaman diuji lewat helper murni
// yang juga dipakai halaman, terhadap data tetap dengan jawaban yang dihitung
// tangan. Hari di data: Jumat 18 Des 2026 (WIB).

const {
  DEFAULT_RIWAYAT_FILTER,
  RIWAYAT_RULES,
  RIWAYAT_TABS,
  buildTransactionRows,
  cashierChoices,
  discountTag,
  filterTransactions,
  isNarrowed,
  riwayatEmptyKind,
  summarizeTransactions,
  transactionCounts,
} = await import("../../src/app/lib/riwayat-view.ts");
const { shortTransactionCode } = await import("../../src/app/lib/pos-completed-sale.ts");
const { collectOffsetPages } = await import("../../src/app/lib/recent-pages.ts");

const users = [
  { id: "u-ayu", full_name: "Ayu Rahmawati", username: "ayu" },
  { id: "u-nanda", full_name: "  ", username: "nanda" },
];
const branches = [
  { store_nbr: 1, name: "Cempaka Putih", is_active: true },
  { store_nbr: 5, name: "Bekasi Barat", is_active: true },
];

const sale = (id, store, cashier, time, method, total, extra = {}) => ({
  id,
  store_nbr: store,
  date: "2026-12-18",
  time,
  subtotal_amount: total,
  discount_pct: 0,
  discount_amount: 0,
  total_amount: total,
  discount_approved_by: null,
  discount_approved_by_name: null,
  payment_method: method,
  cashier_id: cashier,
  cash_session_id: null,
  client_txn_id: null,
  ...extra,
});

const A = "f1dc341a-0000-4000-8000-000000000001";
const B = "5c19f0b2-0000-4000-8000-000000000002";
const C = "0b7e21c4-0000-4000-8000-000000000003";
const D = "77a0d3e9-0000-4000-8000-000000000004";

const transactions = [
  sale(B, 5, "u-nanda", "14:26:40", "CASH", 156_000, {
    subtotal_amount: 173_333,
    discount_pct: 10,
    discount_amount: 17_333,
    discount_approved_by: "u-sari",
    discount_approved_by_name: "Sari",
  }),
  sale(A, 1, "u-ayu", "14:31:05", "CASH", 95_250),
  sale(C, 7, "u-hilang", "14:29:00", "QRIS", 48_000),
  // Diskon per barang saja: persen pesanan 0.
  sale(D, 1, null, "08:02:00", "qris", 12_500, { subtotal_amount: 14_000, discount_amount: 1_500 }),
];
const rows = () => buildTransactionRows({ transactions, users, branches });

test("Riwayat: baris berisi nomor struk, jam, kasir, cabang, metode, dan uang; terbaru di atas", () => {
  const [first, second, third, last] = rows();
  assert.deepEqual([first.id, second.id, third.id, last.id], [A, C, B, D]);
  assert.equal(first.code, "F1DC341A");
  assert.equal(first.code, shortTransactionCode(A), "nomor sama dengan struk dan layar sukses bayar");
  assert.equal(first.minutes, 14 * 60 + 31);
  assert.deepEqual([first.cashier, first.initial, first.branch, first.method], ["Ayu Rahmawati", "A", "Cempaka Putih", "cash"]);
  assert.deepEqual([first.subtotal, first.discount, first.total], [95_250, 0, 95_250]);
  // Nama penuh kosong: username. Kasir atau cabang yang tidak dikenal: null.
  assert.equal(third.cashier, "nanda");
  assert.deepEqual([second.cashier, second.initial, second.branch, second.storeNbr], [null, "?", null, 7]);
  assert.deepEqual([last.cashier, last.cashierId, last.method], [null, null, "qris"]);
});

test("Riwayat: transaksi yang datang dua kali antar halaman hanya tampil sekali", () => {
  const twice = buildTransactionRows({ transactions: [...transactions, transactions[0]], users, branches });
  assert.equal(twice.length, 4);
});

test("Riwayat: metode selain Tunai dan QRIS tetap tampil dengan nama aslinya", () => {
  const [row] = buildTransactionRows({ transactions: [sale(A, 1, "u-ayu", "10:00:00", "Debit", 5_000)], users, branches });
  assert.deepEqual([row.method, row.methodName], ["other", "Debit"]);
  assert.deepEqual(transactionCounts([row]), { all: 1, cash: 0, qris: 0, discount: 0 });
});

test("Riwayat: tanda diskon menulis persen hanya kalau persen itu menjelaskan seluruh diskon", () => {
  const byId = new Map(rows().map((row) => [row.id, row]));
  assert.deepEqual(discountTag(byId.get(B)), { kind: "percent", value: 10, approver: "Sari" });
  assert.deepEqual(discountTag(byId.get(D)), { kind: "amount", value: 1_500, approver: null });
  assert.equal(discountTag(byId.get(A)), null);
  // Diskon barang + diskon pesanan 10%: menulis "10%" akan keliru.
  const [mixed] = buildTransactionRows({
    transactions: [
      sale(A, 1, "u-ayu", "10:00:00", "CASH", 81_000, { subtotal_amount: 100_000, discount_pct: 10, discount_amount: 19_000 }),
    ],
    users,
    branches,
  });
  assert.deepEqual(discountTag(mixed), { kind: "amount", value: 19_000, approver: null });
});

test("Riwayat: tab dan jumlahnya; Refund belum ada karena belum ada datanya", () => {
  assert.deepEqual(RIWAYAT_TABS, ["all", "cash", "qris", "discount"]);
  assert.deepEqual(transactionCounts(rows()), { all: 4, cash: 2, qris: 2, discount: 2 });
});

test("Riwayat: cari nomor transaksi, saring cabang dan kasir", () => {
  const ids = (patch) => filterTransactions(rows(), { ...DEFAULT_RIWAYAT_FILTER, ...patch }).map((row) => row.id);
  assert.deepEqual(ids({}), [A, C, B, D]);
  assert.deepEqual(ids({ query: " f1dc " }), [A]);
  assert.deepEqual(ids({ query: "#F1DC341A" }), [A]);
  assert.deepEqual(ids({ query: A }), [A], "id lengkap juga cocok");
  assert.deepEqual(ids({ query: "341A" }), [A], "bagian belakang nomor");
  assert.deepEqual(ids({ query: "000000000001" }), [], "ekor id yang tidak tampil tidak ikut cocok");
  assert.deepEqual(ids({ storeNbr: 1 }), [A, D]);
  assert.deepEqual(ids({ cashierId: "u-nanda" }), [B]);
  assert.deepEqual(ids({ tab: "discount", storeNbr: 1 }), [D]);
  assert.equal(isNarrowed(DEFAULT_RIWAYAT_FILTER), false);
  assert.equal(isNarrowed({ ...DEFAULT_RIWAYAT_FILTER, tab: "cash", query: "  " }), false);
  assert.equal(isNarrowed({ ...DEFAULT_RIWAYAT_FILTER, cashierId: "u-ayu" }), true);
});

test("Riwayat: pilihan kasir dari transaksi hari itu, dan pilihan tidak hilang saat tanggal diganti", () => {
  const choices = cashierChoices(rows(), users, null);
  assert.deepEqual(choices, [
    { id: "u-ayu", name: "Ayu Rahmawati" },
    { id: "u-nanda", name: "nanda" },
    { id: "u-hilang", name: null },
  ]);
  assert.deepEqual(cashierChoices([], users, "u-ayu"), [{ id: "u-ayu", name: "Ayu Rahmawati" }]);
});

test("Riwayat: ringkasan menjumlah yang dibayar dan diskon", () => {
  assert.deepEqual(summarizeTransactions(rows()), { count: 4, branches: 3, revenue: 311_750, discount: 18_833 });
});

test("Riwayat: keadaan kosong", () => {
  const all = rows();
  assert.equal(riwayatEmptyKind(all, DEFAULT_RIWAYAT_FILTER, 4), null);
  assert.equal(riwayatEmptyKind([], DEFAULT_RIWAYAT_FILTER, 0), "day");
  assert.equal(riwayatEmptyKind(all, { ...DEFAULT_RIWAYAT_FILTER, query: "zz" }, 0), "filter");
  assert.equal(riwayatEmptyKind(all, { ...DEFAULT_RIWAYAT_FILTER, tab: "discount" }, 0), "tab");
});

test("Riwayat: mengambil halaman sampai habis, dan menandai kalau batas tercapai", async () => {
  const pager = (count) => async (skip, limit) => Array.from({ length: count }, (_, i) => i).slice(skip, skip + limit);
  const options = { pageSize: 500, maxPages: 3 };
  const small = await collectOffsetPages(pager(1_284), options);
  assert.deepEqual([small.items.length, small.truncated], [1_284, false]);
  const many = await collectOffsetPages(pager(1_501), options);
  assert.deepEqual([many.items.length, many.truncated], [1_500, true]);
  // Kelipatan pas di bawah batas: halaman kosong terakhir menutup daftar.
  const exact = await collectOffsetPages(pager(1_000), options);
  assert.deepEqual([exact.items.length, exact.truncated], [1_000, false]);
  assert.ok(RIWAYAT_RULES.fetchLimit <= 500, "batas `limit` di server 500");
});
