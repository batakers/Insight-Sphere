import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

// Refund (SPEC 4.4): isian, nilai yang sama dengan server, dan layarnya di Riwayat transaksi.

const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");
const refund = await import("../../src/app/lib/refund-view.ts");

const item = (id, name, quantity, subtotal, refunded = 0) => ({
  id, product_name: name, quantity, subtotal, refunded_quantity: refunded,
});
const DETAIL = {
  items: [item("b", "Pulpen", 3, 20_000), item("a", "Kertas", 1, 43_000), item("c", "Map", 2, 8_000, 2)],
};
const LINES = refund.refundLines(DETAIL);
const draft = (changes = {}) => ({ ...refund.emptyRefund(LINES), reason: "wrong_item", ...changes });

test("only items that were not returned yet can be refunded, by name", () => {
  assert.deepEqual(LINES.map((line) => [line.name, line.left]), [["Kertas", 1], ["Pulpen", 3]]);
});

test("a single item left is chosen from the start; otherwise nothing is", () => {
  assert.deepEqual(refund.emptyRefund(LINES).quantities, {});
  const [paper] = LINES;
  assert.deepEqual(refund.emptyRefund([paper]).quantities, { a: 1 });
});

test("piece by piece adds up to what was paid, with the same rounding as the server", () => {
  // Sama dengan test_refunding_piece_by_piece_adds_up_to_what_was_paid di backend.
  for (const [subtotal, quantity] of [[10_000, 3], [9_999, 7], [1, 2], [0, 5], [95_250, 6]]) {
    const parts = Array.from({ length: quantity }, (_, refunded) =>
      refund.refundAmount({ subtotal, quantity, refunded }, 1));
    assert.equal(parts.reduce((sum, part) => sum + part, 0), subtotal);
    assert.equal(refund.refundAmount({ subtotal, quantity, refunded: 0 }, quantity), subtotal);
  }
  // Angka yang diuji lewat API di test_refund_value_follows_the_discounted_price.
  assert.equal(refund.refundAmount({ subtotal: 20_000, quantity: 3, refunded: 0 }, 1), 6_667);
  assert.equal(refund.refundAmount({ subtotal: 20_000, quantity: 3, refunded: 1 }, 2), 13_333);
});

test("the request carries the total on screen, the chosen items, and the supervisor", () => {
  const filled = draft({ quantities: { a: 1, b: 2 }, damaged: { b: true }, note: "  salah ukuran " });
  assert.equal(refund.refundTotal(LINES, filled), 43_000 + 13_333);
  assert.deepEqual(refund.refundRequest(LINES, filled, { username: " sari ", pin: "4826" }, "key-1"), {
    items: [
      { item_id: "a", quantity: 1, damaged: false },
      { item_id: "b", quantity: 2, damaged: true },
    ],
    reason: "wrong_item",
    note: "salah ukuran",
    total_amount: 56_333,
    client_refund_id: "key-1",
    username: "sari",
    pin: "4826",
  });
  const own = refund.refundRequest(LINES, filled, null, "key-1");
  assert.equal("pin" in own || "username" in own, false);
});

test("the damaged reason marks every item, until one is changed by hand", () => {
  const broken = draft({ reason: "damaged", damaged: { a: false } });
  assert.equal(refund.isDamaged(broken, "a"), false);
  assert.equal(refund.isDamaged(broken, "b"), true);
  assert.equal(refund.isDamaged(draft(), "b"), false);
});

test("nothing is sent without an item, a reason, or the note that 'other' needs", () => {
  const quantities = { a: 1 };
  assert.equal(refund.isRefundReady(LINES, draft()), false);
  assert.equal(refund.isRefundReady(LINES, draft({ quantities, reason: null })), false);
  assert.equal(refund.isRefundReady(LINES, draft({ quantities, reason: "other", note: "  " })), false);
  assert.equal(refund.isRefundReady(LINES, draft({ quantities, reason: "other", note: "warna" })), true);
  assert.equal(refund.refundRequest(LINES, draft(), null, "key"), null);
});

test("the receipt number may be typed with spaces, dashes, or lowercase, but must be complete", () => {
  assert.equal(refund.receiptNumber(" #f1dc-341a "), "F1DC341A");
  for (const wrong of ["", "F1DC341", "F1DC341AB", "F1DC341Z"]) assert.equal(refund.receiptNumber(wrong), null);
});

