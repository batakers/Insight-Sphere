import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

// Pengguna (SPEC 7 Tahap 2, "Manajemen Pengguna"): halaman Ritma di atas data
// asli. Fitur yang belum punya API (undangan, waktu terakhir masuk, tanda
// terkunci) disembunyikan (4.10). Aturannya sendiri diuji di
// pengguna-view.test.mjs.

const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");

const PAGE = "src/app/components/pages/UserManagementPage.tsx";
const page = read(PAGE);
const componentDir = "src/app/components/pengguna";
const components = readdirSync(join(root, componentDir))
  .filter((name) => name.endsWith(".tsx"))
  .map((name) => ({ name, source: read(`${componentDir}/${name}`) }));
const files = [
  { name: "UserManagementPage.tsx", source: page },
  ...components,
  { name: "pengguna-ui.ts", source: read("src/app/lib/pengguna-ui.ts") },
  { name: "pengguna-view.ts", source: read("src/app/lib/pengguna-view.ts") },
  { name: "usePenggunaData.ts", source: read("src/app/hooks/usePenggunaData.ts") },
];
const allSources = files.map((file) => file.source).join("\n");
// The page starts with a note on what waits for the backend; the checks for
// hidden features read the code after it.
const pageHead = page.slice(0, page.indexOf("export function UserManagementPage"));
const codeSources = allSources.replace(pageHead, "");
const component = (name) => components.find((file) => file.name === name)?.source ?? "";

// Kelas warna Tailwind mentah dari palet lama (sama dengan sisa-desain-lama.test.mjs).
const RAW_PALETTE =
  /\b(?:bg|text|border|from|to|via|ring|fill|stroke|divide|shadow|placeholder)-(?:slate|gray|zinc|neutral|stone|indigo|blue|violet|purple|sky|cyan|teal|emerald|green|red|rose|orange|amber|yellow)-\d{2,3}\b/g;

