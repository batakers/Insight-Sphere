import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

// Kartu baku (DESIGN 8): judul, jarak, dan arti kartu lime sama di semua halaman.
const root = fileURLToPath(new URL("../../src/app", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");
const components = readdirSync(join(root, "components"), { recursive: true })
  .map((path) => path.replaceAll("\\", "/"))
  .filter((path) => path.endsWith(".tsx"));
/** The cards of the two pages that are done; the others follow. */
const pages = components.filter((path) => /^(?:beranda|laporan)\//.test(path) || path === "KpiCard.tsx");
const card = read("components/ui/card.tsx");

test("judul kartu 18 px, dan tidak ada halaman yang menimpa ukurannya", () => {
  assert.match(card, /data-slot="card-title"\s*className=\{cn\("[^"]*\btext-title font-medium\b/);
  for (const path of components) {
    for (const [tag] of read(`components/${path}`).matchAll(/<CardTitle\b[^>]*>/g)) {
      assert.doesNotMatch(tag, /className/, path);
    }
  }
  assert.match(read("lib/profil-ui.ts"), /cardTitle: "m-0 text-title font-medium"/);
});

test("jarak di sisi dan atas kartu 16 px di HP dan 20 px mulai 640 px", () => {
  assert.match(card, /\bp-4 text-text-primary sm:p-5\b/);
  for (const path of pages) {
    for (const [tag] of read(`components/${path}`).matchAll(/<Card\b[^>]*>/g)) {
      assert.doesNotMatch(tag, /[" :]p[xytlr]?-\d/, `${path}: ${tag}`);
    }
  }
});

test("Beranda dan Laporan memakai satu kartu angka", () => {
  for (const path of ["components/beranda/BerandaKpiCards.tsx", "components/laporan/LaporanKpiCards.tsx"]) {
    const source = read(path);
    assert.match(source, /<KpiCard\b/, path);
    assert.doesNotMatch(source, /<Card\b|numberKpi|text-number-kpi/, path);
  }
  assert.match(read("components/KpiCard.tsx"), /T\.numberKpi/);
  assert.match(read("lib/typography.ts"), /numberKpi: "text-display-md md:text-number-kpi font-medium tabular-nums"/);
});

test("kartu lime adalah angka utama: Omzet di Beranda dan Laporan, bukan Saran restok", () => {
  const lime = components.filter((path) => /tone=(?:"lime"|\{[^}]*"lime")/.test(read(`components/${path}`)));
  assert.deepEqual(lime, ["KpiCard.tsx"]);

  const beranda = read("components/beranda/BerandaKpiCards.tsx");
  assert.equal((beranda.match(/^\s*main$/gm) ?? []).length, 1, "satu kartu lime per halaman");
  assert.match(beranda, /<KpiCard\s+main\s+title=\{t\("beranda\.kpi\.revenue"\)\}/);
  assert.match(read("components/laporan/LaporanKpiCards.tsx"), /main=\{main\}/);
});

test("di kartu lime, naik dan turun tetap terbaca", () => {
  const beranda = read("components/beranda/BerandaKpiCards.tsx");
  assert.match(beranda, /"onLime"/);
  assert.match(beranda, /"onLimeQuiet"/);
});
