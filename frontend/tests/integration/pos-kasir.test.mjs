import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

/*
 * R4 — Kasir layar penuh dan sukses bayar (SPEC 7, Tahap 1R).
 * Aturan bayar dan katalog diuji sebagai fungsi murni; komponen dicek dari
 * sumbernya, sama seperti test hardcode-* dan ritma-shell.
 */

const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");

const payment = await import("../../src/app/lib/pos-payment.ts");
const catalog = await import("../../src/app/lib/pos-catalog.ts");
const orders = await import("../../src/app/lib/cart-storage.ts");
const { formatRupiah } = await import("../../src/app/lib/format.ts");

const KASIR_FILES = {
  page: "src/app/components/pages/KasirPage.tsx",
  cart: "src/app/components/pos/CartPanel.tsx",
  success: "src/app/components/pos/PaymentModal.tsx",
  card: "src/app/components/pos/ProductCard.tsx",
  discount: "src/app/components/pos/DiscountDialog.tsx",
  shiftOpen: "src/app/components/shift/OpenShiftDialog.tsx",
  shiftClose: "src/app/components/shift/CloseShiftDialog.tsx",
  shiftCount: "src/app/components/shift/CashCounter.tsx",
};

/* -------------------------------------------------------------------------
 * Bayar hanya Tunai dan QRIS (SPEC 4.2)
 * -----------------------------------------------------------------------*/

test("payment options are Tunai and QRIS only", () => {
  assert.deepEqual([...payment.PAYMENT_METHODS], ["CASH", "QRIS"]);
});

