import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

// R8 (SPEC 7, Tahap 1R): Inventaris shows real data only and hides the buttons
// of work that is not built yet (4.10), on Ritma tokens and i18n (4.11). The
// numbers themselves are checked in inventaris-view.test.mjs.

const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");

const page = read("src/app/components/pages/InventarisPage.tsx");
const componentDir = "src/app/components/inventaris";
const components = readdirSync(join(root, componentDir))
  .filter((name) => name.endsWith(".tsx"))
  .map((name) => ({ name, source: read(`${componentDir}/${name}`) }));
const inventarisFiles = [
  { name: "InventarisPage.tsx", source: page },
  ...components,
  { name: "inventaris-ui.ts", source: read("src/app/lib/inventaris-ui.ts") },
  { name: "inventaris-view.ts", source: read("src/app/lib/inventaris-view.ts") },
  { name: "useInventarisMatrix.ts", source: read("src/app/hooks/useInventarisMatrix.ts") },
];
const allSources = inventarisFiles.map((file) => file.source).join("\n");

test("R8 hides the buttons of work that is not built yet", () => {
  for (const legacy of [
    "ExcelImportModal", // the old mockup: the import has its own page now (T3-05)
    "StockOpnameModal", // the old mockup: opname has its own page now (T3-03)
    "StockTransferModal", // Transfer: Tahap 3
    "ExportShareModal", // ekspor / bagikan
    "ProductForm", // the old form: Barang baru and Ubah barang are `BarangForm` now (T2-08)
    "StockUpdateModal", // Catat pergerakan: Tahap 2
    "StockHistoryTable", // no list API yet
  ]) {
    assert.doesNotMatch(allSources, new RegExp(`\\b${legacy}\\b`), `Inventaris still uses ${legacy}`);
  }
  assert.doesNotMatch(allSources, /toast\./, "success messages only after the server confirms (none on this page)");
  assert.doesNotMatch(allSources, /inventaris\.(?:tab\.services|btn\.|restock_card|movement)/);
  // Saving a product goes through `useBarangSave` (T2-08); recording stock stays on Pergerakan stok.
  assert.doesNotMatch(allSources, /createProduct|updateProduct|recordStockMovement|createInventoryStock/);
});

