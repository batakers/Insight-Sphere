import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

// R6 (SPEC 7, Tahap 1R): Beranda shows real data only (4.10), on Ritma tokens
// and i18n (4.11). The numbers themselves are checked in beranda-view.test.mjs.

const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");

const page = read("src/app/components/pages/DashboardPage.tsx");
const componentDir = "src/app/components/beranda";
const components = readdirSync(join(root, componentDir))
  .filter((name) => name.endsWith(".tsx"))
  .map((name) => ({ name, source: read(`${componentDir}/${name}`) }));
const berandaFiles = [
  { name: "DashboardPage.tsx", source: page },
  ...components,
  { name: "beranda-ui.ts", source: read("src/app/lib/beranda-ui.ts") },
  { name: "useBerandaSources.ts", source: read("src/app/hooks/useBerandaSources.ts") },
];

test("R6 Beranda drops the old fixed dashboard content", () => {
  for (const legacy of ["KPICards", "PredictionTable", "ForecastChart", "TopProductsChart", "LowStockAlert", "fetchModelMetrics"]) {
    assert.doesNotMatch(page, new RegExp(`\\b${legacy}\\b`), `DashboardPage still uses ${legacy}`);
  }
  // No period switch: the API only serves today.
  assert.doesNotMatch(page, /dash\.period|kpiPeriod/);
  assert.doesNotMatch(page, /toast\./);
});

