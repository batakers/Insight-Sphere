import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

// Pengguna (SPEC 7 Tahap 2, "Manajemen Pengguna"): halaman Ritma di atas data
// asli. Aturannya sendiri diuji di pengguna-view.test.mjs.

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

test("Pengguna: undangan lewat client auth dan proxy Next", () => {
  const client = read("src/app/lib/auth-client.ts");
  assert.match(client, /export function fetchInvitations\(/);
  assert.match(client, /export async function revokeInvitation\(inviteId: string\)/);
  assert.match(client, /export function createPinResetLink\(userId: string\)/);
  const hook = read("src/app/hooks/usePenggunaData.ts");
  assert.match(hook, /fetchInvitations\(/);
  assert.match(hook, /invalidateQueries\(\{ queryKey: PENGGUNA_INVITES_KEY \}\)/);

  const list = read("app/api/auth/invitations/route.ts");
  assert.match(list, /export async function GET/);
  const revoke = read("app/api/auth/invitations/[id]/route.ts");
  assert.match(revoke, /export async function DELETE/);
  assert.match(revoke, /UUID_PATTERN\.test\(id\)/);
  assert.match(revoke, /status: 204/, "jawaban 204 tidak boleh berisi badan");
  const reset = read("app/api/auth/users/[id]/reset-pin-link/route.ts");
  assert.match(reset, /export async function POST/);
  assert.match(reset, /UUID_PATTERN\.test\(id\)/);
});

test("Pengguna: tautan bisa disalin atau dibuka di WhatsApp, dan pesannya jujur", () => {
  const share = component("ShareLink.tsx");
  assert.match(share, /buildShareUrl\("whatsapp"/);
  assert.match(share, /rel="noopener noreferrer"/);
  assert.match(share, /navigator\.clipboard\.writeText/);
  assert.match(share, /pengguna\.share\.copy_failed/, "gagal menyalin tidak boleh ditulis tersalin");
  for (const name of ["InviteDetail.tsx", "UserDetail.tsx"]) assert.match(component(name), /<ShareLink/);
  // Membatalkan undangan lewat konfirmasi.
  assert.match(component("InviteDetail.tsx"), /"pengguna\.invite\.cancel_confirm"/);
});

test("Pengguna: kolom Terakhir masuk dan tanda terkunci", () => {
  const table = component("UserTable.tsx");
  assert.match(table, /pengguna\.table\.last_login/);
  assert.match(table, /row\.locked/);
  assert.match(component("UserList.tsx"), /rowStatus\(t, row\)/);
});

test("Pengguna: tombol undang tidak tampil di mode demo", () => {
  assert.match(page, /onInvite=\{demo \? null :/);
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
  for (const tab of ["all", "active", "invited", "inactive"]) used.add(`pengguna.tab.${tab}`);
  for (const code of [
    "self_role",
    "self_deactivate",
    "branch_required",
    "branch_invalid",
    "email_taken",
    "invite_gone",
    "has_email",
    "inactive",
    "not_staff",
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

test("halaman PIN baru tidak menyebut email: tautannya bisa datang dari admin", () => {
  const lines = read("src/app/i18n.tsx").match(/"auth\.newpin\.subtitle": "[^"]+"/g) ?? [];
  assert.equal(lines.length, 2);
  for (const line of lines) assert.doesNotMatch(line, /email/i);
});

test("kotak pilihan bisa ditekan setinggi bingkainya, bukan hanya di teksnya", () => {
  const select = read("src/app/lib/pengguna-ui.ts").match(/"min-w-0 flex-1 [^"]*appearance-none[^"]*"/)?.[0] ?? "";
  assert.match(select, /self-stretch/);
  assert.match(read("src/app/components/ui/native-select.tsx"), /-mr-8 min-h-11 [^"]*appearance-none/);
});

test("kotak konfirmasi selalu terlihat utuh di lembar ponsel dan membawa fokus", () => {
  const box = component("ConfirmBox.tsx");
  assert.match(box, /scrollIntoView\(\{ block: "nearest" \}\)/);
  assert.match(box, /focus\(\{ preventScroll: true \}\)/);
  for (const name of ["InviteDetail.tsx", "UserDetail.tsx"]) assert.match(component(name), /<ConfirmBox/, name);
});
