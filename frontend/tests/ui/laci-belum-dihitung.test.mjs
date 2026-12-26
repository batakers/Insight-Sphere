// Uang penjualan menunggu laci dihitung (SPEC 4.3, T12-07).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { buildTransactionRows, cashLine, discountTag } from "../../src/app/lib/riwayat-view.ts";

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

const hidden = {
  id: "aaaa1111-0000-4000-8000-000000000001", store_nbr: 1, branch_name: "Melati", date: "2026-12-26", time: "09:05:00",
  subtotal_amount: null, promo_amount: null, discount_pct: 10, discount_amount: null, total_amount: null,
  discount_approved_by: null, discount_approved_by_name: null, payment_method: "CASH", cash_received: null,
  change_amount: null, cashier_id: "x", cashier_name: "Ayu", cash_session_id: "s", client_txn_id: null,
  refunded_amount: null, amounts_hidden: true,
};

test("Baris yang uangnya disembunyikan tidak menulis nol rupiah", () => {
  const [row] = buildTransactionRows([hidden]);
  assert.equal(row.total, null);
  assert.equal(discountTag(row), null);
  assert.equal(row.refunded, 0);
});

test("Rincian yang dibuka memakai angkanya sendiri", () => {
  const [row] = buildTransactionRows([{ ...hidden, total_amount: 20_000, cash_received: 50_000, change_amount: 30_000, amounts_hidden: undefined }]);
  assert.equal(row.total, 20_000);
  assert.deepEqual(cashLine(row), { kind: "change", received: 50_000, amount: 30_000 });
  assert.match(read("src/app/components/riwayat/RiwayatDetail.tsx"), /buildTransactionRows\(\[detail\]\)/);
});

test("Setiap total riwayat lewat satu pembantu, dan kepala halaman menyebut sebabnya", () => {
  for (const file of ["RiwayatTable", "RiwayatList"]) {
    assert.match(read(`src/app/components/riwayat/${file}.tsx`), /totalText\(t, row\)/, file);
  }
  assert.match(read("src/app/components/riwayat/RiwayatHeader.tsx"), /riwayat\.facts\.hidden/);
});

test("Metode bayar dan pesanan orang lain yang kosong punya penjelasan atau tidak digambar", () => {
  assert.match(read("src/app/components/pages/LaporanPage.tsx"), /payment_methods_hidden \? "lap\.pay\.hidden"/);
  const queue = read("src/app/components/antrian/QueueDetail.tsx");
  assert.match(queue, /order\.total_amount === null \? null : \(/);
});

test("API penjualan offline tidak dipanggil dari mana pun", () => {
  assert.doesNotMatch(read("src/app/services/transactionService.ts"), /transactions\/batch/);
});
