import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

/*
 * Tahap 1 — diskon dengan PIN atasan di Kasir (SPEC 4.1).
 * Hitungannya harus sama persis dengan backend/domains/sales/pricing.py.
 */

const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");

const discount = await import("../../src/app/lib/pos-discount.ts");
const errors = await import("../../src/app/lib/checkout-errors.ts");
const cartSync = await import("../../src/app/lib/cart-sync.ts");
const { buildCompletedSale } = await import("../../src/app/lib/pos-completed-sale.ts");
const { buildReceiptHtml } = await import("../../src/app/lib/pos-receipt.ts");
const { formatRupiah } = await import("../../src/app/lib/format.ts");
const profil = await import("../../src/app/lib/profil-view.ts");
const pending = await import("../../src/app/lib/pos-pending-checkout.ts");

const item = (overrides = {}) => ({
  product_id: "p-1",
  sku: "HVS-A4",
  name: "Kertas HVS A4",
  price: 45_000,
  quantity: 2,
  unit: "rim",
  version_at_add: 3,
  ...overrides,
});
const CART = [item(), item({ product_id: "p-2", sku: "PLP", name: "Pulpen", price: 4_000 })];
const NOW = 1_000_000;

const approvalFor = (items, pcts, overrides = {}) => {
  const priced = discount.priceDiscount(items, pcts);
  return {
    approval_code: "kode-rahasia",
    expires_in_seconds: 300,
    approved_by: { id: "u-1", name: "Sari", role: "owner" },
    subtotal_amount: priced.subtotal,
    discount_pct: pcts.orderPct,
    discount_amount: priced.amount,
    total_amount: priced.total,
    ...overrides,
  };
};
const draft = (overrides = {}) => ({ scope: "order", orderPct: "10", itemPcts: {}, ...overrides });
const apply = (items, d = draft()) => {
  const result = discount.applyApproval(items, d, approvalFor(items, discount.draftPcts(d, items)), NOW);
  assert.equal(result.kind, "applied");
  return result.discount;
};

/* ---------- Isian persen ---------- */

test("a percent is 0 to 100 with at most two decimals, comma or dot", () => {
  assert.equal(discount.parseDiscountPct("10"), 10);
  assert.equal(discount.parseDiscountPct("12,5"), 12.5);
  assert.equal(discount.parseDiscountPct("33.33"), 33.33);
  assert.equal(discount.parseDiscountPct("100"), 100);
  assert.equal(discount.parseDiscountPct(""), 0);
  assert.equal(discount.parseDiscountPct("101"), null);
  assert.equal(discount.parseDiscountPct("1,234"), null);
  assert.equal(discount.parseDiscountPct("-5"), null);
  assert.equal(discount.parseDiscountPct(","), null);
});

test("typing that cannot become a valid percent is ignored", () => {
  assert.equal(discount.nextPctInput("1", "10"), "10");
  assert.equal(discount.nextPctInput("10", "10,"), "10,");
  assert.equal(discount.nextPctInput("10", "101"), "10");
  assert.equal(discount.nextPctInput("10", "10a"), "10");
  assert.equal(discount.nextPctInput("10", ""), "");
  assert.equal(discount.nextPctInput("", "8991234567890"), "");
});

test("only the chosen scope counts, and only for items in the cart", () => {
  const both = draft({ orderPct: "10", itemPcts: { "p-1": "5", gone: "50" } });
  assert.deepEqual(discount.draftPcts(both, CART), { orderPct: 10, itemPcts: {} });
  assert.deepEqual(discount.draftPcts({ ...both, scope: "items" }, CART), { orderPct: 0, itemPcts: { "p-1": 5 } });
  assert.equal(discount.draftPcts(draft({ orderPct: "," }), CART), null);
});

/* ---------- Hitungan ---------- */

test("item discounts first, then the order discount from what is left, like the server", () => {
  const priced = discount.priceDiscount(CART, { orderPct: 5, itemPcts: { "p-1": 10 } });
  assert.equal(priced.subtotal, 98_000);
  assert.deepEqual(priced.itemAmounts, { "p-1": 9_000 });
  assert.equal(priced.amount, 13_450);
  assert.equal(priced.total, 84_550);
});