test("server answers become one of our own messages", () => {
  const failed = (status, code) => refund.classifyRefundError({ status, raw: { detail: code ? { code } : "x" } });
  assert.equal(failed(404, "TRANSAKSI_TIDAK_DITEMUKAN"), "not_found");
  assert.equal(failed(409, "SHIFT_BELUM_DIBUKA"), "no_shift");
  assert.equal(failed(409, "REFUND_MELEBIHI_PEMBELIAN"), "changed");
  assert.equal(failed(429, "PENYETUJU_TERKUNCI"), "locked");
  assert.equal(failed(429), "rate_limited");
  assert.equal(failed(503), "unreachable");
  assert.equal(refund.classifyRefundError(new TypeError("offline")), "unreachable");
  assert.equal(failed(500), "unknown");
});

test("a failed search never speaks of a refund, because nothing was saved yet", () => {
  assert.equal(refund.classifySearchError(new TypeError("offline")), "search_unreachable");
  assert.equal(refund.classifySearchError({ status: 503, raw: { detail: "x" } }), "search_unreachable");
  assert.equal(refund.classifySearchError({ status: 500, raw: { detail: "x" } }), "search_unknown");
  const notFound = { status: 404, raw: { detail: { code: "TRANSAKSI_TIDAK_DITEMUKAN" } } };
  assert.equal(refund.classifySearchError(notFound), "not_found", "jawaban yang jelas tetap dipakai");
  const texts = [...read("src/app/i18n.tsx").matchAll(/"refund\.error\.search_[a-z]+": "([^"]+)"/g)].map((match) => match[1]);
  assert.equal(texts.length, 4, "dua pesan dalam dua bahasa");
  for (const text of texts) assert.doesNotMatch(text, /refund/i);
  // Saat menyimpan, ketidakpastian itu benar dan tetap harus dikatakan.
  assert.equal(refund.classifyRefundError(new TypeError("offline")), "unreachable");
  const [find, form] = dialog().split("function RefundForm(");
  assert.match(find, /setError\(classifySearchError\(failure\)\)/);
  assert.match(form, /classifyRefundError\(failure\)/);
});

/* ---------- Layar ---------- */

const dialog = () => read("src/app/components/riwayat/RefundDialog.tsx");

test("every refund reason and error has a text in both languages", () => {
  const i18n = read("src/app/i18n.tsx");
  const keys = [
    ...refund.REFUND_REASONS.map((reason) => `refund.reason.${reason}`),
    ...refund.REFUND_ERRORS.map((kind) => `refund.error.${kind}`),
  ];
  for (const key of keys) assert.equal(i18n.split(`"${key}":`).length - 1, 2, key);
  const used = [...dialog().matchAll(/"(refund\.[a-z_.]+)"/g)].map((match) => match[1]);
  assert.ok(used.length > 15);
  for (const key of used) assert.equal(i18n.split(`"${key}":`).length - 1, 2, key);
});

test("the supervisor PIN lives only in memory, and the browser does not offer to keep it", () => {
  assert.match(dialog(), /<ApproverFields/);
  assert.doesNotMatch(dialog(), /localStorage|sessionStorage|<form/);
  const fields = read("src/app/components/pos/ApproverFields.tsx");
  assert.match(fields, /<PinField/);
  assert.match(fields, /autoComplete="one-time-code"/);
});

test("the dialog says how much to give back only after the server answered", () => {
  const source = dialog();
  assert.match(source, /await onSubmit\(/);
  assert.match(source, /formatRupiah\(done\.total_amount\)/, "angka dari jawaban server");
  assert.doesNotMatch(source, /setTimeout|toast\./);
});

test("a cashier starts with the receipt number; only admin and owner start from a sale", () => {
  const page = read("src/app/components/pages/TransactionHistoryPage.tsx");
  assert.match(page, /onRefund: mine \|\| demo \? null :/);
  assert.match(page, /needsApproval=\{mine\}/);
  const service = read("src/app/services/transactionService.ts");
  assert.match(service, /\/transactions\/by-number\/\$\{number\}/);
  assert.match(service, /\/transactions\/\$\{id\}\/refunds/);
});

test("a failed try and every edit empty the supervisor PIN, for a refund and for a discount", () => {
  // Without this the cashier can enlarge what the supervisor just saw, and approve it alone.
  for (const source of [dialog(), read("src/app/components/pos/DiscountDialog.tsx")]) {
    const change = source.slice(source.indexOf("const change = ("), source.indexOf("const submit = async"));
    assert.match(change, /setPin\(""\)/);
    const submit = source.slice(source.indexOf("const submit = async"));
    assert.match(submit, /setPin\(""\);\s+setError\(\{ kind/);
    assert.doesNotMatch(submit, /if \([^)]*\)+ setPin\(""\)/);
  }
});
