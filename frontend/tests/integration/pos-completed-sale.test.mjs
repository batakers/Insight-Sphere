import assert from "node:assert/strict";
import test from "node:test";

const { buildCompletedSale, saleHeadline, shortTransactionCode } = await import("../../src/app/lib/pos-completed-sale.ts");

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
const serverItem = (overrides = {}) => ({
  product_id: "p-1",
  quantity: 2,
  unit_price_at_time: 5_000,
  subtotal: 10_000,
  ...overrides,
});
const transaction = (overrides = {}) => ({
  id: "txn-123",
  total_amount: 10_000,
  items: [serverItem()],
  date: "2026-12-18",
  time: "10:15:00",
  ...overrides,
});

test("completed sale total is the total the backend recorded, not the cart", () => {
  const sale = buildCompletedSale(
    { items: [cartItem()], method: "CASH", cashReceived: 20_000 },
    transaction({ total_amount: 12_000 }),
  );

  assert.equal(sale.transactionId, "txn-123");
  assert.equal(sale.total, 12_000);
});

test("receipt lines use the prices the backend recorded", () => {
  const sale = buildCompletedSale(
    { items: [cartItem({ price: 5_000 })], method: "QRIS", cashReceived: 0 },
    transaction({
      total_amount: 12_000,
      items: [serverItem({ unit_price_at_time: 6_000, subtotal: 12_000 })],
    }),
  );

  assert.deepEqual(sale.lines, [{ name: "Air Mineral", quantity: 2, price: 6_000, lineTotal: 12_000 }]);
});

test("receipt lines keep the cart order even when the server returns another order", () => {
  const items = [
    cartItem({ product_id: "p-1", name: "Air Mineral" }),
    cartItem({ product_id: "p-2", name: "Roti", price: 7_500, quantity: 1 }),
    cartItem({ product_id: "p-3", name: "Teh", price: 3_000, quantity: 1 }),
  ];
  const sale = buildCompletedSale(
    { items, method: "QRIS", cashReceived: 0 },
    transaction({
      total_amount: 20_500,
      items: [
        serverItem({ product_id: "p-9", quantity: 1, unit_price_at_time: 1_000, subtotal: 1_000 }),
        serverItem({ product_id: "p-3", quantity: 1, unit_price_at_time: 3_000, subtotal: 3_000 }),
        serverItem({ product_id: "p-2", quantity: 1, unit_price_at_time: 7_500, subtotal: 7_500 }),
        serverItem({ product_id: "p-1" }),
      ],
    }),
  );

  assert.deepEqual(
    sale.lines.map((line) => line.name),
    ["Air Mineral", "Roti", "Teh", "p-9"],
  );
});

test("receipt lines survive the cart being cleared afterwards", () => {
  const items = [cartItem()];
  const sale = buildCompletedSale({ items, method: "QRIS", cashReceived: 0 }, transaction());
  items.length = 0;

  assert.deepEqual(sale.lines, [{ name: "Air Mineral", quantity: 2, price: 5_000, lineTotal: 10_000 }]);
});

test("an unknown product id falls back to the id as the name", () => {
  const sale = buildCompletedSale(
    { items: [cartItem()], method: "QRIS", cashReceived: 0 },
    transaction({ items: [serverItem({ product_id: "p-404" })] }),
  );

  assert.equal(sale.lines[0].name, "p-404");
});

test("change is cash received minus the recorded total", () => {
  const sale = buildCompletedSale(
    { items: [cartItem()], method: "CASH", cashReceived: 20_000 },
    transaction({ total_amount: 12_000 }),
  );

  assert.deepEqual(sale.cash, { received: 20_000, change: 8_000 });
});

test("qris sale has no cash block", () => {
  const sale = buildCompletedSale({ items: [cartItem()], method: "QRIS", cashReceived: 4_000 }, transaction());

  assert.equal(sale.method, "QRIS");
  assert.equal(sale.cash, null);
});


test("recordedAt comes from the backend date and time", () => {
  const sale = buildCompletedSale(
    { items: [cartItem()], method: "QRIS", cashReceived: 0 },
    transaction({ date: "2026-12-18", time: "00:30:00" }),
  );

  assert.deepEqual(sale.recordedAt, { date: "2026-12-18", time: "00:30:00" });
});

test("demo response without items falls back to the cart and has no recordedAt", () => {
  const sale = buildCompletedSale(
    { items: [cartItem()], method: "CASH", cashReceived: 20_000 },
    { id: "demo-1", total_amount: 10_000 },
  );

  assert.deepEqual(sale.lines, [{ name: "Air Mineral", quantity: 2, price: 5_000, lineTotal: 10_000 }]);
  assert.equal(sale.recordedAt, null);
  assert.deepEqual(sale.cash, { received: 20_000, change: 10_000 });
});

test("the success headline is the change against the total the server recorded", () => {
  // Keranjang Rp 10.000, server mencatat Rp 12.000: kembalian dari Rp 12.000.
  const sale = buildCompletedSale(
    { items: [cartItem()], method: "CASH", cashReceived: 20_000 },
    transaction({ total_amount: 12_000 }),
  );

  assert.deepEqual(saleHeadline(sale), { kind: "change", amount: 8_000 });
});

test("the success headline is the amount due when cash is short of the recorded total", () => {
  const sale = buildCompletedSale(
    { items: [cartItem()], method: "CASH", cashReceived: 10_000 },
    transaction({ total_amount: 12_000 }),
  );

  assert.deepEqual(saleHeadline(sale), { kind: "amount_due", amount: 2_000 });
});

test("the success headline of a QRIS sale is the recorded total", () => {
  const sale = buildCompletedSale(
    { items: [cartItem()], method: "QRIS", cashReceived: 0 },
    transaction({ total_amount: 12_000 }),
  );

  assert.deepEqual(saleHeadline(sale), { kind: "total", amount: 12_000 });
});

test("exact cash gives a change of zero, not an amount due", () => {
  const sale = buildCompletedSale(
    { items: [cartItem()], method: "CASH", cashReceived: 10_000 },
    transaction({ total_amount: 10_000 }),
  );

  assert.deepEqual(saleHeadline(sale), { kind: "change", amount: 0 });
});

test("transaction numbers are the first 8 characters, upper case", () => {
  assert.equal(shortTransactionCode("f1dc341a-9b2c-4d6e-8f00-123456789abc"), "F1DC341A");
  assert.equal(shortTransactionCode("txn-1234"), "TXN1234");
});