test("R8 fetches through the inventory client and shows sample data only in demo mode", () => {
  const hook = read("src/app/hooks/useInventarisMatrix.ts");
  assert.match(hook, /fetchStockMatrix\(storeNbr\)/);
  assert.match(read("src/app/lib/inventory-client.ts"), /api<StockMatrixResponse>\("\/inventory\/stock\/matrix"/);

  for (const { name, source } of inventarisFiles) {
    assert.doesNotMatch(source, /\/api\/backend|https?:\/\//, `${name} must call the backend through api()`);
  }
  const guard = page.indexOf("if (!isDemoDataEnabled()) return;");
  const demoImport = page.indexOf('import("@/app/demo/inventaris")');
  assert.ok(guard >= 0 && demoImport > guard, "demo fixture is loaded only behind the demo guard");
  assert.match(read("src/app/components/inventaris/InventarisHeader.tsx"), /showDemoChip \?/);
});

test("T3-06 Ekspor downloads the server's file for the branch in the sidebar", () => {
  assert.match(page, /downloadProductList\(picked \?\? undefined\)/);
  assert.match(read("src/app/lib/inventory-client.ts"), /"\/inventory\/products\/export"/);
  assert.match(read("src/app/components/inventaris/InventarisHeader.tsx"), /onClick=\{onExport\}/);
});

test("R8 uses Ritma tokens, not raw palette classes or hardcoded labels", () => {
  const rawPalette =
    /\b(?:bg|text|border|ring|outline|from|to|fill|stroke)-(?:slate|gray|zinc|neutral|stone|indigo|emerald|rose|amber|red|green|blue|violet|teal|sky|lime|yellow|orange)-\d{2,3}\b/;
  for (const { name, source } of inventarisFiles) {
    assert.doesNotMatch(source, rawPalette, `${name} uses a raw palette class`);
    assert.doesNotMatch(source, /#[0-9a-fA-F]{6}\b/, `${name} hardcodes a hex color`);
    assert.doesNotMatch(source, /aria-label="[^"]+"/, `${name} hardcodes an aria-label`);
    assert.doesNotMatch(source, /text-\[\d+px\]/, `${name} uses an arbitrary font size`);
  }
});

test("R8 every Inventaris string exists in Indonesian and English", () => {
  const i18n = read("src/app/i18n.tsx");
  const enStart = i18n.indexOf("\n  EN: {");
  assert.ok(enStart > 0, "EN block not found");
  const keysIn = (block) => new Set([...block.matchAll(/"(inventaris\.[^"]+)":/g)].map((match) => match[1]));
  const idKeys = keysIn(i18n.slice(0, enStart));
  const enKeys = keysIn(i18n.slice(enStart));

  const used = new Set();
  for (const { source } of inventarisFiles) {
    for (const match of source.matchAll(/["`](inventaris\.[a-z_.]+)["`]/g)) used.add(match[1]);
  }
  for (const state of ["habis", "kritis", "pesan_ulang", "aman", "none"]) used.add(`inventaris.state.${state}`);
  for (const state of ["habis", "kritis", "pesan_ulang"]) {
    used.add(`inventaris.legend.${state}`);
    used.add(`inventaris.legend.tip.${state}`);
  }

  assert.ok(used.size > 50, "expected the Inventaris components to use inventaris.* keys");
  for (const key of used) {
    assert.ok(idKeys.has(key), `missing ID key ${key}`);
    assert.ok(enKeys.has(key), `missing EN key ${key}`);
  }
  assert.deepEqual([...idKeys].sort(), [...enKeys].sort());
});

test("R8 phone and tablet: 44 px targets, list below 768 px, sideways scroll inside the card only", () => {
  const ui = read("src/app/lib/inventaris-ui.ts");
  for (const token of ["outlineButton", "tab", "rowButton", "close", "search", "selectPill"]) {
    const block = ui.match(new RegExp(`\\n  ${token}:\\s*\\n?\\s*([^,]+),`))?.[1] ?? "";
    assert.match(block, /(?:min-h-11|h-11|size-11)/, `${token} must be at least 44 px`);
  }
  assert.match(ui, /listItem:\s*\n?\s*"pressable flex min-h-14/);
  assert.match(ui, /scroller: "relative overflow-x-auto/);
  assert.match(ui, /sticky: "sticky left-0/);
  assert.match(ui, /overscroll-contain/);
  assert.match(ui, /pb-\[env\(safe-area-inset-bottom,0px\)\]/);
  assert.match(page, /<div className="hidden md:block">\s*<StockMatrixTable/);
  assert.match(page, /<div className="md:hidden">\s*<StockProductList/);
  assert.match(page, /useBreakpoint\("xl"\)/);
  // Hover only through Tailwind's hover: (applies only where the device can hover).
  assert.doesNotMatch(allSources, /onMouseEnter|onMouseOver|:hover/);
});

// ---------------------------------------------------------------------------
// R8 review fixes
// ---------------------------------------------------------------------------

test("R8 review: a branch-less stock manager is never fetched for and never sees an endless skeleton", () => {
  const hook = read("src/app/hooks/useInventarisMatrix.ts");
  assert.match(hook, /shouldFetchMatrix\(access\)/);
  assert.match(hook, /errorStatus/);
  assert.match(page, /inventarisScreen\(/);
  assert.match(page, /screen === "no_branches"/);
  // Facts skeleton only while the first answer is still coming.
  const header = read("src/app/components/inventaris/InventarisHeader.tsx");
  assert.match(header, /factsPending \?/);
  assert.match(page, /factsPending=\{screen === "loading"\}/);
});

test("R8 review: the matrix refreshes on focus and every 5 minutes, not every minute", () => {
  const hook = read("src/app/hooks/useInventarisMatrix.ts");
  assert.match(hook, /REFRESH_MS = 5 \* 60_000/);
  assert.match(hook, /refetchOnWindowFocus: true/);
});

test("R8 review: habis and kritis cells and the legend share a mark that is not colour", () => {
  const table = read("src/app/components/inventaris/StockMatrixTable.tsx");
  const toolbar = read("src/app/components/inventaris/InventarisToolbar.tsx");
  const ui = read("src/app/lib/inventaris-ui.ts");
  assert.match(table, /cellMark\(state\)/);
  assert.match(toolbar, /cellMark\(state\)/);
  assert.match(ui, /habis: "[^"]*ring-1 ring-inset ring-danger-text/);
  assert.match(toolbar, /CELL_PILL\[state\]/, "legend swatches use the cell pill styles");
});

test("R8 review: search is deferred and sorting uses one collator", () => {
  assert.match(page, /useDeferredValue\(filter\.query\)/);
  const viewSource = read("src/app/lib/inventaris-view.ts");
  assert.match(viewSource, /new Intl\.Collator\("id", \{ sensitivity: "base" \}\)/);
  assert.doesNotMatch(viewSource, /localeCompare/);
});

test("R8 review: tabs support arrow keys with a roving tabindex", () => {
  const toolbar = read("src/app/components/inventaris/InventarisToolbar.tsx");
  assert.match(toolbar, /tabIndex=\{selected \? 0 : -1\}/);
  assert.match(toolbar, /onKeyDown=/);
  assert.match(toolbar, /tabKeyTarget\(/);
});

test("R8 review: small copy and dead-code fixes", () => {
  const i18n = read("src/app/i18n.tsx");
  assert.doesNotMatch(i18n, /"inventaris\.panel\.label"/);
  assert.doesNotMatch(i18n, /"inventaris\.list\.more"/);
  assert.match(i18n, /"inventaris\.panel\.total_single": "Total, 1 branch"/);
  assert.match(i18n, /"inventaris\.legend\.tip\.habis": "Stok 0 atau kurang"/);
  assert.match(i18n, /"inventaris\.legend\.tip\.habis": "Stock 0 or below"/);
  assert.doesNotMatch(read("src/app/components/inventaris/StockProductList.tsx"), /limit=/);
  assert.match(read("src/app/components/inventaris/ProductDetail.tsx"), /"inventaris\.panel\.total_single"/);
  // The partial-value note opens on tap or keyboard too, not only on hover.
  assert.match(read("src/app/components/inventaris/InventarisHeader.tsx"), /aria-expanded=\{showTip\}/);
});

test("R8 review: filter pills never push the page wider than a 375 px phone", () => {
  const ui = read("src/app/lib/inventaris-ui.ts");
  const pill = ui.match(/selectPill:\s*\n?\s*((?:"[^"]*"\s*\+?\s*)+),/)?.[1] ?? "";
  assert.match(pill, /min-w-0/);
  assert.match(pill, /max-w-full/);
  assert.doesNotMatch(pill, /shrink-0/);
  assert.match(pill, /flex-\[1_1_/, "Kategori and Urut share a row on phones when they fit");
  assert.match(ui, /select:\s*\n?\s*"[^"]*truncate/);
});
