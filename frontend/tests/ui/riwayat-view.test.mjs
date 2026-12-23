import assert from "node:assert/strict";
import test from "node:test";

// Riwayat transaksi (SPEC 7 Tahap 2): aturan halaman diuji lewat helper murni
// yang juga dipakai halaman, terhadap data tetap dengan jawaban yang dihitung
// tangan. Filter dan jumlahnya dihitung server (test_transaction_history.py).
// Hari di data: Jumat 18 Des 2026 (WIB).

const {
  DEFAULT_RIWAYAT_FILTER,
  RIWAYAT_RULES,
  RIWAYAT_TABS,
  buildTransactionRows,
  cashLine,
  detailLines,
  discountTag,
  isNarrowed,
  pageWindow,
  riwayatEmptyKind,
  shiftIdFrom,
} = await import("../../src/app/lib/riwayat-view.ts");
const { completedSaleFromDetail, shortTransactionCode } = await import("../../src/app/lib/pos-completed-sale.ts");

const sale = (id, time, method, total, extra = {}) => ({
  id,
  store_nbr: 1,
  branch_name: "Cempaka Putih",
  date: "2026-12-18",
  time,
  subtotal_amount: total,
  discount_pct: 0,
  discount_amount: 0,
  promo_amount: 0,
  total_amount: total,
  discount_approved_by: null,
  discount_approved_by_name: null,
  payment_method: method,
  cash_received: null,
  change_amount: null,
  cashier_id: "u-ayu",
  cashier_name: "Ayu Rahmawati",
  cash_session_id: null,
  client_txn_id: null,
  ...extra,
});
const rowOf = (...args) => buildTransactionRows([sale(...args)])[0];

const A = "f1dc341a-0000-4000-8000-000000000001";
const B = "5c19f0b2-0000-4000-8000-000000000002";

test("Riwayat: baris berisi nomor struk, jam, kasir, cabang, metode, dan uang, dalam urutan server", () => {
  const [first, second] = buildTransactionRows([
    sale(A, "14:31:05", "CASH", 95_250),
    sale(B, "14:26:40", " qris ", 48_000, { store_nbr: 7, branch_name: null, cashier_id: null, cashier_name: null }),
  ]);
  assert.deepEqual([first.id, second.id], [A, B]);
  assert.equal(first.code, "F1DC341A");
  assert.equal(first.code, shortTransactionCode(A), "nomor sama dengan struk dan layar sukses bayar");
  assert.equal(first.minutes, 14 * 60 + 31);
  assert.deepEqual([first.cashier, first.initial, first.branch, first.method], ["Ayu Rahmawati", "A", "Cempaka Putih", "cash"]);
  assert.deepEqual([first.subtotal, first.discount, first.total], [95_250, 0, 95_250]);
  assert.deepEqual([second.cashier, second.initial, second.branch, second.storeNbr, second.method], [null, "?", null, 7, "qris"]);
});

test("Riwayat: metode lama selain Tunai dan QRIS tetap tampil dengan nama aslinya", () => {
  const row = rowOf(A, "10:00:00", "Debit", 5_000);
  assert.deepEqual([row.method, row.methodName], ["other", "Debit"]);
});

test("Riwayat: tanda diskon menulis persen hanya kalau persen itu menjelaskan seluruh diskon", () => {
  const percent = { subtotal_amount: 173_333, discount_pct: 10, discount_amount: 17_333, discount_approved_by_name: "Sari" };
  assert.deepEqual(discountTag(rowOf(B, "10:00:00", "CASH", 156_000, percent)), { kind: "percent", value: 10, approver: "Sari" });
  assert.equal(discountTag(rowOf(A, "10:00:00", "CASH", 95_250)), null);
  // Diskon barang + diskon pesanan 10%: menulis "10%" akan keliru.
  const mixed = { subtotal_amount: 100_000, discount_pct: 10, discount_amount: 19_000 };
  assert.deepEqual(discountTag(rowOf(A, "10:00:00", "CASH", 81_000, mixed)), { kind: "amount", value: 19_000, approver: null });
});

test("Riwayat: uang diterima dan kembalian; yang tidak dicatat tidak ditulis nol", () => {
  const cash = (received, change) => cashLine(rowOf(A, "10:00:00", "CASH", 95_250, { cash_received: received, change_amount: change }));
  assert.deepEqual(cash(100_000, 4_750), { kind: "change", received: 100_000, amount: 4_750 });
  assert.deepEqual(cash(95_250, 0), { kind: "change", received: 95_250, amount: 0 });
  assert.deepEqual(cash(95_000, -250), { kind: "due", received: 95_000, amount: 250 });
  assert.deepEqual(cash(null, null), { kind: "unknown" });
  assert.equal(cashLine(rowOf(A, "10:00:00", "QRIS", 95_250)), null);
});