test("each discount is rounded to the nearest rupiah, half up, without float drift", () => {
  const one = (price, pct) =>
    discount.priceDiscount([item({ price, quantity: 1 })], { orderPct: pct, itemPcts: {} }).amount;
  assert.equal(one(150, 33.33), 50);
  assert.equal(one(250, 1), 3);
  assert.equal(one(1_000, 1.15), 12);
  assert.equal(one(95_250, 10), 9_525);
  assert.equal(one(95_250, 100), 95_250);
  // Dibulatkan per barang, bukan sekali di akhir.
  const two = [item({ price: 250, quantity: 1 }), item({ product_id: "p-2", price: 250, quantity: 1 })];
  assert.equal(discount.priceDiscount(two, { orderPct: 0, itemPcts: { "p-1": 1, "p-2": 1 } }).amount, 6);
});

/* ---------- Persetujuan ---------- */

test("the approval request carries the whole cart", () => {
  const body = discount.approvalRequest(
    CART,
    { orderPct: 0, itemPcts: { "p-1": 10 } },
    { username: " sari ", pin: "123456", storeNbr: 3 },
  );
  assert.deepEqual(body, {
    username: "sari",
    pin: "123456",
    store_nbr: 3,
    discount_pct: 0,
    items: [
      { product_id: "p-1", quantity: 2, discount_pct: 10 },
      { product_id: "p-2", quantity: 2, discount_pct: 0 },
    ],
  });
});

test("an approval becomes the applied discount with the server's numbers", () => {
  const applied = apply(CART);
  assert.equal(applied.amount, 9_800);
  assert.equal(applied.total, 88_200);
  assert.deepEqual(applied.approval, { code: "kode-rahasia", approverName: "Sari", expiresAt: NOW + 300_000 });
});

test("an approval priced differently from the screen is not applied", () => {
  const response = approvalFor(CART, { orderPct: 10, itemPcts: {} }, { subtotal_amount: 99_000, total_amount: 89_100 });
  assert.deepEqual(discount.applyApproval(CART, draft(), response, NOW), { kind: "price_changed" });
});

test("a supervisor who is signed in needs no approval, and it never expires", () => {
  const own = discount.applyOwnDiscount(CART, draft());
  assert.equal(own.approval, null);
  assert.equal(own.total, 88_200);
  const state = { status: "applied", discount: own };
  assert.equal(discount.nextDiscountState(state, CART, NOW + 10_000_000), state);
});

test("who may give a discount without a PIN follows SPEC 4.1", () => {
  assert.equal(discount.canGiveDiscount("admin"), true);
  assert.equal(discount.canGiveDiscount("owner"), true);
  assert.equal(discount.canGiveDiscount("inventory_manager"), true);
  assert.equal(discount.canGiveDiscount("cashier"), false);
});

test("changing an item, a quantity, or a price drops the approval for good", () => {
  const state = { status: "applied", discount: apply(CART) };
  assert.equal(discount.nextDiscountState(state, CART, NOW), state);
  for (const changed of [
    [item({ quantity: 3 }), CART[1]],
    [CART[0]],
    [...CART, item({ product_id: "p-3" })],
    [item({ price: 46_000 }), CART[1]],
  ]) {
    const next = discount.nextDiscountState(state, changed, NOW);
    assert.equal(next.status, "dropped");
    assert.equal(next.reason, "changed");
    assert.ok(!JSON.stringify(next).includes("kode-rahasia"), "the code must be gone");
    // Mengembalikan keranjang tidak menghidupkan lagi persetujuannya.
    assert.equal(discount.nextDiscountState(next, CART, NOW), next);
  }
});

test("the approval ends after five minutes, and an empty cart has no discount", () => {
  const state = { status: "applied", discount: apply(CART) };
  assert.equal(discount.nextDiscountState(state, CART, NOW + 299_999), state);
  assert.equal(discount.nextDiscountState(state, CART, NOW + 300_000).reason, "expired");
  assert.deepEqual(discount.nextDiscountState(state, [], NOW), { status: "none" });
});

