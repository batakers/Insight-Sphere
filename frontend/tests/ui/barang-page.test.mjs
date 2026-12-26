import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

// Barang baru dan Ubah barang di Inventaris (SPEC 4.6, T2-08). Aturan isian
// diuji di barang-view.test.mjs.

const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (path) => (existsSync(join(root, path)) ? readFileSync(join(root, path), "utf8") : "");

const page = read("src/app/components/pages/InventarisPage.tsx");
const header = read("src/app/components/inventaris/InventarisHeader.tsx");
const detail = read("src/app/components/inventaris/ProductDetail.tsx");
const form = read("src/app/components/inventaris/BarangForm.tsx");
const panel = read("src/app/components/inventaris/BarangPanel.tsx");
const discard = read("src/app/components/inventaris/BarangDiscardDialog.tsx");
const hook = read("src/app/hooks/useBarangSave.ts");
const client = read("src/app/lib/inventory-client.ts");
const i18n = read("src/app/i18n.tsx");

test("Barang: tombol di kepala halaman dan di panel barang, tidak untuk data contoh atau akun tanpa cabang", () => {
  assert.match(header, /t\("inventaris\.new"\)/);
  assert.match(detail, /t\("inventaris\.edit"\)/);
  assert.match(page, /const canEdit = !demo && Boolean\(user\) && screen !== "no_branches"/);
  assert.match(page, /canAdd=\{canEdit\}/);
  assert.match(page, /onEdit: canEdit \?/);
});

test("Barang: Ctrl K membuka panel lewat alamat, lalu alamatnya dibersihkan", () => {
  assert.match(page, /useSearchParams\(\)/);
  assert.match(page, /<Suspense/);
  assert.match(page, /router\.replace\(pathname/);
});

test("Barang: berhasil hanya setelah server menjawab, lalu stok, pergerakan, dan kasir dimuat ulang", () => {
  assert.match(hook, /createProduct\(/);
  assert.match(hook, /updateProduct\(/);
  assert.match(hook, /classifyBarangError\(/);
  for (const key of [/\["inventory"\]/, /MOVEMENTS_KEY/, /\["pos", "products"\]/]) assert.match(hook, key);
  assert.doesNotMatch(form + panel + hook, /setTimeout|toast\./);
  // Pesan lama hilang di setiap Simpan, juga saat isiannya ditolak.
  assert.match(form, /if \(busy\) return;\s*setMessage\(null\);/);
  assert.match(form, /role="alert"/);
});

test("Barang: isian tidak hilang saat tablet diputar, dan SKU barang lama tidak bisa diubah", () => {
  assert.match(panel, /useBarangDraft\(/);
  assert.match(form, /draft\.start\.mode === "edit"/);
  assert.match(form, /inputMode="numeric"/);
});

test("Barang: isian yang belum disimpan tidak dibuang tanpa bertanya (K-18)", () => {
  // Semua jalan keluar dari isian: baris lain, tombol tutup, dan membuka isian lain.
  for (const name of ["openEditor", "closeEditor", "selectProduct"]) {
    const body = page.slice(page.indexOf(`const ${name} = `)).split("\n  };")[0];
    assert.match(body, /leaveForm\(\(\) => \{/, name);
  }
  assert.match(page, /if \(editing && draftChanged\) setLeaving\(\(\) => go\);/);
  assert.match(panel, /barangFormChanged\(draft\.start, draft\.form\)/);
  // Kotaknya sama dengan konfirmasi lain: tombol garis untuk kembali, merah untuk membuang.
  assert.match(discard, /AlertDialogCancel/);
  assert.match(discard, /variant="danger"/);
  // Halaman sudah melupakan tujuannya saat kotak tertutup, jadi disimpan sejak tombol ditekan.
  assert.match(discard, /discard\.current = onDiscard;/);
  assert.match(discard, /pressed\.current\.focus\(\)/, "fokus keyboard kembali ke yang ditekan");
});

test("Barang: kontrak lama hilang dari client", () => {
  assert.match(client, /initial_stocks/);
  assert.doesNotMatch(client, /createInventoryStock|InventoryCreateRequest/, "endpoint itu tidak ada");
});

test("Barang: semua teks ada dalam dua bahasa", () => {
  const enStart = i18n.indexOf("\n  EN: {");
  const keys = [...(form + panel + discard).matchAll(/["`](inventaris\.[a-z_.]+)["`]/g)].map((match) => match[1]);
  for (const code of ["sku_taken", "stock_exists", "branch_missing", "not_found", "forbidden", "session", "invalid_input", "network", "server"]) {
    keys.push(`inventaris.save_error.${code}`);
  }
  assert.ok(keys.length > 25);
  for (const key of keys) {
    assert.ok(i18n.slice(0, enStart).includes(`"${key}":`), `missing ID key ${key}`);
    assert.ok(i18n.slice(enStart).includes(`"${key}":`), `missing EN key ${key}`);
  }
});
