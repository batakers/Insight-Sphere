import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

// Riwayat transaksi (SPEC 7 Tahap 2): halaman Ritma di atas data asli. Bagian
// papan yang belum punya API (antrian) disembunyikan (SPEC 4.10). Refund: refund.test.mjs. Aturannya diuji di riwayat-view.test.mjs.

const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");
const readIfThere = (path) => (existsSync(join(root, path)) ? read(path) : "");

const page = read("src/app/components/pages/TransactionHistoryPage.tsx");
const componentDir = "src/app/components/riwayat";
const components = existsSync(join(root, componentDir))
  ? readdirSync(join(root, componentDir)).map((name) => ({ name, source: read(`${componentDir}/${name}`) }))
  : [];
const hook = readIfThere("src/app/hooks/useRiwayatData.ts");
const files = [
  { name: "TransactionHistoryPage.tsx", source: page },
  ...components,
  { name: "riwayat-ui.ts", source: readIfThere("src/app/lib/riwayat-ui.ts") },
  { name: "riwayat-view.ts", source: readIfThere("src/app/lib/riwayat-view.ts") },
  { name: "useRiwayatData.ts", source: hook },
];
const allSources = files.map((file) => file.source).join("\n");
const pageHead = page.slice(0, page.indexOf("export function TransactionHistoryPage"));
const component = (name) => components.find((file) => file.name === name)?.source ?? "";

const RAW_PALETTE =
  /\b(?:bg|text|border|from|to|via|ring|fill|stroke|divide|shadow|placeholder)-(?:slate|gray|zinc|neutral|stone|indigo|blue|violet|purple|sky|cyan|teal|emerald|green|red|rose|orange|amber|yellow)-\d{2,3}\b/g;