test("approval errors are told apart", () => {
  const kind = (status, code) => discount.classifyApprovalError({ status, raw: code ? { detail: { code } } : undefined });
  assert.equal(kind(403, "PENYETUJU_DITOLAK"), "rejected");
  assert.equal(kind(403, "PENYETUJU_TIDAK_BERHAK"), "not_allowed");
  assert.equal(kind(429, "PENYETUJU_TERKUNCI"), "locked");
  assert.equal(kind(429), "rate_limited");
  assert.equal(kind(400, "PRODUK_TIDAK_TERSEDIA"), "product_unavailable");
  assert.equal(kind(503), "unreachable");
  assert.equal(discount.classifyApprovalError(new Error("network")), "unreachable");
  assert.equal(kind(500), "unknown");
});

/* ---------- Bayar ---------- */

const PAYLOAD = {
  store_nbr: 3,
  payment_method: "CASH",
  cashier_id: "c-1",
  client_txn_id: "t-1",
  items: CART.map((i) => ({
    product_id: i.product_id,
    quantity: i.quantity,
    unit_price_at_time: i.price,
    version_at_transaction: i.version_at_add,
  })),
};

test("checkout sends the percents and the approval code, never the PIN", () => {
  const applied = apply(CART, draft({ scope: "items", itemPcts: { "p-1": "10" } }));
  const body = discount.withDiscountFields(PAYLOAD, applied);
  assert.equal(body.discount_pct, 0);
  assert.equal(body.discount_approval_code, "kode-rahasia");
  assert.deepEqual(body.items.map((i) => i.discount_pct), [10, 0]);
  assert.ok(!JSON.stringify(body).includes("pin"));
});

test("checkout without a discount is unchanged, and a supervisor's own sends no code", () => {
  assert.equal(discount.withDiscountFields(PAYLOAD, null), PAYLOAD);
  const own = discount.withDiscountFields(PAYLOAD, discount.applyOwnDiscount(CART, draft()));
  assert.equal(own.discount_pct, 10);
  assert.ok(!("discount_approval_code" in own));
});

test("the recorded total is compared with the discounted total", () => {
  assert.equal(cartSync.hasTotalDrift(88_200, CART, 9_800), false);
  assert.equal(cartSync.hasTotalDrift(98_000, CART, 9_800), true);
});

test("discount refusals at checkout have their own message", () => {
  const view = (status, code) => errors.resolveCheckoutError({ status, raw: { detail: { code } } }, {}, "barang ini");
  assert.equal(view(403, "DISKON_BUTUH_PERSETUJUAN").kind, "discount_approval");
  assert.equal(view(409, "PERSETUJUAN_TIDAK_BERLAKU").kind, "discount_approval");
  assert.equal(view(409, "PERSETUJUAN_TIDAK_COCOK").kind, "discount_mismatch");
  assert.equal(view(409, "PERSETUJUAN_TIDAK_COCOK").refreshProducts, true);
});

/* ---------- Layar sukses dan struk ---------- */

const recorded = (overrides = {}) => ({
  id: "f1dc341a-0000",
  total_amount: 84_550,
  subtotal_amount: 98_000,
  discount_pct: 5,
  discount_amount: 13_450,
  discount_approved_by_name: "Sari",
  date: "2026-12-22",
  time: "14:31:00",
  items: [
    { product_id: "p-1", quantity: 2, unit_price_at_time: 45_000, discount_pct: 10, discount_amount: 9_000, transaction_discount_amount: 4_050, subtotal: 76_950 },
    { product_id: "p-2", quantity: 2, unit_price_at_time: 4_000, discount_pct: 0, discount_amount: 0, transaction_discount_amount: 400, subtotal: 7_600 },
  ],
  ...overrides,
});
const LABELS = {
  title: "Struk penjualan", number: "No.", subtotal: "Subtotal", discount: "Diskon", total: "Total", cash: "Tunai",
  change: "Kembalian", amountDue: "Kurang bayar", paid: "Lunas", thanks: "Terima kasih", madeWith: "dibuat dengan",
};
const rupiah = (amount) => formatRupiah(amount).replace(/\u00a0/g, " ");
const rowsOf = (html) =>
  [...html.matchAll(/<div class="row[^"]*"><span>([^<]*)<\/span><span class="num">([^<]*)<\/span><\/div>/g)].map(
    (match) => [match[1], match[2].replace(/\u00a0/g, " ")],
  );