test("no Split payment is left in the Kasir, the checkout payload, or the texts", () => {
  const sources = {
    ...KASIR_FILES,
    checkout: "src/app/hooks/useCheckout.ts",
    sale: "src/app/lib/pos-completed-sale.ts",
    receipt: "src/app/lib/pos-receipt.ts",
    types: "src/app/types/pos.ts",
  };
  for (const file of Object.values(sources)) {
    const source = read(file);
    assert.doesNotMatch(source, /\bSPLIT\b/, `${file} still knows SPLIT`);
    assert.doesNotMatch(source, /["'`]split["'`]/i, `${file} still offers split`);
    assert.doesNotMatch(source, /method_split|pos\.pay\.split|confirm_split/, `${file} still uses a split text`);
  }

  const i18n = read("src/app/i18n.tsx");
  for (const key of ["pos.cart.method_split", "pos.pay.split", "pos.pay.split_cash", "pos.pay.confirm_split"]) {
    assert.ok(!i18n.includes(`"${key}"`), `${key} should be removed from i18n`);
  }

  const checkout = read("src/app/hooks/useCheckout.ts");
  assert.match(checkout, /paymentMethod: PaymentMethod/);
  assert.match(checkout, /payment_method: paymentMethod/);
});

/* -------------------------------------------------------------------------
 * Refund, Layanan, dan Antrian disembunyikan (SPEC 4.10, Tahap 1)
 * -----------------------------------------------------------------------*/

test("Refund, Layanan, Antrian, and Cek Stok are not reachable from the Kasir", () => {
  const kasir = read(KASIR_FILES.page);
  const cart = read(KASIR_FILES.cart);

  for (const component of ["RefundModal", "ServicePanel", "JobQueuePanel", "StockCheckView"]) {
    assert.doesNotMatch(kasir, new RegExp(`\\b${component}\\b`), `KasirPage still uses ${component}`);
    assert.doesNotMatch(cart, new RegExp(`\\b${component}\\b`), `CartPanel still uses ${component}`);
  }
  for (const key of ["pos.refund", "pos.nav_service", "pos.nav_queue", "pos.nav_stock", "pos.shift.morning"]) {
    assert.ok(!kasir.includes(`"${key}"`), `KasirPage still shows ${key}`);
  }
});

test("a discount only comes through the approval dialog, never from the cart itself", () => {
  const cart = read(KASIR_FILES.cart);
  const kasir = read(KASIR_FILES.page);
  const hook = read("src/app/hooks/useCart.ts");

  for (const source of [cart, kasir, hook]) {
    assert.doesNotMatch(source, /setItemDiscount|setTxnDiscount|updatePrice|customPriceProduct/);
  }
  assert.match(kasir, /<DiscountDialog/);
  assert.match(cart, /onOpenDiscount/);
});

/* -------------------------------------------------------------------------
 * Shift (SPEC 4.3): jual hanya dengan shift terbuka, di cabang shift itu
 * -----------------------------------------------------------------------*/

test("the Kasir sells at the branch of the open shift", () => {
  const kasir = read(KASIR_FILES.page);
  const checkout = read("src/app/hooks/useCheckout.ts");

  // T2-25: cabang shift dulu, lalu cabang yang dipilih di sidebar (aturannya diuji di pilihan-cabang.test.mjs).
  assert.match(kasir, /tillBranch\(\{\s*shiftStore: shift\?\.store_nbr \?\? null,\s*storeNbr: scope\.storeNbr,/);
  assert.match(kasir, /useProducts\(storeNbr \?\? undefined, storeNbr !== null\)/);
  assert.match(kasir, /useCheckout\(storeNbr\)/);
  assert.match(checkout, /export function useCheckout\(storeNbr: number \| null\)/);
  assert.match(checkout, /store_nbr: storeNbr/);
  assert.match(checkout, /pendingStorageKey\(user\.id, storeNbr\)/);
  assert.doesNotMatch(checkout, /user\??\.storeNbr/);
});

test("without a shift the Kasir asks to open one, but only after the server said there is none", () => {
  const kasir = read(KASIR_FILES.page);

  // `undefined` = belum tahu (memuat atau gagal): tidak ada dialog, dan server yang memutuskan saat Bayar.
  assert.match(kasir, /const needsShift = online && shift === null/);
  assert.match(kasir, /\{needsShift && !completedSale && \(\s*<OpenShiftDialog/);
  assert.match(kasir, /<CloseShiftDialog/);
  assert.match(kasir, /"kasir\.shift\.error"/);
  // F1 dan F2 tidak bekerja di belakang dialog shift.
  assert.match(kasir, /if \(discountOpen \|\| cameraOpen \|\| needsShift \|\| closingShift\)/);
});

test("a sale reloads the shift: it voids an earlier count, and a refusal means the shift is gone", () => {
  const kasir = read(KASIR_FILES.page);
  assert.match(kasir, /result\.kind === "no_shift" \|\| result\.kind === "other_branch_shift"/);
  assert.match(kasir, /if \(result\.success\) \{[^}]*?void currentShift\.refresh\(\)/);
  assert.match(kasir, /"other_branch_shift"\) void currentShift\.refresh\(\)/);
});

/* -------------------------------------------------------------------------
 * Uang tunai
 * -----------------------------------------------------------------------*/

test("cash input keeps digits only", () => {
  assert.equal(payment.parseCashInput(formatRupiah(100_000)), 100_000);
  assert.equal(payment.parseCashInput("100.000"), 100_000);
  assert.equal(payment.parseCashInput("50000"), 50_000);
  assert.equal(payment.parseCashInput(""), 0);
  assert.equal(payment.parseCashInput("abc"), 0);
});

test("cash typing stops at the total plus one million rupiah and keeps the previous value", () => {
  assert.equal(payment.maxCashReceived(95_250), 1_095_250);
  assert.equal(payment.nextCashInput(0, "1", 95_250), 1);
  assert.equal(payment.nextCashInput(10_000, "100000", 95_250), 100_000);
  assert.equal(payment.nextCashInput(1_095_250, "1.095.250", 95_250), 1_095_250);
  // Satu digit lagi melewati batas: ketikan diabaikan, nilai lama tetap.
  assert.equal(payment.nextCashInput(1_000_000, "10.000.000", 95_250), 1_000_000);
  assert.equal(payment.nextCashInput(100_000, "", 95_250), 0);
});

test("a barcode scanned into the cash field cannot make a huge or zero amount", () => {
  const total = 95_250;
  let cash = 0;
  for (const digit of "8991234567890") {
    cash = payment.nextCashInput(cash, `${cash > 0 ? formatRupiah(cash, { noPrefix: true }) : ""}${digit}`, total);
  }
  assert.ok(cash > 0 && cash <= payment.maxCashReceived(total), `cash ${cash}`);

  // 17 digit sekaligus (dulu kembali ke 0) juga diabaikan.
  assert.equal(payment.nextCashInput(100_000, "1".repeat(17), total), 100_000);
});

test("deleting digits is always allowed, even above the limit", () => {
  // Uang diketik saat total besar, lalu pesanan dikurangi.
  assert.equal(payment.nextCashInput(50_000_000, "5.000.000", 10_000), 5_000_000);
});

test("quick cash amounts round up to likely notes and skip the exact total", () => {
  assert.deepEqual(payment.quickCashAmounts(95_250), [100_000, 150_000]);
  assert.deepEqual(payment.quickCashAmounts(4_250), [5_000, 10_000]);
  assert.deepEqual(payment.quickCashAmounts(43_000), [45_000, 50_000]);
  assert.deepEqual(payment.quickCashAmounts(100_000), [150_000]);
  assert.deepEqual(payment.quickCashAmounts(0), []);
});

test("change is cash received minus the total, negative when short", () => {
  assert.equal(payment.cashChange(95_250, 100_000), 4_750);
  assert.equal(payment.cashChange(95_250, 90_000), -5_250);
});

test("pay is blocked for an empty cart, short cash, or a running checkout", () => {
  const base = { itemCount: 2, method: "CASH", total: 10_000, cashReceived: 10_000, submitting: false };

  assert.equal(payment.payBlockReason(base), null);
  assert.equal(payment.payBlockReason({ ...base, itemCount: 0 }), "empty");
  assert.equal(payment.payBlockReason({ ...base, cashReceived: 9_999 }), "cash_short");
  assert.equal(payment.payBlockReason({ ...base, method: "QRIS", cashReceived: 0 }), null);
  assert.equal(payment.payBlockReason({ ...base, submitting: true }), "submitting");
});

/* -------------------------------------------------------------------------
 * Kartu produk: tombol +, − / +, dan Habis
 * -----------------------------------------------------------------------*/

const product = (overrides = {}) => ({
  id: "p-1",
  sku: "HVS-A4",
  name: "Kertas HVS A4 70 gsm",
  current_stock: 24,
  ...overrides,
});

test("a product with stock 0 is out of stock and cannot be added", () => {
  const state = catalog.productCardState(product({ current_stock: 0 }), 0);

  assert.equal(state.status, "out_of_stock");
  assert.equal(state.canIncrement, false);
  assert.equal(state.inCart, false);
});

test("a product not in the cart shows the round + button", () => {
  const state = catalog.productCardState(product(), 0);

  assert.equal(state.status, "available");
  assert.equal(state.inCart, false);
  assert.equal(state.canIncrement, true);
});

test("a product in the cart shows − / + and + stops at the stock", () => {
  const some = catalog.productCardState(product({ current_stock: 3 }), 2);
  assert.equal(some.inCart, true);
  assert.equal(some.quantity, 2);
  assert.equal(some.canIncrement, true);
  assert.equal(some.canDecrement, true);

  const all = catalog.productCardState(product({ current_stock: 3 }), 3);
  assert.equal(all.canIncrement, false);
});

test("a product sold out after it was added still shows its cart quantity", () => {
  const state = catalog.productCardState(product({ current_stock: 0 }), 2);

  assert.equal(state.status, "out_of_stock");
  assert.equal(state.inCart, true);
  assert.equal(state.canIncrement, false);
  assert.equal(state.canDecrement, true);
});

test("services have no stock limit", () => {
  const state = catalog.productCardState(product({ current_stock: 0, is_service: true }), 5);

  assert.equal(state.status, "available");
  assert.equal(state.canIncrement, true);
});

test("minus stops at the minimum quantity unless one item removes the line", () => {
  assert.equal(catalog.productCardState(product(), 1).canDecrement, true);
  assert.equal(catalog.productCardState(product({ min_qty: 5 }), 5).canDecrement, false);
  assert.equal(catalog.productCardState(product({ min_qty: 5 }), 6).canDecrement, true);
});

test("low stock follows the branch minimum from the stock API", () => {
  assert.equal(catalog.productCardState(product({ current_stock: 3, min_stock: 5 }), 0).lowStock, true);
  assert.equal(catalog.productCardState(product({ current_stock: 5, min_stock: 5 }), 0).lowStock, true);
  assert.equal(catalog.productCardState(product({ current_stock: 6, min_stock: 5 }), 0).lowStock, false);
  assert.equal(catalog.productCardState(product({ current_stock: 0, min_stock: 5 }), 0).lowStock, false);
  assert.equal(catalog.productCardState(product({ current_stock: 3 }), 0).lowStock, false);
});

/* -------------------------------------------------------------------------
 * Pesanan yang ditahan
 * -----------------------------------------------------------------------*/

test("a held order can be restored only into an empty cart", () => {
  assert.equal(catalog.canRestoreHeld(0), true);
  assert.equal(catalog.canRestoreHeld(1), false);
});

test("restoring a held order caps quantities to the current stock and notes it", () => {
  const held = [
    { product_id: "a", name: "Kertas HVS A4", quantity: 5 },
    { product_id: "b", name: "Pulpen", quantity: 2 },
    { product_id: "c", name: "Buku Gambar A4", quantity: 1 },
    { product_id: "s", name: "Fotokopi", quantity: 40 },
    { product_id: "gone", name: "Barang lama", quantity: 1 },
  ];
  const products = [
    product({ id: "a", current_stock: 3 }),
    product({ id: "b", current_stock: 10 }),
    product({ id: "c", current_stock: 0 }),
    product({ id: "s", current_stock: 0, is_service: true }),
  ];

  const result = catalog.capHeldItems(held, products);

  assert.deepEqual(
    result.items.map((item) => [item.product_id, item.quantity, item.held_quantity]),
    [
      ["a", 3, 5],
      ["b", 2, undefined],
      ["s", 40, undefined],
      ["gone", 1, undefined],
    ],
  );
  assert.deepEqual(result.removed, ["Buku Gambar A4"]);
});

test("scan adds the product whose SKU matches exactly, or the only result", () => {
  const products = [
    product({ id: "a", sku: "HVS-A4", name: "Kertas HVS A4" }),
    product({ id: "b", sku: "HVS-F4", name: "Kertas HVS F4" }),
    product({ id: "c", sku: "PLP-01", name: "Pulpen" }),
  ];

  assert.equal(catalog.findScanMatch(products, "hvs-f4")?.id, "b");
  assert.equal(catalog.findScanMatch(products, " pulpen ")?.id, "c");
  assert.equal(catalog.findScanMatch(products, "kertas"), null);
  assert.equal(catalog.findScanMatch(products, ""), null);
});

test("scan looks at the barcode first, then the SKU", () => {
  const products = [
    product({ id: "a", sku: "8991111111111", name: "Kertas" }),
    product({ id: "b", sku: "PLP-01", name: "Pulpen", barcode: "8991111111111" }),
    product({ id: "c", sku: "MAP-01", name: "Map", barcode: null }),
  ];

  assert.equal(catalog.findScanMatch(products, " 8991111111111 ")?.id, "b");
  assert.equal(catalog.findScanMatch(products, "map-01")?.id, "c");
  assert.equal(catalog.findScanMatch(products.slice(1), "899111"), null, "a part of a barcode is not a scan");
});

test("the Kasir loads every page of items, not only the first", async () => {
  const { fetchAllPages } = await import("../../src/app/lib/paging.ts");
  const rows = Array.from({ length: 7 }, (_, index) => index);
  const asked = [];
  const page = async (skip, limit) => {
    asked.push(skip);
    return rows.slice(skip, skip + limit);
  };

  assert.deepEqual(await fetchAllPages(page, 3), rows);
  assert.deepEqual(asked, [0, 3, 6]);
  assert.match(read("src/app/services/productService.ts"), /fetchAllPages\(/);
});

/* -------------------------------------------------------------------------
 * Halaman
 * -----------------------------------------------------------------------*/

test("the tab title is Kasir | Ritma", () => {
  // Tested for every page in tests/ui/judul-tab.test.mjs.
  assert.match(read("src/app/lib/tab-title.ts"), /"\/kasir": "kasir\.title"/);
  assert.match(read("src/app/i18n.tsx"), /"kasir\.title": "Kasir"/);
  assert.doesNotMatch(read("app/kasir/page.tsx"), /InsightSphere/);
});

test("the Kasir pays from the order panel with one Bayar button and F2", () => {
  const kasir = read(KASIR_FILES.page);
  const cart = read(KASIR_FILES.cart);

  assert.match(kasir, /e\.key === "F2"/);
  assert.match(kasir, /e\.key === "F1"/);
  assert.equal((cart.match(/t\("kasir\.pay\.button"/g) ?? []).length, 1, "one Bayar button");
  assert.match(cart, /formatRupiah\(/);
});

test("the checkout error is shown once, next to Bayar, not as a toast", () => {
  const checkout = read("src/app/hooks/useCheckout.ts");
  const cart = read(KASIR_FILES.cart);

  assert.doesNotMatch(checkout, /toast\.error\(/);
  assert.doesNotMatch(checkout, /toast\.success\(/);
  assert.match(cart, /role="alert"/);
});

test("the Kasir shows loading, empty, no-result, error, and offline states", () => {
  const kasir = read(KASIR_FILES.page);

  for (const key of [
    "kasir.catalog.empty",
    "kasir.catalog.no_result",
    "kasir.catalog.clear_filter",
    "kasir.catalog.error",
    "kasir.catalog.retry",
    "kasir.offline",
  ]) {
    assert.ok(kasir.includes(`"${key}`), `KasirPage should use ${key}`);
  }
  assert.match(kasir, /useOnlineStatus\(\)/);
  assert.match(kasir, /CatalogSkeleton/);
});

test("the success screen shows the change from the server and a 58 mm receipt preview", () => {
  const success = read(KASIR_FILES.success);

  assert.match(success, /saleHeadline\(/);
  assert.match(success, /receiptHtml\(/);
  assert.match(success, /srcDoc=/);
  // Pratinjau tidak masuk urutan Tab, tapi punya nama untuk pembaca layar.
  assert.match(success, /<iframe[^>]*\btitle=\{t\("kasir\.success\.preview"\)\}/);
  assert.match(success, /<iframe[^>]*\btabIndex=\{-1\}/);
});

test("notices are visible on every page: also in the Kasir, on the sign-in page, and while a page is refused", () => {
  assert.match(read("src/app/hooks/useCheckout.ts"), /toast\.warning\(/);
  assert.match(read("src/app/App.tsx"), /<Toaster \/>/);
});

test("F5 stays the browser reload: no F5 shortcut anywhere in the Kasir", () => {
  for (const file of Object.values(KASIR_FILES)) {
    assert.doesNotMatch(read(file), /F5/, `${file} still mentions F5`);
  }
});

test("F2 with Tunai and no cash moves focus to the cash field and shows the hint", () => {
  const kasir = read(KASIR_FILES.page);
  const cart = read(KASIR_FILES.cart);

  assert.match(kasir, /blocked === "cash_short"/);
  assert.match(kasir, /setFocusCashSignal\(/);
  assert.match(cart, /focusCashSignal/);
  assert.match(cart, /showCashHint/);
  assert.match(cart, /nextCashInput\(/);
});

test("held orders restore only into an empty cart, and capped lines say so", () => {
  const cart = read(KASIR_FILES.cart);
  const hook = read("src/app/hooks/useCart.ts");

  assert.match(cart, /disabled=\{!canRestoreHeld\(summary\.itemCount\)\}/);
  assert.match(cart, /t\("kasir\.order\.capped"/);
  assert.match(cart, /t\("kasir\.order\.restore_removed"/);
  assert.match(hook, /capHeldItems\(/);
});

test("orders and held orders are kept on this device, per user and branch", () => {
  const { cartStorageKey, parseSavedOrders } = orders;
  assert.equal(cartStorageKey(null, 1), null);
  assert.equal(cartStorageKey("ayu", null), null);
  assert.equal(new Set([cartStorageKey("ayu", 1), cartStorageKey("ayu", 2), cartStorageKey("budi", 1)]).size, 3);

  const saved = { items: [{ product_id: "p1" }], held: [{ items: [{ product_id: "p2" }], time: "10.15", itemCount: 1 }] };
  assert.deepEqual(parseSavedOrders(JSON.stringify(saved)), saved);
  for (const broken of [null, "", "{", "[]", "null", '{"items":1}']) {
    assert.deepEqual(parseSavedOrders(broken), { items: [], held: [] }, String(broken));
  }
});

test("cash received never carries over to the next order (SPEC 4.2)", () => {
  const kasir = read(KASIR_FILES.page);
  assert.match(kasir, /if \(hadItems !== hasItems\) \{\s*setHadItems\(hasItems\);\s*if \(!hasItems\) \{\s*setPayment\(EMPTY_PAYMENT\);/);
});

test("the total, the cash field, Pay, and a failed payment stay in view beside a long order", () => {
  const cart = read(KASIR_FILES.cart);
  const foot = cart.slice(cart.indexOf("KASIR.order.footAside"));
  assert.match(foot, /<ErrorNote id=\{errorId\}/);
  assert.match(foot, /onClick=\{onPay\}/);
  assert.match(foot, /KASIR\.order\.totalValue/);
  assert.match(foot, /ref=\{cashInputRef\}/);
  assert.match(read("src/app/lib/kasir-ui.ts"), /bodyAside: "[^"]*min-h-0 flex-1[^"]*overflow-y-auto/);
});

test("held-order buttons are at least 44 px", () => {
  const panel = read("src/app/components/pos/CartPanel.tsx");
  // Every button here is the shared one, 44 px in every size.
  assert.doesNotMatch(panel, /<button\b/);
  assert.match(panel, /<Button[^>]*?onClick=\{\(\) => cart\.restoreCart\(/);
  assert.match(panel, /size="icon"\s+onClick=\{\(\) => cart\.deleteHeldCart\(/);
});

test("every kasir text exists in Indonesian and English", () => {
  const i18n = read("src/app/i18n.tsx");
  const keys = new Set();
  for (const file of Object.values(KASIR_FILES)) {
    for (const match of read(file).matchAll(/\bt\(\s*"(kasir\.[a-z0-9_.]+)"/g)) keys.add(match[1]);
  }
  assert.ok(keys.size > 20, "expected the Kasir to use kasir.* texts");
  for (const key of keys) {
    assert.equal(i18n.split(`"${key}":`).length - 1, 2, `expected ${key} in id and en`);
  }
});

test("rewritten Kasir files use Ritma tokens, not the old palette", () => {
  for (const file of Object.values(KASIR_FILES)) {
    const source = read(file);
    assert.doesNotMatch(
      source,
      /\b(?:bg|text|border|ring|from|to|shadow)-(?:slate|indigo|emerald|rose|amber|gray|zinc)-\d/,
      `${file} uses a raw palette class`,
    );
    assert.doesNotMatch(source, /\b(?:bg|text)-(?:white|black)\b/, `${file} uses raw white or black`);
    assert.doesNotMatch(source, /#[0-9a-fA-F]{3,8}\b/, `${file} uses a raw hex colour`);
  }
});

test("search and category chips keep their height above a long product list", () => {
  const tokens = read("src/app/lib/kasir-ui.ts");
  const search = tokens.match(/const search = \{([\s\S]*?\n)\} as const;/)?.[1] ?? "";
  const row = search.match(/ {2}row:\s*(.*?),\n/)?.[1] ?? "";
  const field = read("src/app/components/pages/KasirPage.tsx").match(/<SearchInput[\s\S]*?className="([^"]*)"/)?.[1] ?? "";
  const chips = search.match(/ {2}chips:\s*(.*?),\n/)?.[1] ?? "";

  // Baris cari (kolom dan tombol kamera) dan chip adalah anak kolom katalog yang menggulir: tanpa shrink-0, daftar barang yang panjang menekannya.
  assert.match(field, /\bh-12\b/);
  assert.match(row, /\bshrink-0\b/);
  assert.match(chips, /\bshrink-0\b/);
});

test("the order sheet on phones and tablets never scrolls sideways", () => {
  const order = read("src/app/lib/kasir-ui.ts").match(/const order = \{([\s\S]*?\n)\} as const;/)?.[1] ?? "";
  const token = (name) => order.match(new RegExp(` {2}${name}:\\s*(.*?),\\n`))?.[1] ?? "";

  // Lembar pesanan menggulir tanpa jarak sisi, jadi margin negatif di dalamnya membuatnya bergeser ke samping.
  assert.match(token("list"), /\bflex-col\b/);
  for (const name of ["panel", "panelSheet", "list"]) assert.doesNotMatch(token(name), /-m[xr]-/, name);
  // Di kolom kanan, daftar yang menggulir sendiri tetap punya ruang untuk garis fokus tombolnya.
  assert.match(token("listAside"), /-mx-1\b.*\boverflow-y-auto\b.*\bpx-1\b/);
});
