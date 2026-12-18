import assert from "node:assert/strict";
import test from "node:test";

const { buildReceiptHtml } = await import("../../src/app/lib/pos-receipt.ts");
const { formatRupiah } = await import("../../src/app/lib/format.ts");

const labels = {
  title: "Struk",
  id: "ID",
  product: "Produk",
  qty: "Qty",
  price: "Harga",
  subtotal: "Sub",
  total: "Total",
  cash: "Tunai",
  change: "Kembalian",
  amountDue: "Kurang bayar",
  paid: "Lunas",
  thanks: "Terima kasih",
  tagline: "POS Retail Cerdas",
};

const line = (overrides = {}) => ({
  name: "Air Mineral",
  quantity: 2,
  price: 6_000,
  lineTotal: 12_000,
  ...overrides,
});

const sale = (overrides = {}) => ({
  transactionId: "txn-1234",
  total: 12_000,
  method: "CASH",
  lines: [line()],
  cash: { received: 20_000, change: 8_000 },
  recordedAt: { date: "2026-12-18", time: "10:15:00" },
  ...overrides,
});

const printedAt = new Date("2026-01-05T03:00:00Z");

test("receipt keeps the 48 mm body and no invalid page size", () => {
  const html = buildReceiptHtml(sale(), labels, "id-ID", printedAt, formatRupiah);
  assert.match(html, /width: 48mm/);
  assert.match(html, /@page \{ margin: 0 \}/);
  assert.doesNotMatch(html, /size: 58mm/);
});

test("receipt puts the name on its own row and qty x price beside the subtotal", () => {
  const html = buildReceiptHtml(sale(), labels, "id-ID", printedAt, formatRupiah);
  assert.match(html, /<div class="name">Air Mineral<\/div>/);
  assert.match(html, /<span class="calc">2 x 6\.000<\/span><span class="num">12\.000<\/span>/);
});

test("receipt item rows drop the currency prefix, total rows keep it", () => {
  const html = buildReceiptHtml(sale(), labels, "id-ID", printedAt, formatRupiah);
  const items = [...html.matchAll(/<div class="item">[\s\S]*?<\/div><\/div>/g)].map((m) => m[0]);
  assert.equal(items.length, 1);
  assert.ok(!items[0].includes(formatRupiah(0).slice(0, 2)));
  assert.ok(html.includes(`<span class="num">${formatRupiah(12_000)}</span>`));
  assert.ok(html.includes(`<span class="num">${formatRupiah(20_000)}</span>`));
});

test("money values never wrap and only the name may break", () => {
  const html = buildReceiptHtml(sale(), labels, "id-ID", printedAt, formatRupiah);
  assert.match(html, /\.num, \.calc \{[^}]*white-space: nowrap/);
  assert.match(html, /\.name \{[^}]*word-break: break-word/);
  assert.doesNotMatch(html, /body \{[^}]*word-break/);
});

test("receipt shows recorded total, cash and change", () => {
  const html = buildReceiptHtml(sale(), labels, "id-ID", printedAt, formatRupiah);
  assert.ok(html.includes(formatRupiah(12_000)));
  assert.ok(html.includes(formatRupiah(20_000)));
  assert.ok(html.includes(formatRupiah(8_000)));
  assert.ok(html.includes("txn-1234"));
});

test("receipt escapes product names", () => {
  const html = buildReceiptHtml(
    sale({ lines: [line({ name: "<b>Pulpen & Tinta</b>" })] }),
    labels,
    "id-ID",
    printedAt,
    formatRupiah,
  );
  assert.ok(html.includes("&lt;b&gt;Pulpen &amp; Tinta&lt;/b&gt;"));
  assert.ok(!html.includes("<b>Pulpen"));
});

test("receipt date is the recorded WIB date", () => {
  const html = buildReceiptHtml(
    sale({ recordedAt: { date: "2026-12-18", time: "00:30:00" } }),
    labels,
    "id-ID",
    printedAt,
    formatRupiah,
  );
  assert.ok(html.includes("18 Desember 2026"));
  assert.ok(html.includes("00.30"));
});

test("receipt falls back to the print time without a recorded time", () => {
  const html = buildReceiptHtml(sale({ recordedAt: null }), labels, "en-US", printedAt, formatRupiah);
  assert.ok(html.includes("2026"));
  assert.ok(html.includes("January"));
});

test("receipt shows the amount due, not a negative change, when cash is short", () => {
  const html = buildReceiptHtml(
    sale({ total: 12_000, cash: { received: 10_000, change: -2_000 } }),
    labels,
    "id-ID",
    printedAt,
    formatRupiah,
  );
  assert.ok(html.includes("Kurang bayar"));
  assert.ok(html.includes(formatRupiah(2_000)));
  assert.ok(!html.includes("Kembalian"));
});

test("receipt shows the paid marker for non-cash sales", () => {
  const html = buildReceiptHtml(sale({ method: "QRIS", cash: null }), labels, "id-ID", printedAt, formatRupiah);
  assert.ok(html.includes("QRIS"));
  assert.ok(html.includes("Lunas"));
  assert.ok(!html.includes("Kembalian"));
});