test("Pengguna: halaman lama diganti, nama ekspor untuk route tetap", () => {
  assert.match(page, /export function UserManagementPage\(/);
  assert.match(read("app/manajemen-pengguna/page.tsx"), /import \{ UserManagementPage \} from "@\/app\/components\/pages\/UserManagementPage"/);
  // Modal tambah pengguna lokal (tanpa server) dan kartu statistik lama hilang.
  assert.doesNotMatch(allSources, /createLocalUserId|setUsers\(\(prev\)|um\.stats\.|um\.btn\.add/);
  assert.doesNotMatch(allSources, /from "@\/app\/lib\/(?:buttons|forms|data)"/, "token lama (SPEC 1R, sisa desain lama)");
});

test("Pengguna: fitur tanpa API disembunyikan dan dicatat di atas halaman", () => {
  // Tab Undangan, tombol Undang pegawai, panel undangan.
  assert.doesNotMatch(codeSources, /inviteUser|invite-user|pengguna\.(?:tab\.invites|invite)/);
  // Kolom Terakhir masuk dan tanda terkunci.
  assert.doesNotMatch(codeSources, /last_login|lastLogin|pengguna\.(?:table\.last_login|locked)/);
  assert.match(pageHead, /last_login_at/);
  assert.match(pageHead, /PR 4/);
});

test("Pengguna: data lewat client auth dan cabang, tanpa URL backend di komponen", () => {
  const hook = read("src/app/hooks/usePenggunaData.ts");
  assert.match(hook, /fetchUsers\(\{ limit: PENGGUNA_RULES\.fetchLimit \}\)/);
  assert.match(hook, /fetchBranches\(/);
  assert.match(hook, /invalidateQueries\(\{ queryKey: PENGGUNA_USERS_KEY \}\)/, "daftar dimuat ulang setelah perubahan");
  for (const { name, source } of files) {
    assert.doesNotMatch(source, /["'`]\/api\/|https?:\/\//, `${name} must call the backend through the clients`);
  }

  const client = read("src/app/lib/auth-client.ts");
  assert.match(client, /export function unlockUserLogin\(userId: string\)/);
  assert.match(client, /\/api\/auth\/users\/\$\{encodeURIComponent\(userId\)\}\/unlock-login/);
  const route = "app/api/auth/users/[id]/unlock-login/route.ts";
  assert.ok(existsSync(join(root, route)), "proxy buka kunci masuk");
  const routeSource = read(route);
  assert.match(routeSource, /export async function POST/);
  assert.match(routeSource, /\/auth\/users\/\$\{id\}\/unlock-login/);
  assert.match(routeSource, /backendFetch\(/, "IP browser dan rahasia proxy ikut (audit LOGIN_UNLOCK)");
  assert.match(routeSource, /UUID_PATTERN\.test\(id\)/, "id selain UUID tidak diteruskan ke backend");
});

test("Pengguna: pesan berhasil hanya setelah server menjawab, error lewat describeAuthError", () => {
  assert.doesNotMatch(allSources, /setTimeout|toast\.success/);
  const hook = read("src/app/hooks/usePenggunaData.ts");
  assert.match(hook, /describeAuthError\(/);
  assert.match(hook, /updateUser\(/);
  assert.match(hook, /deleteUser\(/);
  assert.match(hook, /unlockUserLogin\(/);
  const panel = component("UserDetail.tsx");
  assert.match(panel, /classifyUserError\(/);
  assert.match(panel, /if \(result\.ok\)/);
  // Nonaktifkan lewat langkah konfirmasi.
  assert.match(panel, /confirmingDeactivate/);
  assert.match(panel, /"pengguna\.deactivate\.confirm"/);
});

test("Pengguna: baris sendiri tanpa ubah peran dan tanpa nonaktifkan", () => {
  const panel = component("UserDetail.tsx");
  assert.match(panel, /userActions\(row, selfId\)/);
  assert.match(panel, /actions\.canChangeRole/);
  assert.match(panel, /actions\.canDeactivate/);
});

test("Pengguna: Lihat sebagai memakai Mode Cermin dengan aturan yang sama dengan menu akun", () => {
  const menu = component("ViewAsMenu.tsx");
  assert.match(menu, /switchView\(/);
  assert.match(menu, /ROLE_SETS\.mirrorTargets/);
  assert.match(menu, /actualRole === ROLE_CODES\.admin/);
  assert.match(read("src/app/i18n.tsx"), /"pengguna\.view_as\.help": "“Lihat sebagai” membuka aplikasi/);
});

test("Pengguna: halaman yang bisa dibuka diambil dari routes.tsx, bukan teks tetap", () => {
  const page2 = page + component("UserDetail.tsx");
  assert.match(page2, /buildNavMenu\(routes, /);
  assert.match(page2, /openablePages\(/);
});

test("Pengguna: data contoh hanya di mode demo", () => {
  const guard = page.indexOf("if (!isDemoDataEnabled()) return;");
  const demoImport = page.indexOf('import("@/app/demo/users")');
  assert.ok(guard >= 0 && demoImport > guard, "data contoh dimuat hanya di balik penjaga demo");
  for (const { name, source } of files.filter((file) => file.name !== "UserManagementPage.tsx")) {
    assert.doesNotMatch(source, /@\/app\/demo\//, `${name} must not import demo data`);
  }
  const demo = read("src/app/demo/users.ts");
  assert.match(demo, /export const DEMO_USERS: BackendUserListItem\[\]/);
  assert.match(demo, /export const DEMO_USER_BRANCHES/);
  assert.doesNotMatch(demo, /@(?!example\.test)[a-z0-9-]+\.[a-z]+/i, "email contoh hanya @example.test");
});

test("Pengguna: token Ritma, tanpa warna mentah, label, atau ukuran huruf karangan", () => {
  for (const { name, source } of files) {
    assert.deepEqual([...new Set(source.match(RAW_PALETTE) ?? [])], [], `${name} uses a raw palette class`);
    assert.doesNotMatch(source, /#[0-9a-fA-F]{6}\b/, `${name} hardcodes a hex color`);
    assert.doesNotMatch(source, /aria-label="[^"]+"/, `${name} hardcodes an aria-label`);
    assert.doesNotMatch(source, /text-\[\d+px\]/, `${name} uses an arbitrary font size`);
  }
});

test("Pengguna: semua teks ada dalam bahasa Indonesia dan Inggris", () => {
  const i18n = read("src/app/i18n.tsx");
  const enStart = i18n.indexOf("\n  EN: {");
  assert.ok(enStart > 0, "EN block not found");
  const keysIn = (block) => new Set([...block.matchAll(/"(pengguna\.[^"]+)":/g)].map((match) => match[1]));
  const idKeys = keysIn(i18n.slice(0, enStart));
  const enKeys = keysIn(i18n.slice(enStart));

  const used = new Set();
  for (const { source } of files) {
    for (const match of source.matchAll(/["`](pengguna\.[a-z_.]+)["`]/g)) used.add(match[1]);
  }
  // Kunci yang dibentuk dari data.
  for (const role of ["admin", "owner", "inventory_manager", "cashier"]) used.add(`pengguna.role.${role}`);
  for (const tab of ["all", "active", "inactive"]) used.add(`pengguna.tab.${tab}`);
  for (const code of [
    "self_role",
    "self_deactivate",
    "branch_required",
    "branch_invalid",
    "email_taken",
    "invalid_input",
    "not_found",
    "forbidden",
    "session",
    "network",
    "server",
  ]) {
    used.add(`pengguna.error.${code}`);
  }

  assert.ok(used.size > 40, "expected the Pengguna components to use pengguna.* keys");
  for (const key of used) {
    assert.ok(idKeys.has(key), `missing ID key ${key}`);
    assert.ok(enKeys.has(key), `missing EN key ${key}`);
  }
  assert.deepEqual([...idKeys].sort(), [...enKeys].sort());
  assert.match(i18n, /"pengguna\.role\.inventory_manager": "Manajer stok"/);
});

test("Pengguna di HP dan tablet: target 44 px, daftar di bawah 768 px, lembar dari bawah", () => {
  const ui = read("src/app/lib/pengguna-ui.ts");
  for (const token of ["outlineButton", "tab", "rowButton", "close", "search", "selectPill", "tabSelect", "listItem"]) {
    const block = ui.match(new RegExp(`\\n  ${token}:([\\s\\S]*?),\\n`))?.[1] ?? "";
    assert.match(block, /(?:min-h-11|h-11|size-11|min-h-14)/, `${token} must be at least 44 px`);
  }
  assert.match(ui, /scroller: "relative overflow-x-auto/, "tabel bergeser di dalam kartu, bukan halaman");
  assert.match(ui, /overscroll-contain/);
  assert.match(ui, /env\(safe-area-inset-bottom,0px\)/);
  assert.match(page, /<div className="hidden md:block">\s*<UserTable/);
  assert.match(page, /<div className="md:hidden">\s*<UserList/);
  assert.match(page, /useBreakpoint\("xl"\)/);
  // Tab menjadi pil pilihan di HP (papan HP Transaksi).
  const toolbar = component("PenggunaToolbar.tsx");
  assert.match(toolbar, /className=\{PENGGUNA\.tabSelect\}/);
  assert.match(toolbar, /role="tablist"/);
  // Lembar: tinggi dari MODAL.maxHeight (bukan angka karangan), dan dari kanan di tablet.
  const panel = component("PenggunaPanel.tsx");
  assert.match(panel, /MODAL\.maxHeight\.md/);
  assert.match(panel, /Dialog\.Root/);
  // Hover hanya lewat hover: Tailwind (aktif hanya di perangkat yang bisa hover).
  assert.doesNotMatch(allSources, /onMouseEnter|onMouseOver|:hover/);
  // Isian di form Ubah: keyboard yang tepat.
  const detail = component("UserDetail.tsx");
  assert.match(detail, /type="email"/);
  assert.match(detail, /type="tel"/);
  assert.match(detail, /inputMode="tel"/);
});