test("R6 Beranda fetches through the clients and shows sample data only in demo mode", () => {
  const hook = read("src/app/hooks/useBerandaSources.ts");
  assert.match(hook, /fetchDashboardBeranda\(/);
  assert.match(hook, /fetchCashSessionsSince\(/);
  assert.match(hook, /fetchBranches\(/);
  // Same query as the sidebar badge, so the low-stock number is one number.
  assert.match(hook, /queryKey: \["inventory", "stock-summary", storeNbr \?\? "all"\]/);
  assert.match(read("src/app/hooks/useStockAlertCount.ts"), /queryKey: \["inventory", "stock-summary", storeNbr \?\? "all"\]/);

  for (const { name, source } of berandaFiles) {
    assert.doesNotMatch(source, /\/api\/backend|https?:\/\//, `${name} must call the backend through api()`);
  }
  assert.match(page, /isDemoDataEnabled\(\)/);
  const guard = page.indexOf("if (!isDemoDataEnabled()) return;");
  const demoImport = page.indexOf('import("@/app/demo/dashboard")');
  assert.ok(guard >= 0 && demoImport > guard, "demo fixture is loaded only behind the demo guard");
  assert.match(read("src/app/components/beranda/BerandaHeader.tsx"), /showDemoChip \?/);
});

test("R6 Beranda uses Ritma tokens, not raw palette classes or hardcoded labels", () => {
  const rawPalette = /\b(?:bg|text|border|ring|outline|from|to|fill|stroke)-(?:slate|gray|zinc|neutral|stone|indigo|emerald|rose|amber|red|green|blue|violet|teal|sky|lime|yellow|orange)-\d{2,3}\b/;
  for (const { name, source } of berandaFiles) {
    assert.doesNotMatch(source, rawPalette, `${name} uses a raw palette class`);
    assert.doesNotMatch(source, /#[0-9a-fA-F]{6}\b/, `${name} hardcodes a hex color`);
    assert.doesNotMatch(source, /aria-label="[^"]+"/, `${name} hardcodes an aria-label`);
    assert.doesNotMatch(source, /text-\[\d+px\]/, `${name} uses an arbitrary font size`);
  }
});

test("R6 every Beranda string exists in Indonesian and English", () => {
  const i18n = read("src/app/i18n.tsx");
  const enStart = i18n.indexOf("\n  EN: {");
  assert.ok(enStart > 0, "EN block not found");
  const keysIn = (block) => new Set([...block.matchAll(/"(beranda\.[^"]+)":/g)].map((match) => match[1]));
  const idKeys = keysIn(i18n.slice(0, enStart));
  const enKeys = keysIn(i18n.slice(enStart));

  const used = new Set();
  for (const { source } of berandaFiles) {
    for (const match of source.matchAll(/["`](beranda\.[a-z_.]+)["`]/g)) used.add(match[1]);
  }
  for (const period of ["pagi", "siang", "sore", "malam"]) used.add(`beranda.greeting.${period}`);

  assert.ok(used.size > 40, "expected the Beranda components to use beranda.* keys");
  for (const key of used) {
    assert.ok(idKeys.has(key), `missing ID key ${key}`);
    assert.ok(enKeys.has(key), `missing EN key ${key}`);
  }
  assert.deepEqual([...idKeys].sort(), [...enKeys].sort());
});

test("R6 touch targets: every action on Beranda is at least 44 px", () => {
  // `Button` is the shared one, 44 px in every size (komponen-dasar.test.mjs).
  for (const { name, source } of components) {
    assert.doesNotMatch(source, /<button\b/, `${name}: use the shared Button`);
    const links = source.match(/<(?:Link|a)\b/g)?.length ?? 0;
    const inButton = source.match(/<Button asChild[^>]*>\s*(?:<Link|\{action\.kind === "tel" \? \(\s*<a)\b/g)?.length ?? 0;
    // The attention action is one button around either a phone link or a page link.
    const either = source.includes('action.kind === "tel" ? (') ? 1 : 0;
    assert.equal(inButton + either, links, `${name}: action without a 44 px button`);
  }
});

test("R6 review: English counts use the singular form for 1", () => {
  const i18n = read("src/app/i18n.tsx");
  const en = i18n.slice(i18n.indexOf("\n  EN: {"));
  const value = (key) => en.match(new RegExp(`"${key.replaceAll(".", "\\.")}": "([^"]+)"`))?.[1];
  assert.equal(value("beranda.kpi.cash_clean_one_shift"), "{shifts} shift closed");
  assert.equal(value("beranda.kpi.cash_flagged_one_shift"), "{flagged} of {shifts} shift · {branch}");
  assert.equal(value("beranda.kpi.stock_unit_one"), "item");
  assert.equal(value("beranda.setup.products_detail_one"), "{count} item");
  assert.equal(value("beranda.facts.open_one"), "{open} of {total} branch open");

  const kpi = read("src/app/components/beranda/BerandaKpiCards.tsx");
  assert.match(kpi, /"beranda\.kpi\.cash_clean_one_shift"/);
  assert.match(kpi, /"beranda\.kpi\.cash_flagged_one_shift"/);
  assert.match(kpi, /"beranda\.kpi\.stock_unit_one"/);
  assert.match(read("src/app/components/beranda/AttentionCard.tsx"), /"beranda\.setup\.products_detail_one"/);
  assert.match(read("src/app/components/beranda/BerandaHeader.tsx"), /"beranda\.facts\.open_one"/);
});

test("R6 review: cash card is red whenever a shift has a difference, with the signed split in a tooltip", () => {
  const kpi = read("src/app/components/beranda/BerandaKpiCards.tsx");
  assert.match(kpi, /cash\.kind === "closed" && cash\.flagged > 0/);
  assert.doesNotMatch(kpi, /cash\.total !== 0/);
  assert.match(kpi, /"beranda\.kpi\.cash_short"/);
  assert.match(kpi, /"beranda\.kpi\.cash_over"/);
  assert.match(kpi, /"beranda\.kpi\.cash_partial"/);
});

test("R6 review: a failed source shows a readable note, never an endless skeleton", () => {
  const attention = read("src/app/components/beranda/AttentionCard.tsx");
  const unknownBlock = attention.slice(attention.indexOf('attention.kind === "unknown"'));
  assert.doesNotMatch(unknownBlock.slice(0, 600), /skeletonBlock/);
  for (const key of ["missing_cash", "missing_cash_partial", "missing_branches", "no_recent"]) {
    assert.match(attention, new RegExp(`"beranda\\.attention\\.${key}"`));
  }
  const kpi = read("src/app/components/beranda/BerandaKpiCards.tsx");
  assert.match(kpi, /"beranda\.kpi\.cash_unavailable"/);
  assert.match(kpi, /"beranda\.kpi\.stock_unavailable"/);
});

test("R6 review: only panels fed by a failed source are marked stale", () => {
  assert.doesNotMatch(page, /staleAt=\{isError/);
  assert.match(page, /buildStaleMarks\(/);
  const kpi = read("src/app/components/beranda/BerandaKpiCards.tsx");
  assert.match(kpi, /stale\.sales/);
  assert.match(kpi, /stale\.cash/);
  assert.match(kpi, /stale\.stock/);
});

test("R6 review: muted heatmap cells carry a screen-reader label for their reason", () => {
  const heat = read("src/app/components/beranda/BranchHeatmapCard.tsx");
  for (const key of ["sr_new", "sr_no_usual", "sr_small_base", "sr_bad"]) {
    assert.match(heat, new RegExp(`"beranda\\.heat\\.${key}"`));
  }
  assert.doesNotMatch(read("src/app/lib/beranda-ui.ts"), /\bnew:/);
});

test("a cashier with an uncounted drawer reads why the numbers are missing", () => {
  const hidden = page.slice(page.indexOf("view.revenueHidden ?"), page.indexOf("<BerandaKpiCards"));
  assert.match(hidden, /"beranda\.revenue_hidden"/);
  assert.match(hidden, /<AttentionCard/);
});
