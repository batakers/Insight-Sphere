import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (path) => readFileSync(join(root, path), "utf8");
const view = await import("../../src/app/lib/ai-view.ts");

const item = (over = {}) => ({
  store_nbr: 1, branch_name: "Cabang Melati", family: "BREAD/BAKERY", favorita_store: 1, total: 110, previous: 100,
  change: 0.1, usual: 14, history: [90, 95, 100], drivers: [], ...over,
});
const driver = (factor, now, usual = null, effect = 1) => ({ factor, now, usual, effect });

test("Penjelasan AI: tab Naik dan Turun mulai dari 5%, sisanya stabil", () => {
  const items = [0.05, -0.05, 0.049, -0.049, null].map((change) => item({ change }));
  assert.deepEqual(items.map(view.trendOf), ["up", "down", "flat", "flat", "flat"]);
  assert.deepEqual(view.trendCounts(items), { all: 5, up: 1, down: 1, flat: 3 });
});

test("Penjelasan AI: pencarian memakai nama yang tampil di layar", () => {
  const items = [item(), item({ family: "BOOKS", branch_name: "Cabang Dahlia", change: -0.3 })];
  const label = (family) => ({ "BREAD/BAKERY": "Roti", BOOKS: "Buku" })[family];
  const find = (query, tab = "all") => view.filterForecasts(items, { tab, query }, label).map((row) => row.family);
  assert.deepEqual(find(" roti "), ["BREAD/BAKERY"]);
  assert.deepEqual(find("dahlia"), ["BOOKS"]);
  assert.deepEqual(find("", "down"), ["BOOKS"]);
  assert.deepEqual(find("bakery"), []);
});

test("Penjelasan AI: alasan ditulis sebagai kalimat sesuai angkanya", () => {
  const text = (...args) => view.driverText(driver(...args), 7);
  assert.deepEqual(text("sales", 12, 10), { key: "ai.why.sales_up" });
  assert.deepEqual(text("sales", 8, 10), { key: "ai.why.sales_down" });
  assert.deepEqual(text("sales", 10.1, 10), { key: "ai.why.sales_same" });
  assert.deepEqual(text("sales", 0, 0), { key: "ai.why.sales_same" });
  assert.deepEqual(text("holiday", 0), { key: "ai.why.holiday_none", params: { days: 7 } });
  assert.deepEqual(text("holiday", 1), { key: "ai.why.holiday_one", params: { days: 7 } });
  assert.deepEqual(text("holiday", 5), { key: "ai.why.holiday_many", params: { count: 5, days: 7 } });
  assert.deepEqual(text("payday", 0), { key: "ai.why.payday_today" });
  assert.deepEqual(text("payday", 1), { key: "ai.why.payday_one" });
  assert.deepEqual(text("payday", 9), { key: "ai.why.payday_days", params: { count: 9 } });
  assert.deepEqual(text("weekday", 2), { key: "ai.why.weekday", weekday: 2 });
});

test("Penjelasan AI: grafik berakhir dengan perkiraan dan tanggal awal tiap jendela", () => {
  const bars = view.forecastBars(item(), { date_from: "2026-12-24", horizon_days: 7 }, "ID");
  assert.deepEqual(bars.map((bar) => bar.label), ["2 Des", "9 Des", "16 Des", "24 Des"]);
  assert.deepEqual(bars.map((bar) => bar.amount), [90, 95, 100, 110]);
  assert.deepEqual(bars.map((bar) => bar.percent), [82, 86, 91, 100]);
  assert.deepEqual(bars.map((bar) => bar.isForecast), [false, false, false, true]);
});

test("Penjelasan AI: jumlah kecil memakai satu angka di belakang koma, pengaruh selalu bertanda", () => {
  assert.equal(view.formatAmount(1234.4), "1.234");
  assert.equal(view.formatAmount(3.25), "3,3");
  assert.equal(view.formatAmount(0), "0");
  assert.equal(view.formatEffect(1.42), "+1,4");
  assert.equal(view.formatEffect(-0.2), "−0,2");
  assert.equal(view.formatEffect(0.04), "0");
  assert.equal(view.formatChange(0.127), "+12,7%");
  assert.equal(view.formatChange(-0.06), "−6%");
});

/** Every group in the public data (`train.csv`). */
const FAMILIES = [
  "AUTOMOTIVE", "BABY CARE", "BEAUTY", "BEVERAGES", "BOOKS", "BREAD/BAKERY", "CELEBRATION", "CLEANING", "DAIRY", "DELI",
  "EGGS", "FROZEN FOODS", "GROCERY I", "GROCERY II", "HARDWARE", "HOME AND KITCHEN I", "HOME AND KITCHEN II",
  "HOME APPLIANCES", "HOME CARE", "LADIESWEAR", "LAWN AND GARDEN", "LINGERIE", "LIQUOR,WINE,BEER", "MAGAZINES", "MEATS",
  "PERSONAL CARE", "PET SUPPLIES", "PLAYERS AND ELECTRONICS", "POULTRY", "PREPARED FOODS", "PRODUCE",
  "SCHOOL AND OFFICE SUPPLIES", "SEAFOOD",
];

const FILES = [
  "components/pages/PenjelasanAiPage.tsx", "components/ai/ForecastRows.tsx", "components/ai/ForecastDetail.tsx", "lib/ai-view.ts",
];

test("Penjelasan AI: setiap kelompok barang Favorita punya nama biasa, dan semua teks ada dalam dua bahasa", () => {
  const used = new Set(FILES.flatMap((file) => [...read(`src/app/${file}`).matchAll(/["`](ai\.[a-z_.]+)["`]/g)].map((match) => match[1])));
  for (const name of ["all", "up", "down", "flat"]) used.add(`ai.tab.${name}`);
  for (const name of ["up", "down", "same"]) used.add(`ai.why.sales_${name}`);
  assert.equal(new Set(FAMILIES).size, 33);
  for (const family of FAMILIES) used.add(view.familyKey(family));

  const [id, en] = read("src/app/i18n.tsx").split("\n  EN: {");
  for (const key of used) for (const block of [id, en]) assert.ok(block.includes(`"${key}":`), key);
  const inFile = new Set([...id.matchAll(/"(ai\.[a-z_.]+)":/g)].map((match) => match[1]));
  assert.deepEqual([...inFile].filter((key) => !used.has(key)), []);
});

test("Penjelasan AI: label model demo selalu tampil, tanpa What-If, Bandingkan, atau Global (SPEC 4.7)", () => {
  const page = read("src/app/components/pages/PenjelasanAiPage.tsx");
  assert.match(page, /t\("ai\.demo"\)/);
  assert.match(page, /t\("ai\.about"\)/);
  assert.match(read("src/app/components/ai/ForecastDetail.tsx"), /t\("ai\.demo"\)/);
  for (const old of ["pages/XAIPage", "XAIComponents", "ExplanationCharts", "WhatIfSimulator"]) {
    assert.ok(!existsSync(join(root, `src/app/components/${old}.tsx`)), old);
  }
  assert.doesNotMatch(read("src/app/i18n.tsx"), /"xai\./);
});