test("the completed sale keeps the recorded discount and its approver", () => {
  const sale = buildCompletedSale({ items: CART, method: "CASH", cashReceived: 100_000 }, recorded());
  assert.deepEqual(sale.discount, { amount: 13_450, orderPct: 5, orderAmount: 4_450, approvedBy: "Sari" });
  assert.deepEqual(sale.lines[0], {
    name: "Kertas HVS A4", quantity: 2, price: 45_000, lineTotal: 90_000, discount: { pct: 10, amount: 9_000 },
  });
  assert.equal(sale.lines[1].lineTotal, 8_000);
  assert.equal(sale.cash.change, 15_450);
});

test("a sale without a discount has no discount rows", () => {
  const sale = buildCompletedSale(
    { items: [item()], method: "QRIS", cashReceived: 0 },
    recorded({
      total_amount: 90_000, subtotal_amount: 90_000, discount_pct: 0, discount_amount: 0, discount_approved_by_name: null,
      items: [{ product_id: "p-1", quantity: 2, unit_price_at_time: 45_000, discount_pct: 0, discount_amount: 0, transaction_discount_amount: 0, subtotal: 90_000 }],
    }),
  );
  assert.equal(sale.discount, null);
  assert.doesNotMatch(buildReceiptHtml(sale, LABELS, "id-ID", new Date(), formatRupiah), /Diskon|Subtotal/);
});

test("the receipt adds up: item discounts, subtotal, order discount, total", () => {
  const sale = buildCompletedSale({ items: CART, method: "CASH", cashReceived: 100_000 }, recorded());
  assert.deepEqual(rowsOf(buildReceiptHtml(sale, LABELS, "id-ID", new Date(), formatRupiah)), [
    ["Diskon 10%", "-9.000"],
    ["Subtotal", "89.000"],
    ["Diskon 5%", "-4.450"],
    ["Total", rupiah(84_550)],
    ["Tunai", rupiah(100_000)],
    ["Kembalian", rupiah(15_450)],
  ]);
});

test("a retried payment counts as the same sale only with the same discount, like the server", () => {
  const plain = pending.saleFingerprint(CART, "CASH");
  const print = (d) => pending.saleFingerprint(CART, "CASH", discount.draftPcts(d, CART));
  assert.equal(pending.saleFingerprint(CART, "CASH", null), plain);
  assert.equal(print(draft({ orderPct: "0" })), plain);
  assert.notEqual(print(draft()), plain);
  assert.notEqual(print(draft({ orderPct: "5" })), print(draft()));
  const perItem = draft({ scope: "items", itemPcts: { "p-1": "10", "p-2": "5" } });
  assert.notEqual(print(perItem), print(draft()));
  assert.equal(
    pending.saleFingerprint([...CART].reverse(), "CASH", { orderPct: 0, itemPcts: { "p-2": 5, "p-1": 10 } }),
    print(perItem),
  );
});

/* ---------- Layar ---------- */

test("the discount dialog asks for a PIN without letting the browser keep it", () => {
  const dialog = read("src/app/components/pos/DiscountDialog.tsx");
  assert.match(dialog, /<ApproverFields/, "isian atasan bersama dengan refund (refund.test.mjs)");
  assert.match(dialog, /inputMode="decimal"/);
  assert.doesNotMatch(dialog, /localStorage|sessionStorage/);
  assert.doesNotMatch(read("src/app/hooks/useCartDiscount.ts"), /localStorage|sessionStorage/);
});

test("the discount button is off while offline or with an empty cart", () => {
  assert.match(read("src/app/components/pos/CartPanel.tsx"), /disabled=\{isEmpty \|\| !online \|\| isSubmitting\}/);
});

test("every approval error has a text in both languages", () => {
  const i18n = read("src/app/i18n.tsx");
  const keys = [
    ...discount.APPROVAL_ERRORS.map((kind) => `kasir.discount.error.${kind}`),
    ...["discount_approval", "discount_mismatch"].flatMap((kind) => [
      `pos.checkout.error.${kind}.title`,
      `pos.checkout.error.${kind}.desc`,
    ]),
  ];
  for (const key of keys) assert.equal(i18n.split(`"${key}":`).length - 1, 2, key);
});

test("a wrong PIN at the Kasir reads as a wrong PIN in the sign-in history", () => {
  assert.equal(profil.historyResult("FAILED", "supervisor_approval_failed"), "wrong_pin");
});
