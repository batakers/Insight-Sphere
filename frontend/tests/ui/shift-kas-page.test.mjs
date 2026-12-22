import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

// Shift & kas (SPEC 4.3): halaman Ritma di atas data asli, dengan kas kecil,
// catatan selisih, dan tanda sudah dicek. Aturannya sendiri diuji di
// shift-kas-view.test.mjs dan shift-cash.test.mjs.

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

test("Shift & kas: bagian papan yang belum bisa dicatat di atas halaman", () => {
  for (const missing of ["Transaksi shift ini", "Refund"]) {
    assert.ok(pageHead.includes(missing), `the page note must mention "${missing}"`);
  }
  // Penjualan kini tercatat ke shift, jadi peringatan lama tidak berlaku lagi.
  assert.doesNotMatch(allSources + read("src/app/i18n.tsx"), /shiftkas\.unlinked/);
});

test("Shift & kas: rincian uang, catatan, dan kas kecil di panel shift", () => {
  const detail = component("ShiftDetail.tsx");
  assert.match(detail, /moneyLines\(row\.money\)/);
  assert.match(detail, /shift\.line\.\$\{line\.key\}/, "nama barisnya sama dengan dialog Tutup shift");
  for (const part of ["row.note", "row.recount", "row.countPending", "row.check", "row.qris"]) {
    assert.ok(detail.includes(part), `the panel must show ${part}`);
  }
});

test("Shift & kas: tindakan hanya kalau server mengizinkan, dan tidak ada di mode demo", () => {
  assert.match(page, /const manages = hasRole\(ROLE_SETS\.adminOwner, role\)/);
  assert.match(page, /onCheck=\{!demo && manages && [^}]*!selectedRow\.open && !selectedRow\.check/);
  assert.match(page, /<CloseShiftDialog/);
  // Kas kecil hanya masuk ke shift yang masih buka, jadi hanya hari ini.
  assert.match(page, /const canRecord = !demo && day === today && openRows\.length > 0/);
  const form = component("PettyForm.tsx");
  assert.match(form, /pettyPayload\(current, clientId\)/);
  assert.match(form, /crypto\.randomUUID\(\)/, "satu id per catatan: kirim ulang tidak dihitung dua kali");
  assert.match(form, /shift\.error\.\$\{/);
});

test("Shift & kas: data lewat client keuangan dan cabang", () => {
  assert.match(hook, /fetchShiftsOfDay\(day\)/);
  assert.match(hook, /fetchPettyCashOfDay\(day\)/);
  assert.match(hook, /cash_session_id: /, "kas kecil di panel diambil per shift, juga yang dicatat di hari lain");
  assert.match(hook, /SHIFT_KEY/, "satu perubahan shift memuat ulang halaman ini");
  // Nama kasir dan cabang datang dari server: kasir tidak boleh membaca daftar pengguna.
  assert.doesNotMatch(hook, /fetchUsers/);
  assert.match(hook, /fetchBranches\(/);
  for (const { name, source } of files) {
    assert.doesNotMatch(source, /["'`]\/api\/|https?:\/\//, `${name} must call the backend through the clients`);
  }
});

test("Shift & kas: kasir ikut membuka, server hanya memberi shift miliknya", () => {
  const routes = read("src/app/routes.tsx");
  const entry = routes.slice(routes.indexOf('id: "cash_management"'));
  assert.match(entry.slice(0, entry.indexOf("},")), /allowedRoles: ROLE_SETS\.operational/);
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
  for (const type of ["expense", "income"]) used.add(`shiftkas.petty.type.${type}`);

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
  const petty = component("PettySection.tsx");
  assert.match(petty, /hidden md:block/);
  assert.match(petty, /md:hidden/);
  assert.match(component("PettyPanel.tsx"), /MODAL\.maxHeight\.md/);
  assert.match(page, /useBreakpoint\("xl"\)/);
  // Di 1280-1366 px tabel lengkap tidak muat di samping panel.
  assert.match(page, /compact=\{docked && \(selectedRow != null \|\| recording\)\}/);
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
