import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

// Impor barang dari Excel (SPEC 4.6, T3-05): berkas diperiksa dulu, lalu disimpan.
// Isi berkas dibaca server; aturan di sini hanya menyusun jawabannya.

const view = await import("../../src/app/lib/impor-view.ts");

const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");

const row = (number, status, problems = []) => ({ row: number, sku: `S${number}`, name: "A", price: 1, stock: 0, status, problems });

test("Impor: berkas yang pasti ditolak tidak dikirim", () => {
  assert.equal(view.fileProblem({ name: "Barang.XLSX", size: 10 }), null);
  assert.equal(view.fileProblem({ name: "barang.xls", size: 10 }), "not_xlsx");
  assert.equal(view.fileProblem({ name: "barang.csv", size: 10 }), "not_xlsx");
  assert.equal(view.fileProblem({ name: "barang.xlsx", size: 4 * 1024 * 1024 + 1 }), "too_large");
});

test("Impor: jumlah per hasil, dan yang perlu diperbaiki dibuka lebih dulu", () => {
  const rows = [row(2, "new"), row(3, "exists"), row(4, "error"), row(5, "new")];
  assert.deepEqual(view.importCounts(rows), { new: 2, exists: 1, error: 1 });
  assert.equal(view.firstTab(view.importCounts(rows)), "error");
  assert.equal(view.firstTab({ new: 0, exists: 3, error: 0 }), "exists");
  assert.equal(view.firstTab({ new: 1, exists: 3, error: 0 }), "new");
});

test("Impor: alasan ditolak dari kode server", () => {
  const detail = (code, extra = {}) => ({ detail: { code, message: "x", ...extra } });
  assert.deepEqual(view.classifyImportError(400, detail("KOLOM_TIDAK_ADA", { columns: ["Kategori", "Harga jual"] })), {
    code: "missing_columns",
    columns: ["Kategori", "Harga jual"],
  });
  for (const [status, code, expected] of [
    [400, "BERKAS_TIDAK_TERBACA", "unreadable"],
    [400, "BERKAS_KOSONG", "empty"],
    [400, "BERKAS_TERLALU_BESAR", "too_large"],
    [409, "BARANG_BERUBAH", "changed"],
  ]) {
    assert.deepEqual(view.classifyImportError(status, detail(code)), { code: expected, columns: [] });
  }
  assert.equal(view.classifyImportError(413, undefined).code, "too_large");
  assert.equal(view.classifyImportError(503, { detail: { code: "SERVER_PENUH" } }).code, "busy");
  assert.equal(view.classifyImportError(429, { detail: { code: "IMPOR_DIJEDA" } }).code, "paused");
  assert.equal(view.classifyImportError(429, { error: "Rate limit exceeded" }).code, "busy");
  assert.equal(view.classifyImportError(0, undefined).code, "network");
  assert.equal(view.classifyImportError(401, undefined).code, "session");
  assert.equal(view.classifyImportError(403, undefined).code, "forbidden");
  assert.equal(view.classifyImportError(500, undefined).code, "server");
});

/* ---------- Layar ---------- */

const files = [
  ...readdirSync(join(root, "src/app/components/impor")).map((name) => ({ name, source: read(`src/app/components/impor/${name}`) })),
  { name: "ImporPage.tsx", source: read("src/app/components/pages/ImporPage.tsx") },
  { name: "useImpor.ts", source: read("src/app/hooks/useImpor.ts") },
];
const page = files.find((file) => file.name === "ImporPage.tsx").source;

test("Impor: diperiksa dulu, baru disimpan, dan berkasnya sama", () => {
  assert.match(page, /send\(picked, false\)/);
  assert.match(page, /send\(file, true\)/);
  const client = read("src/app/lib/inventory-client.ts");
  assert.match(client, /"\/inventory\/products\/import"/);
  assert.match(client, /`\/inventory\/products\/import\/\$\{jobId\}\/failed`/);
  assert.match(read("src/app/components/inventaris/InventarisHeader.tsx"), /href: "\/inventaris\/impor"/);
  assert.match(read("src/app/routes.tsx"), /path: "\/inventaris\/impor"/);
});

test("Impor: token Ritma dan semua teks ada dalam dua bahasa", () => {
  const used = new Set();
  for (const { name, source } of [...files, { name: "header", source: read("src/app/components/inventaris/InventarisHeader.tsx") }]) {
    assert.doesNotMatch(source, /\b(?:bg|text|border|ring)-(?:slate|gray|zinc|red|green|blue|amber|rose|emerald|indigo)-\d{2,3}\b/, name);
    assert.doesNotMatch(source, /#[0-9a-fA-F]{6}\b|text-\[\d+px\]|aria-label="[^"]+"|["'`]\/api\//, name);
    for (const match of source.matchAll(/["`](impor\.[a-z_.]+)["`]/g)) used.add(match[1]);
  }
  for (const code of ["required", "invalid", "below_min", "repeated", "taken"]) used.add(`impor.problem.${code}`);
  for (const code of [
    "not_xlsx", "unreadable", "empty", "too_large", "missing_columns", "changed", "session", "forbidden", "too_many", "busy", "paused", "network", "server",
  ]) used.add(`impor.error.${code}`);
  for (const tab of ["new", "exists", "error"]) used.add(`impor.tab.${tab}`);

  const i18n = read("src/app/i18n.tsx");
  const enStart = i18n.indexOf("\n  EN: {");
  const keysIn = (block) => [...new Set([...block.matchAll(/"(impor\.[^"]+)":/g)].map((match) => match[1]))].sort();
  assert.deepEqual(keysIn(i18n.slice(0, enStart)), [...used].sort());
  assert.deepEqual(keysIn(i18n.slice(enStart)), [...used].sort());
});
