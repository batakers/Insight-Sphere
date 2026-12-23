import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import test from "node:test";

const root = fileURLToPath(new URL("../..", import.meta.url));

const read = (path) => readFileSync(join(root, path), "utf8");

test("Phase 2 removes hardcoded aria-label strings from audited app components", () => {
  const auditedFiles = [
    "src/app/components/Header.tsx",
    "src/app/components/Skeletons.tsx",
    "src/app/components/pages/DashboardPage.tsx",
    "src/app/components/pages/LaporanPage.tsx",
    "src/app/components/laporan/DownloadPanel.tsx",
    "src/app/components/laporan/OmzetBarChart.tsx",
    "src/app/components/pages/MlopsPage.tsx",
    "src/app/components/ai/BatchDetail.tsx",
    "src/app/components/pages/PengaturanPage.tsx",
    "src/app/components/pages/TransactionHistoryPage.tsx",
    "src/app/components/pages/PenjelasanAiPage.tsx",
    "src/app/components/ai/ForecastDetail.tsx",
  ];

  const offenders = auditedFiles.flatMap((file) => {
    const matches = read(file).match(/aria-label="[^"]+"/g) ?? [];
    return matches.map((match) => `${file}: ${match}`);
  });

  assert.deepEqual(offenders, []);
});

test("Phase 2 localizes SkipLink text through i18n", () => {
  const skipLink = read("src/app/components/SkipLink.tsx");

  assert.match(skipLink, /useTranslation/);
  assert.match(skipLink, /t\("common\.skip_to_content"\)/);
  assert.doesNotMatch(skipLink, /Lompat ke konten utama/);
});

test("Phase 2 status indicators include a non-color visual cue", () => {
  // Penjelasan AI: an arrow and a sign, not only a colour.
  const forecastRows = read("src/app/components/ai/ForecastRows.tsx");
  // R7: the fake restock table (and its status config) left Laporan. Its
  // status marks are now the deltas: an arrow plus "naik/turun" for screen
  // readers, never color alone.
  const laporanDelta = read("src/app/components/laporan/DeltaChip.tsx");
  // MLOps: the word "Berhasil" or "Gagal", not only a colour.
  const batchRows = read("src/app/components/ai/BatchRows.tsx");

  assert.match(forecastRows, /ArrowUpRight/);
  assert.match(forecastRows, /formatChange/);
  assert.match(laporanDelta, /↘/);
  assert.match(laporanDelta, /sr-only/);
  assert.match(batchRows, /"mlops\.status\.failed"/);
});
