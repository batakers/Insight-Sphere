import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");
const checkoutErrors = await import("../../src/app/lib/checkout-errors.ts");
const cartSync = await import("../../src/app/lib/cart-sync.ts");

const apiError = (status, detail) =>
  Object.assign(new Error(typeof detail === "string" ? detail : detail?.message ?? "error"), {
    status,
    raw: { detail },
  });
const names = { "p-1": "Indomie Goreng" };

test("insufficient stock 409 carries product, available and requested quantities", () => {
  const view = checkoutErrors.resolveCheckoutError(
    apiError(409, {
      code: "STOK_TIDAK_CUKUP",
      message: "Insufficient stock",
      product_id: "p-1",
      available: 2,
      requested: 3,
    }),
    names,
    "produk ini",
  );

  assert.equal(view.kind, "insufficient_stock");
  assert.deepEqual(view.params, { product: "Indomie Goreng", available: 2, requested: 3 });
  assert.equal(view.refreshProducts, true);
});

test("version conflict 409 has its own kind and refreshes products", () => {
  const view = checkoutErrors.resolveCheckoutError(
    apiError(409, { code: "STOK_CONFLICT", message: "Stock version conflict", product_id: "p-9" }),
    names,
    "produk ini",
  );

  assert.equal(view.kind, "stock_conflict");
  assert.equal(view.params.product, "produk ini");
  assert.equal(view.refreshProducts, true);
});

test("legacy 409 without a code is treated as a version conflict", () => {
  const view = checkoutErrors.resolveCheckoutError(
    apiError(409, "Stock version conflict. Another transaction updated this stock."),
    names,
    "produk ini",
  );

  assert.equal(view.kind, "stock_conflict");
});

test("unavailable product asks the cashier to remove it", () => {
  const view = checkoutErrors.resolveCheckoutError(
    apiError(400, { code: "PRODUK_TIDAK_TERSEDIA", message: "not for sale", product_id: "p-1" }),
    names,
    "produk ini",
  );

  assert.equal(view.kind, "product_unavailable");
  assert.equal(view.params.product, "Indomie Goreng");
  assert.equal(view.refreshProducts, true);
});

test("a sale without an open shift, or with a shift at another branch, has its own message", () => {
  for (const [code, kind] of [
    ["SHIFT_BELUM_DIBUKA", "no_shift"],
    ["SHIFT_CABANG_LAIN", "other_branch_shift"],
  ]) {
    const view = checkoutErrors.resolveCheckoutError(apiError(409, { code, message: "shift" }), names, "produk ini");
    assert.equal(view.kind, kind);
    assert.equal(view.refreshProducts, false);
    // Ditolak pasti: Bayar berikutnya memakai id baru.
    assert.equal(checkoutErrors.classifyCheckoutFailure(apiError(409, { code })).outcome, "rejected");
    const i18n = read("src/app/i18n.tsx");
    for (const part of ["title", "desc"]) {
      assert.equal(i18n.split(`"pos.checkout.error.${kind}.${part}":`).length - 1, 2, `${kind}.${part}`);
    }
  }
});

test("money that is far too high, or an unknown payment method, has its own message", () => {
  for (const [code, kind] of [
    ["UANG_DITERIMA_TIDAK_WAJAR", "cash_too_high"],
    ["METODE_BAYAR_TIDAK_DIKENAL", "payment_method"],
  ]) {
    const view = checkoutErrors.resolveCheckoutError(apiError(400, { code, message: "uang" }), names, "produk ini");
    assert.equal(view.kind, kind);
    assert.equal(view.refreshProducts, false);
    const i18n = read("src/app/i18n.tsx");
    for (const part of ["title", "desc"]) {
      assert.equal(i18n.split(`"pos.checkout.error.${kind}.${part}":`).length - 1, 2, `${kind}.${part}`);
    }
  }
});

test("a cash sale sends the money received, a QRIS sale does not", () => {
  assert.match(read("src/app/hooks/useCheckout.ts"), /cashReceived == null \? \{\} : \{ cash_received: cashReceived \}/);
  assert.match(read("src/app/components/pages/KasirPage.tsx"), /sale\.method === "CASH" \? sale\.cashReceived : null/);
});

test("other errors keep their message", () => {
  const view = checkoutErrors.resolveCheckoutError(apiError(500, "Internal Server Error during checkout."), names, "x");

  assert.equal(view.kind, "unknown");
  assert.equal(view.message, "Internal Server Error during checkout.");
  assert.equal(view.refreshProducts, false);
});

test("demo fallback only covers an unreachable backend in demo mode", () => {
  const networkError = new TypeError("fetch failed");

  assert.equal(checkoutErrors.shouldUseDemoCheckoutFallback(networkError, true), true);
  assert.equal(checkoutErrors.shouldUseDemoCheckoutFallback(networkError, false), false);
  // Proxy Next (/api/backend) menjawab 503 kalau backend tidak terjangkau.
  for (const status of [502, 503, 504]) {
    assert.equal(checkoutErrors.shouldUseDemoCheckoutFallback(apiError(status, "down"), true), true, `${status}`);
    assert.equal(checkoutErrors.shouldUseDemoCheckoutFallback(apiError(status, "down"), false), false, `${status}`);
  }
  for (const status of [400, 401, 409, 422, 500]) {
    assert.equal(checkoutErrors.shouldUseDemoCheckoutFallback(apiError(status, "x"), true), false, `${status}`);
  }
});

