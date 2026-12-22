import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

const { buildReceiptHtml, RECEIPT_LOGO } = await import("../../src/app/lib/pos-receipt.ts");
const { formatRupiah } = await import("../../src/app/lib/format.ts");

const labels = {
  title: "Struk penjualan",
  number: "No.",
  total: "Total",
  cash: "Tunai",
  change: "Kembalian",
  amountDue: "Kurang bayar",
  paid: "Lunas",
  thanks: "Terima kasih, Kak!",
  madeWith: "dibuat dengan",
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
});

test("receipt prints the short transaction number used across Ritma", () => {
  const html = buildReceiptHtml(
    sale({ transactionId: "f1dc341a-9b2c-4d6e-8f00-123456789abc" }),
    labels,
    "id-ID",
    printedAt,
    formatRupiah,
  );
  assert.ok(html.includes("No. F1DC341A"));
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

test("a reprinted cash sale without a recorded amount says cash, not QRIS", () => {
  const html = buildReceiptHtml(sale({ method: "cash", cash: null }), labels, "id-ID", printedAt, formatRupiah);
  assert.match(html, /Tunai<\/span><span[^>]*>Lunas/);
  assert.ok(!html.includes("QRIS"));
  // Cara bayar lama di luar tunai dan QRIS ditulis apa adanya.
  const card = buildReceiptHtml(sale({ method: "DEBIT", cash: null }), labels, "id-ID", printedAt, formatRupiah);
  assert.match(card, /DEBIT<\/span><span[^>]*>Lunas/);
});

test("receipt shows the paid marker for non-cash sales", () => {
  const html = buildReceiptHtml(sale({ method: "QRIS", cash: null }), labels, "id-ID", printedAt, formatRupiah);
  assert.ok(html.includes("QRIS"));
  assert.ok(html.includes("Lunas"));
  assert.ok(!html.includes("Kembalian"));
});

test("receipt prints the store name, branch, and cashier, not Ritma", () => {
  const html = buildReceiptHtml(sale(), labels, "id-ID", printedAt, formatRupiah, {
    storeName: "Toko Contoh",
    branchName: "Cempaka Putih",
    cashierName: "Ayu",
  });
  assert.match(html, /<h2>Toko Contoh<\/h2>/);
  assert.match(html, /<p class="center">Cempaka Putih<\/p>/);
  assert.ok(html.includes("Ayu"));
  assert.doesNotMatch(html, /<h2>[^<]*ritma/i);
  assert.doesNotMatch(html, /InsightSphere/);
});

test("receipt falls back to the generic title when no store name is set", () => {
  const html = buildReceiptHtml(sale(), labels, "id-ID", printedAt, formatRupiah, {
    storeName: null,
    branchName: "Cempaka Putih",
    cashierName: null,
  });
  assert.match(html, /<h2>Struk penjualan<\/h2>/);
  assert.ok(html.includes("Cempaka Putih"));
});

test("receipt escapes the store, branch, and cashier names", () => {
  const html = buildReceiptHtml(sale(), labels, "id-ID", printedAt, formatRupiah, {
    storeName: "<script>x</script>",
    branchName: "A & B",
    cashierName: "\"Ayu\"",
  });
  assert.ok(html.includes("&lt;script&gt;x&lt;/script&gt;"));
  assert.ok(html.includes("A &amp; B"));
  assert.ok(html.includes("&quot;Ayu&quot;"));
  assert.ok(!html.includes("<script>"));
});

test("receipt ends with the small line dibuat dengan ritma and the black logo", () => {
  const html = buildReceiptHtml(sale(), labels, "id-ID", printedAt, formatRupiah);
  const footer = html.slice(html.indexOf('<div class="footer">'));
  assert.ok(footer.includes("Terima kasih, Kak!"));
  assert.match(footer, /<span>dibuat dengan<\/span><svg [^>]*role="img" aria-label="ritma"/);
  assert.match(footer, /fill="black"/);
  // SPEC 4.11: kata logo minimal 14 mm di struk.
  assert.match(html, /\.made-with svg \{[^}]*width: 14mm/);
});

test("the receipt logo is the black master logo", () => {
  const master = readFileSync(fileURLToPath(new URL("../../../docs/brand/logo/ritma-logo-hitam.svg", import.meta.url)), "utf8");
  const path = master.match(/<path[^>]* d="([^"]+)"/)?.[1];
  assert.ok(path, "master path not found");
  assert.equal(RECEIPT_LOGO.path, path);
});
