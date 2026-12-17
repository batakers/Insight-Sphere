import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");
const { buildCompletedSale } = await import("../../src/app/lib/pos-completed-sale.ts");

const cartItem = (overrides = {}) => ({
  product_id: "p-1",
  sku: "SKU-1",
  name: "Air Mineral",
  price: 5_000,
  quantity: 2,
  unit: "pcs",
  version_at_add: 1,
  ...overrides,
});
const transaction = (overrides = {}) => ({ id: "txn-123", total_amount: 10_000, ...overrides });

test("completed sale total is the total the backend recorded, not the cart", () => {
  const sale = buildCompletedSale(
    { items: [cartItem()], method: "CASH", cashReceived: 20_000 },
    transaction({ total_amount: 12_000 }),
  );

  assert.equal(sale.transactionId, "txn-123");
  assert.equal(sale.total, 12_000);
});

test("receipt lines keep the items sold after the cart is cleared", () => {
  const items = [cartItem(), cartItem({ product_id: "p-2", name: "Roti", price: 7_500, quantity: 1 })];
  const sale = buildCompletedSale({ items, method: "QRIS", cashReceived: 0 }, transaction({ total_amount: 17_500 }));
  items.length = 0;

  assert.deepEqual(sale.lines, [
    { name: "Air Mineral", quantity: 2, price: 5_000, lineTotal: 10_000 },
    { name: "Roti", quantity: 1, price: 7_500, lineTotal: 7_500 },
  ]);
});

test("cash sale keeps the cash received and the change against the recorded total", () => {
  const sale = buildCompletedSale(
    { items: [cartItem()], method: "CASH", cashReceived: 20_000 },
    transaction({ total_amount: 11_000 }),
  );

  assert.deepEqual(sale.cash, { received: 20_000, change: 9_000 });
});

test("non-cash sales have no cash or change", () => {
  for (const method of ["QRIS", "SPLIT"]) {
    const sale = buildCompletedSale({ items: [cartItem()], method, cashReceived: 4_000 }, transaction());

    assert.equal(sale.method, method);
    assert.equal(sale.cash, null, method);
  }
});

test("PaymentModal shows and prints the completed sale, not the live cart", () => {
  const modal = read("src/app/components/pos/PaymentModal.tsx");
  const slice = (from, to) => {
    const start = modal.indexOf(from);
    const end = modal.indexOf(to, start);
    assert.ok(start >= 0 && end > start, `expected "${from}" before "${to}"`);
    return modal.slice(start, end);
  };

  assert.match(modal, /buildCompletedSale\(/);
  const printReceipt = slice("const printReceipt", "const handlePay");
  assert.doesNotMatch(printReceipt, /summary\.|\bitems\.map|cashAmount|\bmethod ===/);
  const successView = slice("if (completedSale)", "Left Panel");
  assert.doesNotMatch(successView, /summary\.|lastTransaction/);
});
