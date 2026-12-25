import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

// Katalog (DESIGN 13): semua bentuk baku di satu halaman, hanya saat pengembangan.
const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");
const catalog = () => read("src/app/components/pages/KatalogPage.tsx");

/** Nama pilihan di satu `variants` milik cva, misalnya "outline" dan "danger" di Button. */
function variantNames(path) {
  const source = read(path);
  const start = source.indexOf("variant: {");
  const block = source.slice(start, source.indexOf("\n      },", start));
  return [...block.matchAll(/^ {8}(\w+):/gm)].map((match) => match[1]);
}

test("katalog tidak ada di versi untuk toko", () => {
  const page = read("app/katalog/page.tsx");
  assert.match(page, /if \(process\.env\.NODE_ENV === "production"\) notFound\(\);/);
  assert.doesNotMatch(read("src/app/lib/nav-menu.ts"), /katalog|"catalog"/, "tidak ada di menu dan pencarian");
});

test("katalog memakai komponen asli, bukan tiruannya", () => {
  const source = catalog();
  assert.doesNotMatch(source, /<(?:button|input|select|table)\b/);
  assert.doesNotMatch(source, /setTimeout|#[0-9A-Fa-f]{6}\b/);
});

test("setiap bentuk tombol, penanda, dan catatan ada di katalog", () => {
  const source = catalog();
  const [, buttons] = source.match(/const BUTTONS = \[([^\]]+)\] as const/) ?? [];
  const [, badges] = source.match(/const BADGES = \[([^\]]+)\] as const/) ?? [];
  const names = (list) => [...(list ?? "").matchAll(/"(\w+)"/g)].map((match) => match[1]).sort();
  assert.deepEqual(names(buttons), variantNames("src/app/components/ui/button.tsx").sort());
  assert.deepEqual(names(badges), variantNames("src/app/components/ui/badge.tsx").sort());
  for (const tone of ["danger", "warning", "info"]) assert.match(source, new RegExp(`tone="${tone}"|<ErrorNote`), tone);
});

test("komponen bersama yang diatur DESIGN ada di katalog", () => {
  const source = catalog();
  for (const name of [
    "KpiCard", "CardTitle", "Table", "Tabs", "PageHead", "PageFacts", "ListSkeleton", "EmptyNote", "ErrorNote", "Note",
    "SavedNote", "RefreshingBadge", "ConfirmDialog", "TextField", "SelectField", "CheckField", "SearchInput",
    "NativeSelect", "ToggleGroup", "Tip",
  ]) {
    assert.match(source, new RegExp(`<${name}\\b`), name);
  }
  assert.match(source, /<Table tall\b/, "dua tinggi baris");
  assert.match(source, /<Button[^>]* busy\b/, "tombol yang menunggu");
});

test("semua teks katalog ada dalam dua bahasa, dan tidak ada yang menganggur", () => {
  const source = catalog();
  const [id, en] = read("src/app/i18n.tsx").split("\n  EN: {");
  const keysOf = (block) => [...block.matchAll(/^ {4}"(katalog\.[a-z0-9_.]+)":/gm)].map((match) => match[1]).sort();
  assert.ok(keysOf(id).length > 20);
  assert.deepEqual(keysOf(id), keysOf(en));
  const prefixes = [...source.matchAll(/`(katalog\.[a-z_.]*)\$\{/g)].map((match) => match[1]);
  const unused = keysOf(id).filter((key) => !source.includes(`"${key}"`) && !prefixes.some((prefix) => key.startsWith(prefix)));
  assert.deepEqual(unused, []);
  for (const [, key] of source.matchAll(/t\("([a-z0-9_.]+)"/g)) assert.ok(id.includes(`"${key}":`) && en.includes(`"${key}":`), key);
});

test("kartu ketepatan di MLOps memakai kartu angka yang sama", () => {
  const cards = read("src/app/components/ai/AccuracyCards.tsx");
  assert.match(cards, /<KpiCard\b/);
  assert.doesNotMatch(cards, /<Card\b|<CardContent\b/);
  assert.doesNotMatch(read("src/app/lib/ai-ui.ts"), /accuracyValue/, "ukuran angkanya milik KpiCard");
});
