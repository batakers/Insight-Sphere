import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

// Pergerakan stok (SPEC 4.6, Tahap 2): halaman Ritma di atas data asli dengan
// panel "Catat pergerakan". Aturannya diuji di pergerakan-view.test.mjs.

const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");
const readIfThere = (path) => (existsSync(join(root, path)) ? read(path) : "");

const page = read("src/app/components/pages/StockMovementPage.tsx");
const componentDir = "src/app/components/pergerakan";
const components = existsSync(join(root, componentDir))
  ? readdirSync(join(root, componentDir)).map((name) => ({ name, source: read(`${componentDir}/${name}`) }))
  : [];
const hook = readIfThere("src/app/hooks/usePergerakanData.ts");
const files = [
  { name: "StockMovementPage.tsx", source: page },
  ...components,
  { name: "pergerakan-ui.ts", source: readIfThere("src/app/lib/pergerakan-ui.ts") },
  { name: "pergerakan-view.ts", source: readIfThere("src/app/lib/pergerakan-view.ts") },
  { name: "usePergerakanData.ts", source: hook },
];
const allSources = files.map((file) => file.source).join("\n");
const component = (name) => components.find((file) => file.name === name)?.source ?? "";
const client = read("src/app/lib/inventory-client.ts");

const RAW_PALETTE =
  /\b(?:bg|text|border|from|to|via|ring|fill|stroke|divide|shadow|placeholder)-(?:slate|gray|zinc|neutral|stone|indigo|blue|violet|purple|sky|cyan|teal|emerald|green|red|rose|orange|amber|yellow)-\d{2,3}\b/g;

