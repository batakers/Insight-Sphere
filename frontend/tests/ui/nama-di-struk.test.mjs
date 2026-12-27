import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// Struk diberikan ke pembeli, jadi namanya datang dari server (`printed_name`): kosong kalau
// yang ada hanya username, karena itu yang diketik saat masuk (SPEC 4.12).

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

test("struk penjualan, cetak ulang, dan struk refund memakai nama dari server", () => {
  const kasir = read("src/app/components/pages/KasirPage.tsx");
  assert.match(kasir, /cashierName: completedSale\?\.printedName \?\? null/);
  assert.doesNotMatch(kasir, /receiptStore\(settings, \{ branchName, cashierName: user/);
  const history = read("src/app/components/pages/TransactionHistoryPage.tsx");
  assert.match(history, /cashierName: detail\.printed_name/);
  assert.match(read("src/app/lib/print-receipt.ts"), /cashierName: showCashier \? refund\.printed_name : null/);
});

test("pilihan toko menyembunyikan nama kasir juga berlaku untuk struk refund", () => {
  const history = read("src/app/components/pages/TransactionHistoryPage.tsx");
  assert.match(history, /const showCashier = settings\?\.receipt_show_cashier !== false;\s+return printReceipt\(refundReceiptHtml\([^;]*showCashier\)/);
});
