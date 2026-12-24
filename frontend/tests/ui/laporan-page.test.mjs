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
    // Plural keys: t(`lap.header.branches.${pluralForm(count)}`) ...
    "lap.header.branches.*": ["one", "other"],
    "lap.branch.transactions_count.*": ["one", "other"],
    "lap.dl.history_rows.*": ["one", "other"],
    "lap.dl.done.*": ["one", "other"],
    "lap.error.*": ["offline", "server", "timeout"],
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
  const hookSource = sources["src/app/hooks/useLaporanData.ts"];
  const shown = Object.entries(sources)
    .filter(([file]) => file !== "src/app/hooks/useLaporanData.ts")
    .map(([, source]) => source)
    .join("\n");
  assert.doesNotMatch(shown, /setTimeout/, "success must wait for the server");
  // The hook's only timer is the request timeout, and it aborts the request.
  assert.equal(hookSource.match(/setTimeout/g)?.length, 1);
  assert.match(hookSource, /setTimeout\(\(\) => \{\s*timedOut = true;\s*controller\.abort\(\);/);
  assert.doesNotMatch(all, /Math\.random/);
  // Laba kotor: the sale does not record item cost, so no margin from today's cost.
  assert.doesNotMatch(all, /gross_margin|fetchReportingDashboardStats|cost_price/);
  // Old fixed blocks: monthly chart, category donut, restock table, "kirim otomatis".
  assert.doesNotMatch(all, /monthlySales|categoryContribution|restockHistory|autoReports|rep\.auto\./);
  // Only exports whose file comes from real data on this page.
  assert.match(page, /const EXPORT_TYPES: ExportType\[\] = \["SALES", "PROFIT_LOSS", "WASTAGE"\];/);
  // Data comes from the real endpoints, as one snapshot: every number on the page is from
  // /reporting/sales-overview at the server's own "now"; the page sends no as_of.
  const hook = sources["src/app/hooks/useLaporanData.ts"];
  assert.match(hook, /fetchSalesOverview\(/);
  assert.doesNotMatch(Object.values(sources).join("\n"), /fetchTransactionSummary|transactionService|as_of:/);
  assert.match(hook, /AbortController/);
  assert.match(page, /exportReport\(/);
  assert.match(page, /fetchExportHistory\(/);
});

test("touch targets are 44 px and hover stays a Tailwind hover: variant", () => {
  // Buttons, segmented controls, and the branch filter are the shared ones, all 44 px (komponen-dasar.test.mjs).
  const panel = sources[`${componentDir}/DownloadPanel.tsx`];
  for (const source of [panel, page]) {
    assert.match(source, /<Button\b/);
    assert.match(source, /<ToggleGroup\b/);
    assert.doesNotMatch(source, /<button\b|<select\b|<input\b/);
  }
  assert.match(page, /<NativeSelect\b/);
  // Hover only through `hover:` (Tailwind v4 emits it inside @media (hover: hover)).
  for (const [file, source] of Object.entries(sources)) {
    assert.doesNotMatch(source, /onMouseEnter|onMouseOver|:hover\s*\{/, `${file} wires hover by hand`);
  }
});

test("money in KPI cards uses the Beranda KPI formatter and is never cut off", () => {
  const cards = sources[`${componentDir}/LaporanKpiCards.tsx`];
  assert.doesNotMatch(cards, /truncate|text-ellipsis|line-clamp/);
  assert.match(page, /formatRupiahKpi/);
  assert.doesNotMatch(page, /compact: true/);
});

test("payment segments use charcoal and greys with at least 3:1 against the card in both modes", async () => {
  const { COLOR_TOKENS } = await import("../../src/app/lib/colors.ts");
  const card = sources[`${componentDir}/MixCard.tsx`];
  assert.doesNotMatch(card, /bg-brand-lime/, "lime is only a fill behind dark text (SPEC 4.11)");

  const luminance = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a, b) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  const segments = { "bg-action-ink": "action.ink", "bg-text-secondary": "text.secondary", "bg-chart-compare": "chart.compare" };
  for (const [className, token] of Object.entries(segments)) {
    assert.match(card, new RegExp(className), `${className} missing`);
    for (const mode of ["light", "dark"]) {
      const ratio = contrast(COLOR_TOKENS[token][mode], COLOR_TOKENS["bg.panel"][mode]);
      assert.ok(ratio >= 3, `${token} on bg.panel (${mode}) is ${ratio.toFixed(2)}:1`);
    }
  }
});

test("the chart exposes exact values by tap and keyboard, not only a title tooltip", () => {
  const chart = sources[`${componentDir}/OmzetBarChart.tsx`];
  assert.match(chart, /role="slider"/);
  assert.match(chart, /aria-valuetext=/);
  assert.match(chart, /onKeyDown=/);
  assert.match(sources[`${componentDir}/OmzetBars.tsx`], /onPointerDown=\{\(\) => onChoose\(index\)\}/);
  assert.match(chart, /aria-live="polite"/);
});
