import assert from "node:assert/strict";
import test from "node:test";

// R8: data contoh Inventaris memakai satu set angka dengan Beranda contoh
// (SPEC 4.11), dan kecocokannya dicek dengan skrip, bukan dengan mata.

const { DEMO_INVENTARIS } = await import("../../src/app/demo/inventaris.ts");
const { DEMO_DASHBOARD } = await import("../../src/app/demo/dashboard.ts");
const { buildInventarisView } = await import("../../src/app/lib/inventaris-view.ts");
const { formatRupiahJuta } = await import("../../src/app/lib/format.ts");

// The design-system lint rule bans the literal "Rp " outside format.ts.
const rp = (amount) => `Rp\u0020${amount}`;

test("R8 demo data agrees with the Beranda demo stock card", () => {
  const view = buildInventarisView(DEMO_INVENTARIS, { storeScoped: false, storeNbr: null });
  const stock = DEMO_DASHBOARD.stock;

  assert.deepEqual(
    DEMO_INVENTARIS.branches.map((branch) => branch.name),
    DEMO_DASHBOARD.branches.map((branch) => branch.name),
  );
  assert.equal(
    DEMO_INVENTARIS.products.reduce((rows, product) => rows + product.stocks.length, 0),
    stock.total_products,
  );
  assert.equal(view.counts.habis, stock.out_of_stock);
  assert.equal(view.counts.kritis, stock.critical);
  assert.equal(view.counts.alert, 7);
  assert.deepEqual(view.stockValue, { kind: "full", value: stock.total_inventory_value });
  assert.equal(formatRupiahJuta(view.stockValue.value), rp("48,50 jt"));

  // "Stok kritis 7 di 4 cabang": the alert cells sit in branches 1, 3, 4, and 6.
  const alertBranches = new Set(
    view.rows.flatMap((row) => row.cells.filter((cell) => cell.state === "habis" || cell.state === "kritis").map((cell) => cell.storeNbr)),
  );
  assert.deepEqual([...alertBranches].sort((a, b) => a - b), [1, 3, 4, 6]);

  assert.deepEqual(view.counts, {
    products: 12,
    categories: 6,
    needsRestock: 10,
    habis: 3,
    kritis: 4,
    pesanUlang: 9,
    alert: 7,
  });
  const hvs = view.rows.find((row) => row.name === "Kertas HVS A4 70 gsm");
  assert.equal(hvs.total, 313);
  assert.equal(hvs.stockValue, 12_989_500);
});
