import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

// Buka dan Tutup shift (SPEC 4.3, papan "BukaShift" dan "TutupShift"). Aturan
// uangnya diuji di shift-cash.test.mjs; di sini sambungan dan teksnya.

const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (path) => (existsSync(join(root, path)) ? readFileSync(join(root, path), "utf8") : "");

const opening = read("src/app/components/shift/OpenShiftDialog.tsx");
const closing = read("src/app/components/shift/CloseShiftDialog.tsx");
const counter = read("src/app/components/shift/CashCounter.tsx");
const hook = read("src/app/hooks/useShift.ts");
const i18n = read("src/app/i18n.tsx");

test("hitung buta: langkah 1 tidak menampilkan saldo seharusnya, juga untuk pemilik", () => {
  const step = closing.slice(closing.indexOf("function CountStep"), closing.indexOf("function ResultStep"));
  assert.ok(step.length > 200, "CountStep dan ResultStep harus ada");
  assert.doesNotMatch(step, /expected_closing_balance|moneyLines|difference|cash_sales/);
  assert.match(step, /"shift\.close\.blind"/);
  assert.match(step, /disabled=\{total == null\}\s+busy=\{busy\}/);
});

test("langkah 2: rincian, selisih, dan catatan wajib datang dari jawaban server", () => {
  const step = closing.slice(closing.indexOf("function ResultStep"));
  assert.match(step, /moneyLines\(shift\)/);
  assert.match(step, /needsNote\(toExplain\)/);
  assert.match(step, /"shift\.close\.recounted"/);
  assert.match(step, /noteMissing/);
  assert.match(step, /maxLength=\{SHIFT_LIMITS\.maxNote\}/);
});

test("ada penjualan setelah hitungan: kembali menghitung, bukan menutup diam-diam", () => {
  assert.match(closing, /failure === "count_again"/);
  assert.match(closing, /resumeStep\(/);
});

test("buka shift: kembali ke Beranda atau keluar, dan cabang dipilih hanya oleh admin dan pemilik", () => {
  assert.match(opening, /<TaskDialog[\s\S]*?\blocked\s+onClose=\{onBack\}/);
  assert.match(opening, /onLogout/);
  assert.match(opening, /canPickBranch/);
  assert.match(read("src/app/components/pages/KasirPage.tsx"), /canPickBranch=\{hasRole\(ROLE_SETS\.adminOwner, role\)\}/);
});

test("kolom uang: keyboard angka, ukuran jari, dan nama untuk pembaca layar", () => {
  assert.match(counter, /inputMode="numeric"/);
  assert.match(counter, /aria-label=\{t\("shift\.count\.sheets"/);
  assert.match(opening, /inputMode="numeric"/);
  assert.match(counter, /<Input\b/); // 44 px, komponen-dasar.test.mjs
});

test("shift: jawaban server dulu, lalu cache; semua daftar shift dimuat ulang", () => {
  assert.match(hook, /setQueryData/);
  assert.match(hook, /invalidateQueries\(\{ queryKey: SHIFT_KEY \}\)/);
  assert.match(hook, /\["finance", "cash-sessions"\]/, "kartu kas di Beranda ikut dimuat ulang");
  assert.doesNotMatch(hook + opening + closing, /setTimeout|fetch\(/);
});

test("semua teks shift.* ada dalam bahasa Indonesia dan Inggris, dan semuanya dipakai", () => {
  const enStart = i18n.indexOf("\n  EN: {");
  const keysIn = (block) => new Set([...block.matchAll(/"(shift\.[^"]+)":/g)].map((match) => match[1]));
  const idKeys = keysIn(i18n.slice(0, enStart));
  const enKeys = keysIn(i18n.slice(enStart));
  const used = new Set();
  const users = [opening, closing, counter, read("src/app/components/shift/shift-money.tsx")];
  for (const source of users) {
    for (const match of source.matchAll(/["`](shift\.[a-z_.0-9]+)["`]/g)) used.add(match[1]);
  }
  for (const key of ["opening", "cash_sales", "petty_income", "petty_expense", "cash_refunds"]) used.add(`shift.line.${key}`);
  const cash = read("src/app/lib/shift-cash.ts");
  const failures = cash.slice(cash.indexOf("export type ShiftFailure ="), cash.indexOf("const FAILURE_BY_CODE"));
  for (const match of failures.matchAll(/\| "([a-z_]+)"/g)) used.add(`shift.error.${match[1]}`);

  assert.ok(used.size > 35, `expected many shift.* keys, got ${used.size}`);
  for (const key of used) {
    assert.ok(idKeys.has(key), `missing ID key ${key}`);
    assert.ok(enKeys.has(key), `missing EN key ${key}`);
  }
  assert.deepEqual([...idKeys].filter((key) => !used.has(key)), [], "tidak ada teks yang tidak dipakai");
  assert.deepEqual([...idKeys].sort(), [...enKeys].sort());
});
