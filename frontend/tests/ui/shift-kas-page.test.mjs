import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

// Shift & kas (SPEC 7 Tahap 2, "Manajemen Kas"): halaman Ritma di atas data
// asli. Bagian papan yang belum punya API (kas kecil, catatan, tandai dicek)
// dan Buka/Tutup shift disembunyikan (SPEC 4.10). Aturannya sendiri diuji di
// shift-kas-view.test.mjs.

const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");
const readIfThere = (path) => (existsSync(join(root, path)) ? read(path) : "");

const page = read("src/app/components/pages/CashManagementPage.tsx");
const componentDir = "src/app/components/shift-kas";
const components = existsSync(join(root, componentDir))
  ? readdirSync(join(root, componentDir))
      .filter((name) => /\.tsx?$/.test(name))
      .map((name) => ({ name, source: read(`${componentDir}/${name}`) }))
  : [];
const hook = readIfThere("src/app/hooks/useShiftKasData.ts");
const files = [
  { name: "CashManagementPage.tsx", source: page },
  ...components,
  { name: "shift-kas-ui.ts", source: readIfThere("src/app/lib/shift-kas-ui.ts") },
  { name: "shift-kas-view.ts", source: readIfThere("src/app/lib/shift-kas-view.ts") },
  { name: "useShiftKasData.ts", source: hook },
];
const allSources = files.map((file) => file.source).join("\n");
const pageHead = page.slice(0, page.indexOf("export function CashManagementPage"));
const codeSources = allSources.replace(pageHead, "");
const component = (name) => components.find((file) => file.name === name)?.source ?? "";

const RAW_PALETTE =
  /\b(?:bg|text|border|from|to|via|ring|fill|stroke|divide|shadow|placeholder)-(?:slate|gray|zinc|neutral|stone|indigo|blue|violet|purple|sky|cyan|teal|emerald|green|red|rose|orange|amber|yellow)-\d{2,3}\b/g;