test("Riwayat: mockup lama diganti, nama ekspor untuk route tetap", () => {
  assert.match(page, /export function TransactionHistoryPage\(/);
  assert.doesNotMatch(allSources, /["`]txn\.|setTimeout|toast\.|window\.print|exportToCSV/);
  assert.doesNotMatch(allSources, /from "@\/app\/lib\/(?:buttons|forms|data|feedback)"/, "token lama");
  assert.doesNotMatch(read("src/app/i18n.tsx"), /"txn\./, "teks mockup lama ikut dihapus");
});

test("Riwayat: bagian tanpa API disembunyikan dan dicatat di atas halaman", () => {
  // Barang, kembalian, dan cetak ulang struk sudah punya API sejak T2-16 dan T2-17.
  for (const missing of ["Antrian"]) {
    assert.ok(pageHead.includes(missing), `the page note must mention "${missing}"`);
  }
  assert.doesNotMatch(components.map((file) => file.source).join("\n"), /riwayat\.[a-z_.]*queue/);
});

test("Riwayat: rincian barang dan cetak ulang struk memakai jawaban server", () => {
  const detail = component("RiwayatDetail.tsx");
  assert.match(detail, /detailLines\(detail\)/);
  assert.match(detail, /cashLine\(row\)/);
  assert.match(detail, /disabled=\{detail == null\}/, "struk hanya dicetak dari rincian yang sudah dimuat");
  assert.match(detail, /"riwayat\.panel\.print_blocked"/, "jendela cetak yang diblokir diberi tahu");
  assert.match(page, /completedSaleFromDetail\(/);
  assert.match(page, /printReceipt\(\s*receiptHtml\(/, "struk yang sama dengan layar sukses bayar");
  assert.match(read("src/app/components/pos/PaymentModal.tsx"), /printReceipt\(/);
});

test("Riwayat: saringan, jumlah, dan halaman dihitung server", () => {
  assert.match(hook, /transactionService\.fetchHistory\(query\)/);
  for (const param of ["tab: filter.tab", "store_nbr: filter.storeNbr", "cashier_id: filter.cashierId", "offset:"]) {
    assert.ok(hook.includes(param), `the server must receive ${param}`);
  }
  // Kasir hanya melihat miliknya: server yang memaksa, layar hanya menyembunyikan pilihan.
  assert.match(page, /hasRole\(ROLE_SETS\.adminOwner, role\)/);
  // Jawaban satu akun tidak boleh dipakai akun lain di browser yang sama.
  for (const kind of ["list", "detail", "shift"]) {
    assert.match(hook, new RegExp(`queryKey: \\["riwayat", "${kind}", selfId`));
  }
  for (const { name, source } of files) {
    assert.doesNotMatch(source, /["'`]\/api\/|https?:\/\//, `${name} must call the backend through the clients`);
  }
});

test("Riwayat: tombol Transaksi shift ini membuka Riwayat yang disaring ke shift itu", () => {
  assert.match(page, /shiftIdFrom\(useSearchParams\(\)\.get\("shift"\)\)/);
  assert.match(page, /<Suspense/);
  assert.match(page, /onLeaveShift=\{shiftId \? /);
  const cash = read("src/app/components/pages/CashManagementPage.tsx");
  assert.match(cash, /salesHref=\{!demo && selectedRow \? `\/riwayat-transaksi\?shift=\$\{selectedRow\.id\}` : null\}/);
  assert.match(read("src/app/components/shift-kas/ShiftDetail.tsx"), /<Link href=\{salesHref\}/);
});

test("Riwayat: kasir boleh membuka halaman, dan Beranda kasir tidak meminta semua transaksi", () => {
  const routes = read("src/app/routes.tsx");
  const entry = routes.slice(routes.indexOf('id: "transactions"'));
  assert.match(entry.slice(0, entry.indexOf("},")), /allowedRoles: ROLE_SETS\.operational/);
  // `GET /transactions/` menjawab 403 untuk kasir.
  assert.match(
    read("src/app/components/pages/DashboardPage.tsx"),
    /transactions: hasRole\(ROLE_SETS\.adminOwner, role\)/,
  );
});

test("Riwayat: data contoh hanya di mode demo", () => {
  const demoImports = [...hook.matchAll(/import\("@\/app\/demo\/transactions"\)/g)];
  assert.equal(demoImports.length, 2);
  for (const { index } of demoImports) {
    const before = hook.slice(hook.lastIndexOf("async function", index), index);
    assert.match(before, /if \(!isDemoDataEnabled\(\)\) return transactionService\./, "di balik penjaga demo");
  }
  for (const { name, source } of files.filter((file) => file.name !== "useRiwayatData.ts")) {
    assert.doesNotMatch(source, /@\/app\/demo\//, `${name} must not import demo data`);
  }
});

test("Riwayat: token Ritma, tanpa warna mentah, label, atau ukuran huruf karangan", () => {
  for (const { name, source } of files) {
    assert.deepEqual([...new Set(source.match(RAW_PALETTE) ?? [])], [], `${name} uses a raw palette class`);
    assert.doesNotMatch(source, /#[0-9a-fA-F]{6}\b/, `${name} hardcodes a hex color`);
    assert.doesNotMatch(source, /aria-label="[^"]+"/, `${name} hardcodes an aria-label`);
    assert.doesNotMatch(source, /text-\[\d+px\]/, `${name} uses an arbitrary font size`);
  }
});

test("Riwayat: semua teks ada dalam bahasa Indonesia dan Inggris", () => {
  const i18n = read("src/app/i18n.tsx");
  const enStart = i18n.indexOf("\n  EN: {");
  assert.ok(enStart > 0, "EN block not found");
  const keysIn = (block) => new Set([...block.matchAll(/"(riwayat\.[^"]+)":/g)].map((match) => match[1]));
  const idKeys = keysIn(i18n.slice(0, enStart));
  const enKeys = keysIn(i18n.slice(enStart));
  const used = new Set();
  for (const { source } of files) {
    for (const match of source.matchAll(/["`](riwayat\.[a-z_.]+)["`]/g)) used.add(match[1]);
  }
  for (const tab of ["all", "cash", "qris", "discount", "refund"]) used.add(`riwayat.tab.${tab}`);
  for (const tab of ["cash", "qris", "discount", "refund"]) used.add(`riwayat.empty.tab_${tab}`);

  assert.ok(used.size > 30, "expected the components to use riwayat.* keys");
  for (const key of used) {
    assert.ok(idKeys.has(key), `missing ID key ${key}`);
    assert.ok(enKeys.has(key), `missing EN key ${key}`);
  }
  assert.deepEqual([...idKeys].sort(), [...enKeys].sort());
  assert.deepEqual([...idKeys].filter((key) => !used.has(key)), [], "tidak ada teks yang tidak dipakai");
});

test("Riwayat di HP dan tablet: daftar di bawah 768 px, lembar dari bawah, target 44 px", () => {
  assert.match(page, /<div className="hidden md:block">\s*<RiwayatTable/);
  assert.match(page, /<div className="md:hidden">\s*<RiwayatList/);
  assert.match(page, /useBreakpoint\("xl"\)/);
  assert.match(page, /compact=\{!docked \|\| panelOpen\}/);
  const panel = component("RiwayatPanel.tsx");
  assert.match(panel, /MODAL\.maxHeight\.md/);
  assert.match(panel, /Dialog\.Root/);
  const toolbar = component("RiwayatToolbar.tsx");
  assert.match(toolbar, /role="tablist"/);
  assert.match(toolbar, /<select[^>]*\bid="branch-filter"/);
  assert.match(toolbar, /<select[^>]*\bid="cashier-filter"/);
  assert.match(toolbar, /type="date"/);
  assert.match(read("src/app/lib/riwayat-ui.ts"), /\.\.\.SHIFT_KAS/, "kerangka sama dengan Shift & kas");
  assert.doesNotMatch(allSources, /onMouseEnter|onMouseOver|:hover/);
});

test("daftar HP menulis metode bayar utuh: baris keterangan boleh turun, tidak dipotong", () => {
  const source = read("src/app/lib/riwayat-ui.ts").match(/listMeta:\s*"([^"]+)"/)?.[1];
  assert.ok(source, "riwayat-ui.ts punya listMeta sendiri");
  assert.doesNotMatch(source, /truncate|line-clamp/);
});