test("Pergerakan: mockup lama diganti, nama ekspor untuk route tetap", () => {
  assert.match(page, /export function StockMovementPage\(/);
  assert.doesNotMatch(allSources, /["`]sm\.|setTimeout|toast\.|window\.print|exportToCSV/);
  assert.doesNotMatch(allSources, /from "@\/app\/lib\/(?:buttons|forms|data|feedback)"/, "token lama");
  assert.doesNotMatch(read("src/app/i18n.tsx"), /"sm\./, "teks mockup lama ikut dihapus");
});

test("Pergerakan: transfer memilih tujuan dari server, dan bisa dibuka dari panel barang Inventaris", () => {
  assert.match(client, /api<TransferDestination\[\]>\("\/inventory\/stock\/transfer\/destinations"/);
  assert.match(client, /api<StockMovementItem>\("\/inventory\/stock\/transfer"/);
  assert.match(component("RecordPanel.tsx"), /useTransferDestinations\(/);
  assert.match(read("src/app/components/inventaris/ProductDetail.tsx"), /\/pergerakan-stok\?transfer=\$\{row\.id\}/);
  assert.match(page, /get\("transfer"\)/);
});

test("Pergerakan: kontrak API baru, pencatat tidak dikirim dari browser", () => {
  assert.match(client, /api<StockMovementItem>\("\/inventory\/stock\/movement"/);
  assert.match(client, /api<StockMovementList>\("\/inventory\/stock\/movements"/);
  const request = client.slice(client.indexOf("export interface StockMovementRequest"));
  assert.doesNotMatch(request.slice(0, request.indexOf("}")), /performed_by|inventory_id/);
  for (const { name, source } of files) {
    assert.doesNotMatch(source, /["'`]\/api\/|https?:\/\//, `${name} must call the backend through the clients`);
  }
});

test("Pergerakan: daftar dan stok dimuat ulang setelah server menyimpan", () => {
  assert.match(hook, /fetchStockMovements/);
  assert.match(hook, /invalidateQueries\(\{ queryKey: MOVEMENTS_KEY \}\)/);
  assert.match(hook, /invalidateQueries\(\{ queryKey: \["inventory"\] \}\)/);
  const form = component("RecordForm.tsx");
  // Pesan sukses memakai sisa stok dari jawaban server, bukan perkiraan layar.
  assert.match(form, /result\.data\.stock_after/);
  assert.match(form, /crypto\.randomUUID\(\)/);
  assert.match(form, /if \(busy\) return;/);
});

test("Pergerakan: data contoh hanya di mode demo, tanpa tombol catat", () => {
  const guard = page.indexOf("if (!isDemoDataEnabled()) return;");
  const demoImport = page.indexOf('import("@/app/demo/stock-movements")');
  assert.ok(guard >= 0 && demoImport > guard, "data contoh dimuat hanya di balik penjaga demo");
  assert.match(page, /const canRecord = !demo/);
  for (const { name, source } of files.filter((file) => file.name !== "StockMovementPage.tsx")) {
    assert.doesNotMatch(source, /@\/app\/demo\//, `${name} must not import demo data`);
  }
});

test("Pergerakan: token Ritma, tanpa warna mentah, label, atau ukuran huruf karangan", () => {
  for (const { name, source } of files) {
    assert.deepEqual([...new Set(source.match(RAW_PALETTE) ?? [])], [], `${name} uses a raw palette class`);
    assert.doesNotMatch(source, /#[0-9a-fA-F]{6}\b/, `${name} hardcodes a hex color`);
    assert.doesNotMatch(source, /aria-label="[^"]+"/, `${name} hardcodes an aria-label`);
    assert.doesNotMatch(source, /text-\[\d+px\]/, `${name} uses an arbitrary font size`);
  }
});

test("Pergerakan: semua teks ada dalam bahasa Indonesia dan Inggris", () => {
  const i18n = read("src/app/i18n.tsx");
  const enStart = i18n.indexOf("\n  EN: {");
  assert.ok(enStart > 0, "EN block not found");
  const keysIn = (block) => new Set([...block.matchAll(/"(gerak\.[^"]+)":/g)].map((match) => match[1]));
  const idKeys = keysIn(i18n.slice(0, enStart));
  const enKeys = keysIn(i18n.slice(enStart));
  const used = new Set();
  const sources = [...files, { source: read("src/app/components/inventaris/ProductDetail.tsx") }];
  for (const { source } of sources) {
    for (const match of source.matchAll(/["`](gerak\.[a-z_.]+)["`]/g)) used.add(match[1]);
  }
  for (const tab of ["all", "in", "transfer", "out", "waste", "opname"]) used.add(`gerak.tab.${tab}`);
  for (const tab of ["in", "transfer", "out", "waste", "opname"]) used.add(`gerak.empty.tab_${tab}`);
  for (const kind of ["in", "transfer", "out", "waste", "opname", "sale", "refund"]) used.add(`gerak.kind.${kind}`);
  for (const kind of ["in", "transfer", "out", "waste"]) used.add(`gerak.form.note_${kind}`);
  for (const source of ["staff", "cashier"]) used.add(`gerak.source.${source}`);
  for (const code of ["already_saved", "no_stock_row", "counted_enough", "forbidden", "session", "invalid_input", "network", "server"]) {
    used.add(`gerak.error.${code}`);
  }

  assert.ok(used.size > 40, "expected the components to use gerak.* keys");
  for (const key of used) {
    assert.ok(idKeys.has(key), `missing ID key ${key}`);
    assert.ok(enKeys.has(key), `missing EN key ${key}`);
  }
  assert.deepEqual([...idKeys].sort(), [...enKeys].sort());
  assert.deepEqual([...idKeys].filter((key) => !used.has(key)), [], "tidak ada teks yang tidak dipakai");
});

test("Pergerakan di HP dan tablet: daftar di bawah 768 px, form di lembar, target 44 px", () => {
  assert.match(page, /<RevealItem className="hidden md:block">\s*<GerakTable/);
  assert.match(page, /<div className="md:hidden">\s*<GerakList/);
  assert.match(page, /useBreakpoint\("xl"\)/);
  const panel = component("RecordPanel.tsx");
  assert.match(panel, /<DockedPanel /);
  const toolbar = component("GerakToolbar.tsx");
  assert.match(toolbar, /<TabsList /);
  assert.match(toolbar, /<NativeSelect\s+id="branch-filter"/);
  assert.match(toolbar, /<DayPicker /);
  assert.match(component("RecordForm.tsx"), /<Stepper/);
  assert.match(read("src/app/components/ui/stepper.tsx"), /inputMode="numeric"/);
  assert.match(read("src/app/lib/pergerakan-ui.ts"), /\.\.\.SHIFT_KAS/, "kerangka sama dengan Shift & kas");
  assert.doesNotMatch(allSources, /onMouseEnter|onMouseOver|:hover/);
});

test("Pergerakan: isian form tetap ada saat tablet diputar melewati batas 1280 px", () => {
  // Panel di samping tabel dan lembar bergantian di satu tempat yang sama, dan
  // isiannya disimpan di RecordPanel, bukan di RecordForm yang dipasang ulang.
  assert.equal([...page.matchAll(/<RecordPanel/g)].length, 1);
  assert.doesNotMatch(page, /docked \? (?:null : )?panel/);
  assert.match(component("RecordPanel.tsx"), /useRecordDraft\(/);
  assert.match(page, /key=\{formNumber\}/, "form yang dibuka lagi mulai kosong");
});

test("Pergerakan: pesan simpan tidak menggeser isian saat orang sedang memilih", () => {
  // Pesannya ada di atas isian. Kalau hilang begitu satu isian diubah, isian di
  // bawahnya naik dan klik berikutnya kena barang yang salah.
  const form = component("RecordForm.tsx");
  assert.equal([...form.matchAll(/setMessage\(null\)/g)].length, 1, "hanya dihapus saat menyimpan lagi");
  // Juga saat isiannya belum lengkap: "Tersimpan" yang lama tidak boleh tampil di atas catatan yang gagal.
  assert.match(form, /setMessage\(null\);\s*if \(!payload\) return refuse\(\);/);
  // Karena pesannya menetap, ia menyebut barangnya.
  const i18n = read("src/app/i18n.tsx");
  for (const key of ["gerak.done.stock", "gerak.error.not_enough"]) {
    const texts = [...i18n.matchAll(new RegExp(`"${key.replaceAll(".", "\\.")}": "([^"]*)"`, "g"))];
    assert.equal(texts.length, 2);
    for (const [, text] of texts) assert.match(text, /\{product\}/);
  }
});

test("Inventaris: panel barang menampilkan pergerakan terakhir dari API yang sama", () => {
  const detail = read("src/app/components/inventaris/ProductDetail.tsx");
  const inventaris = read("src/app/components/pages/InventarisPage.tsx");
  assert.match(inventaris, /useRecentMovements\(/, "halaman mengambil data, panel hanya menampilkan");
  assert.match(inventaris, /const detail = \{[^}]*\brecent,/);
  assert.match(inventaris, /<ProductPanel \{\.\.\.detail\} docked=\{docked\} \/>/);
  assert.match(detail, /"gerak\.recent\.title"/);
  assert.match(hook, /export function useRecentMovements/);
});
