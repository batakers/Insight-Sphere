import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (path) => readFileSync(join(root, path), "utf8");
const view = await import("../../src/app/lib/mlops-view.ts");

const run = (started_at, over = {}) => ({
  id: started_at, started_at, finished_at: started_at, trigger: "schedule", error: null, log_url: null,
  model_version: "favorita-2026-04-18", replayed_day: "2016-12-21", forecasts: 396, branches: 3, ...over,
});

test("MLOps: tab Berhasil dan Gagal", () => {
  const runs = [run("2026-12-23T20:05:00Z"), run("2026-12-22T20:05:00Z", { error: "ValueError: rusak" })];
  assert.deepEqual(view.runCounts(runs), { all: 2, ok: 1, failed: 1 });
  assert.equal(view.filterRuns(runs, "failed").length, 1);
  assert.equal(view.filterRuns(runs, "all").length, 2);
});

test("MLOps: jam batch ditulis dalam WIB", () => {
  // 20.05 UTC = 03.05 WIB hari berikutnya.
  assert.deepEqual(view.runMoment("2026-12-23T20:05:00Z", "ID"), { day: "Kam, 24 Des", time: "03.05" });
  assert.deepEqual(view.runMoment("2026-12-23T20:05:00Z", "EN"), { day: "Thu 24 Dec", time: "03:05" });
  assert.equal(view.runSeconds(run("2026-12-23T20:05:00Z", { finished_at: "2026-12-23T20:05:41.6Z" })), 42);
});

test("MLOps: batch malam yang terlewat atau gagal kelihatan dari jam batch terakhir yang berhasil", () => {
  const now = Date.parse("2026-12-24T05:00:00Z");
  assert.equal(view.isLate([run("2026-12-23T20:05:00Z")], now), false);
  assert.equal(view.isLate([run("2026-12-22T20:05:00Z")], now), true);
  assert.equal(view.isLate([run("2026-12-23T20:05:00Z", { error: "x" }), run("2026-12-22T20:05:00Z")], now), true);
  assert.equal(view.isLate([], now), false);
});

test("MLOps: model dibandingkan apa adanya dengan rata-rata 4 minggu", () => {
  const verdict = (wape, usual_wape) => view.verdictOf({ wape, usual_wape });
  assert.equal(verdict(0.13, 0.16), "better");
  assert.equal(verdict(0.16, 0.13), "worse");
  assert.equal(verdict(0.142, 0.14), "same");
});

test("MLOps: versi model dibaca sebagai tanggal latihan", () => {
  assert.equal(view.trainedOn("favorita-2026-04-18", "ID"), "18 Apr 2026");
  assert.equal(view.trainedOn(null, "ID"), null);
});

const FILES = [
  "components/pages/MlopsPage.tsx", "components/ai/AccuracyCards.tsx", "components/ai/BatchRows.tsx",
  "components/ai/BatchDetail.tsx", "lib/mlops-view.ts",
];

test("MLOps: semua teks ada dalam dua bahasa", () => {
  const used = new Set(FILES.flatMap((file) => [...read(`src/app/${file}`).matchAll(/["`](mlops\.[a-z_.]+)["`]/g)].map((match) => match[1])));
  for (const name of ["all", "ok", "failed"]) used.add(`mlops.tab.${name}`);
  for (const name of ["better", "worse", "same"]) used.add(`mlops.verdict.${name}`);
  for (const name of ["schedule", "manual"]) used.add(`mlops.trigger.${name}`);
  const [id, en] = read("src/app/i18n.tsx").split("\n  EN: {");
  for (const key of used) for (const block of [id, en]) assert.ok(block.includes(`"${key}":`), key);
  const inFile = new Set([...id.matchAll(/"(mlops\.[a-z_.]+)":/g)].map((match) => match[1]));
  assert.deepEqual([...inFile].filter((key) => !used.has(key)), []);
});

test("MLOps: tidak ada angka contoh, promote, atau rollback di halaman (SPEC 4.10)", () => {
  assert.ok(!existsSync(join(root, "src/app/components/pages/MLOpsDashboardPage.tsx")));
  assert.ok(!existsSync(join(root, "src/app/demo/mlops-dashboard.ts")));
  assert.ok(!existsSync(join(root, "src/app/lib/intelligence-client.ts")));
  for (const file of FILES) assert.doesNotMatch(read(`src/app/${file}`), /promote|rollback|isDemoDataEnabled/i, file);
  assert.match(read("src/app/components/pages/PenjelasanAiPage.tsx"), /t\("ai\.accuracy"/);
});
