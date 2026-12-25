import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");

test("Phase 3 localizes audited Dashboard copy", () => {
  // R6 (Ritma Beranda) replaced the old dashboard: the fake "Live AI Engine"
  // badge and the branch filter toast are gone, and the new copy goes
  // through i18n (SPEC 4.10, 4.11).
  const dashboard = read("src/app/components/pages/DashboardPage.tsx");
  const header = read("src/app/components/beranda/BerandaHeader.tsx");

  const hardcodedCopy = [
    "Ringkasan Penjualan",
    "Filter Cabang:",
    "Laporan Konsolidasi Multi-Cabang",
    "Live AI Engine",
    "Menampilkan:",
    "Selamat siang",
    "Unduh laporan",
  ];

  for (const copy of hardcodedCopy) {
    assert.doesNotMatch(dashboard, new RegExp(copy));
    assert.doesNotMatch(header, new RegExp(copy));
  }

  assert.doesNotMatch(dashboard, /dash\.ai_engine_live|dash\.toast\.showing_branch/);
  assert.match(header, /t\(`beranda\.greeting\.\$\{period\}`\)/);
  assert.match(header, /t\("beranda\.download"\)/);
});

test("Phase 3 keeps multi-branch Dashboard table headers translated", () => {
  // R6: the multi-branch table is the "Cabang × 7 hari" heatmap.
  const heatmap = read("src/app/components/beranda/BranchHeatmapCard.tsx");

  const expectedKeys = [
    "beranda.heat.col_branch",
    "beranda.heat.col_today",
    "beranda.heat.col_revenue",
    "beranda.heat.total",
  ];

  for (const key of expectedKeys) {
    assert.match(heatmap, new RegExp(`t\\("${key.replaceAll(".", "\\.")}"\\)`));
  }
});

test("Phase 3 makes the Header language toggle available on mobile", () => {
  // R2 (Ritma): the language toggle moved from the top bar into the account
  // menu ("..."), which sits in the desktop sidebar and in "Lainnya" of the group bar.
  const header = read("src/app/components/Header.tsx");
  const account = read("src/app/components/AccountMenu.tsx");
  const mobile = read("src/app/components/GroupBar.tsx");
  const sidebar = read("src/app/components/Sidebar.tsx");

  assert.doesNotMatch(header, /hidden sm:flex items-center gap-2 h-10 px-3/);
  assert.match(account, /t\("common\.language"\)/);
  assert.match(account, /setLang\(/);
  assert.match(mobile, /<AccountMenu\b/);
  assert.match(sidebar, /<AccountMenu\b/);
});
