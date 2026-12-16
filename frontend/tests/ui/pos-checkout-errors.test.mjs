import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");
const checkoutErrors = await import("../../src/app/lib/checkout-errors.ts");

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
  assert.equal(checkoutErrors.shouldUseDemoCheckoutFallback(apiError(409, { code: "STOK_CONFLICT" }), true), false);
  assert.equal(checkoutErrors.shouldUseDemoCheckoutFallback(apiError(500, "boom"), true), false);
});

test("useCheckout surfaces API errors and refreshes POS products", () => {
  const hook = read("src/app/hooks/useCheckout.ts");

  assert.match(hook, /shouldUseDemoCheckoutFallback\(error, isDemoDataEnabled\(\)\)/);
  assert.match(hook, /resolveCheckoutError\(/);
  assert.match(hook, /invalidateQueries\(\{ queryKey: \["pos", "products"\] \}\)/);
  assert.match(hook, /t\(`pos\.checkout\.error\.\$\{view\.kind\}\.title`/);
});

test("transactionService keeps the ApiError so the 409 detail reaches the UI", () => {
  const service = read("src/app/services/transactionService.ts");

  assert.doesNotMatch(service, /new Error\("STOK_CONFLICT"\)/);
});

test("checkout error texts exist in both languages", () => {
  const i18n = read("src/app/i18n.tsx");

  for (const kind of ["insufficient_stock", "stock_conflict", "product_unavailable", "unknown"]) {
    for (const part of ["title", "desc"]) {
      const key = `"pos.checkout.error.${kind}.${part}"`;
      assert.equal(i18n.split(key).length - 1, 2, `expected ${key} in id and en`);
    }
  }
});