const detail = {
  ...sale(A, "14:31:05", "CASH", 95_250),
  subtotal_amount: 101_000,
  discount_pct: 5,
  discount_amount: 5_750,
  promo_amount: 0,
  cash_received: 100_000,
  change_amount: 4_750,
  items: [
    {
      product_id: "p-pulpen", product_name: "Pulpen", sku: "PLP", quantity: 2, unit_price_at_time: 2_500,
      discount_pct: 15, discount_amount: 750, promo_amount: 0, transaction_discount_amount: 250, subtotal: 4_000,
    },
    {
      product_id: "p-kertas", product_name: "Kertas A4", sku: "KRT", quantity: 2, unit_price_at_time: 48_000,
      discount_pct: 0, discount_amount: 0, promo_amount: 0, transaction_discount_amount: 4_750, subtotal: 91_250,
    },
  ],
};

test("Riwayat: harga baris barang sebelum diskon, jadi jumlahnya sama dengan Subtotal", () => {
  const lines = detailLines(detail);
  assert.deepEqual(lines.map((line) => line.name), ["Kertas A4", "Pulpen"]);
  assert.deepEqual(
    { ...lines[1], id: undefined },
    { id: undefined, name: "Pulpen", quantity: 2, price: 2_500, amount: 5_000, discount: { pct: 15, amount: 750 } },
  );
  assert.equal(lines[0].discount, null);
  assert.equal(lines.reduce((sum, line) => sum + line.amount, 0), detail.subtotal_amount);
});

test("Riwayat: struk cetak ulang memakai angka yang tersimpan di server", () => {
  const receipt = completedSaleFromDetail(detail);
  assert.equal(receipt.transactionId, A);
  assert.equal(receipt.total, 95_250);
  assert.deepEqual(receipt.cash, { received: 100_000, change: 4_750 });
  assert.deepEqual(receipt.recordedAt, { date: "2026-12-18", time: "14:31:05" });
  assert.deepEqual(receipt.discount, { amount: 5_750, orderPct: 5, orderAmount: 5_000, approvedBy: null });
  assert.deepEqual(receipt.lines.map((line) => [line.name, line.quantity, line.price, line.lineTotal]), [
    ["Kertas A4", 2, 48_000, 96_000],
    ["Pulpen", 2, 2_500, 5_000],
  ]);
  assert.equal(completedSaleFromDetail({ ...detail, cash_received: null, change_amount: null }).cash, null);
  assert.equal(receipt.method, detail.payment_method);
});

test("Riwayat: tab sesuai papan, dengan Refund paling akhir", () => {
  assert.deepEqual(RIWAYAT_TABS, ["all", "cash", "qris", "discount", "refund"]);
});

test("Riwayat: pencarian, cabang, dan kasir menyempitkan daftar; tab punya jumlah sendiri", () => {
  assert.equal(isNarrowed(DEFAULT_RIWAYAT_FILTER), false);
  assert.equal(isNarrowed({ ...DEFAULT_RIWAYAT_FILTER, tab: "cash", query: "  " }), false);
  assert.equal(isNarrowed({ ...DEFAULT_RIWAYAT_FILTER, cashierId: "u-ayu" }), true);
});

test("Riwayat: halaman kosong dibedakan: hari kosong, tidak ada yang cocok, dan tab kosong", () => {
  const filter = { ...DEFAULT_RIWAYAT_FILTER, tab: "qris" };
  assert.equal(riwayatEmptyKind({ inDay: 4, matching: 1 }, filter), null);
  assert.equal(riwayatEmptyKind({ inDay: 0, matching: 0 }, { ...filter, query: "f1" }), "day");
  assert.equal(riwayatEmptyKind({ inDay: 4, matching: 0 }, { ...filter, query: "f1" }), "filter");
  assert.equal(riwayatEmptyKind({ inDay: 4, matching: 0 }, filter), "tab");
});

test("Riwayat: nomor baris per halaman, dan halaman yang sudah tidak ada kembali ke yang terakhir", () => {
  assert.equal(RIWAYAT_RULES.pageSize, 10);
  assert.deepEqual(pageWindow(21, 1), { page: 1, pageCount: 3, from: 1, to: 10 });
  assert.deepEqual(pageWindow(21, 3), { page: 3, pageCount: 3, from: 21, to: 21 });
  assert.deepEqual(pageWindow(20, 3), { page: 2, pageCount: 2, from: 11, to: 20 });
  assert.deepEqual(pageWindow(0, 1), { page: 1, pageCount: 1, from: 0, to: 0 });
});

test("Riwayat: alamat ?shift= hanya diterima kalau berupa id", () => {
  assert.equal(shiftIdFrom(A), A);
  assert.equal(shiftIdFrom("1 or 1"), null);
  assert.equal(shiftIdFrom(null), null);
});
