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
    "ExcelImportModal", // Impor Excel: Tahap 3
    "StockOpnameModal", // Opname: Tahap 3
    "StockTransferModal", // Transfer: Tahap 3
    "ExportShareModal", // ekspor / bagikan
    "ProductForm", // Barang baru and Ubah barang: Tahap 2 (initial stock is not saved, cost becomes 80 % of price)
    "StockUpdateModal", // Catat pergerakan: Tahap 2
    "StockHistoryTable", // no list API yet
  ]) {
    assert.doesNotMatch(allSources, new RegExp(`\\b${legacy}\\b`), `Inventaris still uses ${legacy}`);
  }
  assert.doesNotMatch(allSources, /toast\./, "success messages only after the server confirms (none on this page)");
  assert.doesNotMatch(allSources, /inventaris\.(?:tab\.services|btn\.|restock_card|movement)/);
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