test("client_txn_id is reused only when the previous outcome is unknown", () => {
  assert.equal(checkoutErrors.shouldReuseClientTxnId(new TypeError("fetch failed")), true);
  for (const status of [408, 500, 502, 503, 504]) {
    assert.equal(checkoutErrors.shouldReuseClientTxnId(apiError(status, "x")), true, `${status}`);
  }
  for (const status of [400, 401, 403, 409, 422]) {
    assert.equal(checkoutErrors.shouldReuseClientTxnId(apiError(status, "x")), false, `${status}`);
  }
});

const cartItem = (overrides = {}) => ({
  product_id: "p-1",
  sku: "SKU-1",
  name: "Indomie Goreng",
  price: 3_000,
  quantity: 2,
  unit: "pcs",
  version_at_add: 1,
  ...overrides,
});
const product = (overrides = {}) => ({
  id: "p-1",
  sku: "SKU-1",
  name: "Indomie Goreng",
  category: "Sembako",
  family: "GROCERY I",
  unit: "pcs",
  base_price: 3_500,
  current_stock: 10,
  version: 4,
  ...overrides,
});

test("cart items follow the latest product price and stock version", () => {
  const synced = cartSync.syncCartItems([cartItem()], [product()]);

  assert.equal(synced[0].price, 3_500);
  assert.equal(synced[0].version_at_add, 4);
  assert.equal(synced[0].quantity, 2);
});

test("custom-price cart items keep the cashier's price but take the new version", () => {
  const synced = cartSync.syncCartItems([cartItem({ custom_price: true, price: 7_000 })], [product()]);

  assert.equal(synced[0].price, 7_000);
  assert.equal(synced[0].version_at_add, 4);
});

test("cart sync returns the same array when nothing changed", () => {
  const items = [cartItem({ price: 3_500, version_at_add: 4 }), cartItem({ product_id: "gone" })];

  assert.equal(cartSync.syncCartItems(items, [product()]), items);
  assert.equal(cartSync.syncCartItems(items, []), items);
});

test("recorded total that differs from the cart subtotal is flagged", () => {
  const items = [cartItem({ price: 3_000, quantity: 2 }), cartItem({ product_id: "p-2", price: 1_500, quantity: 1 })];

  assert.equal(cartSync.cartSubtotal(items), 7_500);
  assert.equal(cartSync.hasTotalDrift(7_500, items), false);
  assert.equal(cartSync.hasTotalDrift(7_500.2, items), false);
  assert.equal(cartSync.hasTotalDrift(8_500, items), true);
});

test("useCheckout surfaces API errors and refreshes POS products", () => {
  const hook = read("src/app/hooks/useCheckout.ts");

  assert.match(hook, /shouldUseDemoCheckoutFallback\(error, isDemoDataEnabled\(\)\)/);
  assert.match(hook, /resolveCheckoutError\(/);
  assert.match(hook, /invalidateQueries\(\{ queryKey: \["pos", "products"\] \}\)/);
  assert.match(hook, /t\(`pos\.checkout\.error\.\$\{view\.kind\}\.title`/);
  // Id yang dipakai ulang sekarang diatur pos-pending-checkout (review R4);
  // shouldReuseClientTxnId dipakai classifyCheckoutFailure.
  assert.match(hook, /useState<\{ key: string \| null; pending: PendingCheckout \| null \}>/);
  assert.match(hook, /classifyCheckoutFailure\(error\)/);
  assert.match(hook, /hasTotalDrift\(result\.total_amount, items, discount\?\.amount\)/);
});

test("the POS cart is kept in sync with refreshed products", () => {
  const cart = read("src/app/hooks/useCart.ts");
  const kasir = read("src/app/components/pages/KasirPage.tsx");

  assert.match(cart, /syncCartItems\(prev, products\)/);
  assert.match(kasir, /syncWithProducts\(everything\)/);
});

test("transactionService keeps the ApiError so the 409 detail reaches the UI", () => {
  const service = read("src/app/services/transactionService.ts");

  assert.doesNotMatch(service, /new Error\("STOK_CONFLICT"\)/);
});

test("checkout error texts exist in both languages", () => {
  const i18n = read("src/app/i18n.tsx");

  const prefixes = ["insufficient_stock", "stock_conflict", "product_unavailable", "unknown"].map(
    (kind) => `pos.checkout.error.${kind}`,
  );
  for (const prefix of [...prefixes, "pos.checkout.total_changed"]) {
    for (const part of ["title", "desc"]) {
      const key = `"${prefix}.${part}"`;
      assert.equal(i18n.split(key).length - 1, 2, `expected ${key} in id and en`);
    }
  }
});
