import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

// T2-24: halaman Cabang di atas data asli. Aturannya diuji di cabang-view.test.mjs.

const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");
const dir = "src/app/components/cabang";
const files = {
  page: read("src/app/components/pages/CabangPage.tsx"),
  hook: read("src/app/hooks/useCabangData.ts"),
  ui: read("src/app/lib/cabang-ui.ts"),
  ...Object.fromEntries(readdirSync(join(root, dir)).map((name) => [name, read(`${dir}/${name}`)])),
};
const all = Object.values(files).join("\n");
const i18n = read("src/app/i18n.tsx");

test("Cabang: data dari server saja, lewat client cabang", () => {
  assert.match(read("app/cabang/page.tsx"), /<CabangPage \/>/);
  assert.match(files.hook, /fetchBranches\(\{ status: "all"/);
  for (const call of ["fetchMlStores", "fetchBranchHistory", "createBranch", "updateBranch", "deactivateBranch"]) {
    assert.match(files.hook, new RegExp(`${call}\\(|queryFn: ${call}`), call);
  }
  assert.doesNotMatch(all, /app\/demo|setTimeout|https?:\/\//);
});

test("Cabang: nomor terkunci saat mengubah, dan acuan AI dipilih dari daftar server", () => {
  const detail = files["CabangDetail.tsx"];
  assert.match(detail, /cabang\.form\.number_locked/);
  assert.match(detail, /mlStores\.data\?\.map/);
  // Kesalahan memuat daftar tidak boleh diam-diam mengosongkan pilihan.
  assert.match(detail, /mlMissing \?/);
});

test("Cabang: menonaktifkan lewat konfirmasi, dan tertutup selama masih ada pegawai aktif", () => {
  const detail = files["CabangDetail.tsx"];
  assert.match(detail, /disabled=\{busy \|\| staff == null \|\| staff > 0\}/);
  assert.match(detail, /<ConfirmDialog/);
  assert.match(detail, /cabang\.deactivate\.blocked/);
});

test("Cabang: daftar cabang lain ikut diperbarui setelah perubahan", () => {
  assert.match(files.hook, /\["branches"\]/);
  assert.match(files.hook, /PENGGUNA_BRANCHES_KEY/);
});

test("Cabang: tab lama di Pengaturan hilang bersama teksnya", () => {
  for (const name of ["StoreSettingsPanel", "BranchFormModal", "BranchDeactivateDialog"]) {
    assert.equal(existsSync(join(root, `src/app/components/settings/${name}.tsx`)), false, name);
  }
  assert.doesNotMatch(read("src/app/components/pages/PengaturanPage.tsx"), /StoreSettingsPanel|set\.tab\.store/);
  assert.doesNotMatch(i18n, /"set\.store\./);
});

test("Cabang: setiap teks ada di ID dan EN, dan tidak ada yang memakai \"Anda\"", () => {
  const [id, en] = [...i18n.matchAll(/"cabang\.title"/g)].length === 2 ? i18n.split(/^  EN: \{/m) : [];
  assert.ok(id && en, "dua kamus");
  const keys = (text) => [...text.matchAll(/^\s+"(cabang\.[\w.]+)":/gm)].map((match) => match[1]).sort();
  assert.deepEqual(keys(id), keys(en));
  const known = new Set(keys(id));
  for (const [, key] of all.matchAll(/["'](cabang\.[a-z_]+(?:\.[a-z_]+)*)["']/g)) assert.ok(known.has(key), key);
  for (const line of id.split("\n").filter((text) => /"cabang\./.test(text))) assert.doesNotMatch(line, /\bAnda\b/);
});

test("Cabang: warna dan ukuran hanya dari token", () => {
  assert.doesNotMatch(all, /\b(?:bg|text|border|ring)-(?:slate|gray|zinc|indigo|blue|red|green|white|black)\b/);
  assert.doesNotMatch(all, /#[0-9a-fA-F]{6}\b/);
});