test("Shift & kas: mockup lama diganti, nama ekspor untuk route tetap", () => {
  assert.match(page, /export function CashManagementPage\(/);
  assert.match(
    read("app/manajemen-kas/page.tsx"),
    /import \{ CashManagementPage \} from "@\/app\/components\/pages\/CashManagementPage"/,
  );
  // Buku kas karangan (tambah, ubah, hapus di browser saja) hilang.
  assert.doesNotMatch(allSources, /"cm\.|setEntries|CashEntry|setTimeout|toast\.success/);
  assert.doesNotMatch(allSources, /from "@\/app\/lib\/(?:buttons|forms|data|feedback)"/, "token lama");
  assert.doesNotMatch(read("src/app/i18n.tsx"), /"cm\./, "teks mockup lama ikut dihapus");
});

test("Shift & kas: bagian tanpa API disembunyikan dan dicatat di atas halaman", () => {
  assert.doesNotMatch(codeSources, /recordPettyCash|openShift\(|closeShift\(/);
  for (const missing of ["Kas kecil", "Tandai sudah dicek", "Catatan", "Buka shift"]) {
    assert.ok(pageHead.includes(missing), `the page note must mention "${missing}"`);
  }
});

test("Shift & kas: memberi tahu bahwa penjualan belum masuk hitungan shift", () => {
  assert.match(page, /"shiftkas\.unlinked"/);
  assert.match(page, /counts\.closed > 0/);
  assert.match(read("src/app/i18n.tsx"), /"shiftkas\.unlinked": "Penjualan di Kasir belum tercatat ke shift\./);
});

test("Shift & kas: data lewat client keuangan, pengguna, dan cabang", () => {
  assert.match(hook, /fetchCashSessionsSince\(windowStartMs\(day\)/);
  assert.match(hook, /fetchUsers\(/);
  assert.match(hook, /PENGGUNA_USERS_KEY/, "daftar pengguna berbagi cache dengan halaman Pengguna");
  assert.match(hook, /fetchBranches\(/);
  for (const { name, source } of files) {
    assert.doesNotMatch(source, /["'`]\/api\/|https?:\/\//, `${name} must call the backend through the clients`);
  }
});

test("Shift & kas: hanya admin dan pemilik, karena API kasir masih memuat shift kasir lain", () => {
  const routes = read("src/app/routes.tsx");
  const entry = routes.slice(routes.indexOf('id: "cash_management"'));
  assert.match(entry.slice(0, entry.indexOf("},")), /allowedRoles: ROLE_SETS\.adminOwner/);
});

test("Shift & kas: data contoh hanya di mode demo", () => {
  const guard = page.indexOf("if (!isDemoDataEnabled()) return;");
  const demoImport = page.indexOf('import("@/app/demo/cash-management")');
  assert.ok(guard >= 0 && demoImport > guard, "data contoh dimuat hanya di balik penjaga demo");
  for (const { name, source } of files.filter((file) => file.name !== "CashManagementPage.tsx")) {
    assert.doesNotMatch(source, /@\/app\/demo\//, `${name} must not import demo data`);
  }
});

test("Shift & kas: token Ritma, tanpa warna mentah, label, atau ukuran huruf karangan", () => {
  for (const { name, source } of files) {
    assert.deepEqual([...new Set(source.match(RAW_PALETTE) ?? [])], [], `${name} uses a raw palette class`);
    assert.doesNotMatch(source, /#[0-9a-fA-F]{6}\b/, `${name} hardcodes a hex color`);
    assert.doesNotMatch(source, /aria-label="[^"]+"/, `${name} hardcodes an aria-label`);
    assert.doesNotMatch(source, /text-\[\d+px\]/, `${name} uses an arbitrary font size`);
  }
});

test("Shift & kas: semua teks ada dalam bahasa Indonesia dan Inggris", () => {
  const i18n = read("src/app/i18n.tsx");
  const enStart = i18n.indexOf("\n  EN: {");
  assert.ok(enStart > 0, "EN block not found");
  const keysIn = (block) => new Set([...block.matchAll(/"(shiftkas\.[^"]+)":/g)].map((match) => match[1]));
  const idKeys = keysIn(i18n.slice(0, enStart));
  const enKeys = keysIn(i18n.slice(enStart));
  const used = new Set();
  for (const { source } of files) {
    for (const match of source.matchAll(/["`](shiftkas\.[a-z_.]+)["`]/g)) used.add(match[1]);
  }
  for (const tab of ["all", "open", "closed", "difference"]) used.add(`shiftkas.tab.${tab}`);
  for (const tab of ["open", "closed", "difference"]) used.add(`shiftkas.empty.tab_${tab}`);

  assert.ok(used.size > 30, "expected the components to use shiftkas.* keys");
  for (const key of used) {
    assert.ok(idKeys.has(key), `missing ID key ${key}`);
    assert.ok(enKeys.has(key), `missing EN key ${key}`);
  }
  assert.deepEqual([...idKeys].sort(), [...enKeys].sort());
  assert.deepEqual([...idKeys].filter((key) => !used.has(key)), [], "tidak ada teks yang tidak dipakai");
});

test("Shift & kas di HP dan tablet: daftar di bawah 768 px, lembar dari bawah, target 44 px", () => {
  assert.match(page, /<div className="hidden md:block">\s*<ShiftTable/);
  assert.match(page, /<div className="md:hidden">\s*<ShiftList/);
  assert.match(page, /useBreakpoint\("xl"\)/);
  // Di 1280-1366 px tabel lengkap tidak muat di samping panel.
  assert.match(page, /compact=\{docked && selectedRow != null\}/);
  const panel = component("ShiftPanel.tsx");
  assert.match(panel, /MODAL\.maxHeight\.md/);
  assert.match(panel, /Dialog\.Root/);
  const toolbar = component("ShiftToolbar.tsx");
  assert.match(toolbar, /role="tablist"/);
  assert.match(toolbar, /className=\{SHIFT_KAS\.tabSelect\}/);
  assert.match(toolbar, /<select[^>]*\bid="branch-filter"/);
  assert.match(toolbar, /type="date"/);
  const ui = read("src/app/lib/shift-kas-ui.ts");
  assert.match(ui, /\.\.\.PENGGUNA/, "kerangka daftar dan panel sama dengan halaman Pengguna");
  assert.match(ui, /datePill:[\s\S]*?h-11/);
  assert.doesNotMatch(allSources, /onMouseEnter|onMouseOver|:hover/);
});
