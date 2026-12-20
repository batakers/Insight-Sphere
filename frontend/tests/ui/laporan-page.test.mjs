import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

// R7 (SPEC 7, Tahap 1R): rules the Laporan page keeps in its source.

const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");

const componentDir = "src/app/components/laporan";
const files = [
  "src/app/components/pages/LaporanPage.tsx",
  "src/app/hooks/useLaporanData.ts",
  "src/app/lib/laporan-view.ts",
  ...readdirSync(join(root, componentDir)).map((name) => `${componentDir}/${name}`),
];
const sources = Object.fromEntries(files.map((file) => [file, read(file)]));
const page = sources["src/app/components/pages/LaporanPage.tsx"];

function localeBlock(i18n, lang) {
  const start = i18n.indexOf(`  ${lang}: {`);
  assert.ok(start >= 0, `locale ${lang} not found`);
  const next = lang === "ID" ? i18n.indexOf("  EN: {", start) : i18n.indexOf("\n};", start);
  return i18n.slice(start, next);
}

test("every lap.* key the page uses exists in Indonesian and English", () => {
  const i18n = read("src/app/i18n.tsx");
  const id = localeBlock(i18n, "ID");
  const en = localeBlock(i18n, "EN");
  const used = new Set();
  for (const source of Object.values(sources)) {
    for (const [, key] of source.matchAll(/t\(\s*"(lap\.[^"]+)"/g)) used.add(key);
    // Keys built from a list: t(`lap.preset.${item}`), t(`lap.dl.type.${type}`) ...
    for (const [, prefix] of source.matchAll(/t\(`(lap\.[a-z_.]+)\.\$\{/g)) used.add(`${prefix}.*`);
  }
  const expand = {
    "lap.preset.*": ["week", "month", "quarter", "year"],
    "lap.dl.range.*": ["week", "month", "quarter", "year"],
    "lap.dl.type.*": ["SALES", "PROFIT_LOSS", "WASTAGE", "PREDICTION"],
    "lap.dl.type_desc.*": ["SALES", "PROFIT_LOSS", "WASTAGE"],
  };
  const keys = [...used].flatMap((key) =>
    key.endsWith(".*") ? expand[key].map((suffix) => `${key.slice(0, -1)}${suffix}`) : [key],
  );
  assert.ok(keys.length > 60, `only ${keys.length} keys found`);
  for (const key of keys) {
    assert.match(id, new RegExp(`"${key.replaceAll(".", "\\.")}":`), `missing ID ${key}`);
    assert.match(en, new RegExp(`"${key.replaceAll(".", "\\.")}":`), `missing EN ${key}`);
  }
});

test("rewritten Laporan files use Ritma tokens, not raw palette classes", () => {
  for (const [file, source] of Object.entries(sources)) {
    assert.doesNotMatch(
      source,
      /\b(?:bg|text|border|ring|from|to|via|fill|stroke)-(?:slate|gray|zinc|indigo|emerald|rose|amber|blue|violet|teal|red|green)-\d/,
      `${file} uses a raw palette class`,
    );
    assert.doesNotMatch(source, /#[0-9A-Fa-f]{6}\b/, `${file} hardcodes a hex color`);
  }
});

test("no fixed data, no fake save, and hidden features stay hidden", () => {
  const all = Object.values(sources).join("\n");
  assert.doesNotMatch(all, /setTimeout/, "success must wait for the server");
  assert.doesNotMatch(all, /Math\.random/);
  // Laba kotor: the sale does not record item cost, so no margin from today's cost.
  assert.doesNotMatch(all, /gross_margin|fetchReportingDashboardStats|cost_price/);
  // Old fixed blocks: monthly chart, category donut, restock table, "kirim otomatis".
  assert.doesNotMatch(all, /monthlySales|categoryContribution|restockHistory|autoReports|rep\.auto\./);
  // Only exports whose file comes from real data on this page.
  assert.match(page, /const EXPORT_TYPES: ExportType\[\] = \["SALES", "PROFIT_LOSS", "WASTAGE"\];/);
  // Data comes from the real endpoints.
  const hook = sources["src/app/hooks/useLaporanData.ts"];
  assert.match(hook, /fetchSalesOverview\(/);
  assert.match(hook, /fetchTransactionSummary\(/);
  assert.match(page, /exportReport\(/);
  assert.match(page, /fetchExportHistory\(/);
});

test("touch targets are 44 px and hover stays a Tailwind hover: variant", () => {
  const panel = sources[`${componentDir}/DownloadPanel.tsx`];
  assert.match(panel, /size-11/); // close button
  assert.match(panel, /min-h-11/); // segmented buttons
  assert.match(page, /min-h-11/); // period presets and branch filter
  // Hover only through `hover:` (Tailwind v4 emits it inside @media (hover: hover)).
  for (const [file, source] of Object.entries(sources)) {
    assert.doesNotMatch(source, /onMouseEnter|onMouseOver|:hover\s*\{/, `${file} wires hover by hand`);
  }
});
