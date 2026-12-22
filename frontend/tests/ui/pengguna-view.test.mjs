import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

// Pengguna (SPEC 7 Tahap 2, "Manajemen Pengguna"): aturan halaman diuji lewat
// helper murni yang juga dipakai halaman, terhadap data tetap dengan jawaban
// yang dihitung tangan.

const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");

const { ROLE_SETS, ROLE_CODES, USER_ROLE_VALUES } = await import("../../src/app/domain/constants.ts");
const navMenu = await import("../../src/app/lib/nav-menu.ts");
const view = await import("../../src/app/lib/pengguna-view.ts");
const {
  ALL_BRANCH_ROLES,
  DEFAULT_PENGGUNA_FILTER,
  PENGGUNA_RULES,
  ROLE_ORDER,
  branchCell,
  branchNameMap,
  branchOptions,
  buildUserRows,
  classifyUserError,
  editChanges,
  editFormErrors,
  editFormFrom,
  editBranchOptions,
  filterUsers,
  isFiltered,
  isListTruncated,
  needsBranch,
  openablePages,
  pageOf,
  penggunaEmptyKind,
  penggunaScreen,
  summarize,
  tabCounts,
  userActions,
} = view;

/* ---------------------------------------------------------------------------
 * Data tetap: 5 cabang (1 nonaktif) dan 10 akun (8 aktif, 2 nonaktif).
 * -------------------------------------------------------------------------*/

const BRANCHES = [
  { store_nbr: 1, name: "Cempaka Putih", is_active: true },
  { store_nbr: 2, name: "Rawamangun", is_active: true },
  { store_nbr: 4, name: "Kelapa Gading", is_active: true },
  { store_nbr: 6, name: "Bekasi Timur", is_active: true },
  { store_nbr: 9, name: "Matraman", is_active: false },
];

function user(id, username, full_name, role, store_nbr, is_active = true, extra = {}) {
  return {
    id,
    username,
    full_name,
    role,
    store_nbr,
    email: null,
    phone: null,
    position: null,
    avatar_url: null,
    is_active,
    two_factor_enabled: false,
    ...extra,
  };
}

// Urutan dari API: terbaru dulu (created_at desc), sengaja acak di sini.
const USERS = [
  user("u-joko", "joko", "Joko Susilo", "cashier", 6, false),
  user("u-ayu", "ayu", "Ayu Rahmawati", "cashier", 1, true, { email: "ayu@example.test", phone: "0812 3456 7890" }),
  user("u-hadi", "hadi", "Hadi Gunawan", "inventory_manager", 2),
  user("u-lina", "lina", null, "cashier", 9),
  user("u-raka", "raka", "Raka Pratama", "admin", null, true, { two_factor_enabled: true }),
  user("u-tono", "tono", "Tono", "cashier", 77, false),
  user("u-dimas", "dimas", "Dimas Prasetyo", "cashier", 2),
  user("u-sari", "sari", "Sari Wulandari", "owner", null),
  user("u-budi", "budi", "Budi", "cashier", null),
  user("u-dedi", "dedi", "  Dedi Saputra  ", "inventory_manager", 4),
];

const names = branchNameMap(BRANCHES);
const rows = buildUserRows(USERS, names);
const byId = (id) => rows.find((row) => row.id === id);
const nameList = (list) => list.map((row) => row.name);

/** routes.tsx is TSX, so read its route table from the source (as ritma-shell does). */
function routesFromSource() {
  const source = read("src/app/routes.tsx");
  const start = source.indexOf("export const routes = [");
  const end = source.indexOf("] as const;", start);
  const table = source.slice(start, end);
  return [...table.matchAll(/\{\s*id:\s*"([^"]+)",([\s\S]*?)\n\s*\},/g)].map(([, id, body]) => {
    const path = body.match(/path:\s*"([^"]+)"/)?.[1];
    const roleSet = body.match(/allowedRoles:\s*ROLE_SETS\.(\w+)/)?.[1];
    return { id, path, allowedRoles: ROLE_SETS[roleSet] };
  });
}
const routes = routesFromSource();

/* ---------------------------------------------------------------------------
 * Aturan peran tetap satu sumber
 * -------------------------------------------------------------------------*/

test("Pengguna memakai aturan peran dari domain/constants", () => {
  assert.deepEqual([...ALL_BRANCH_ROLES], [...ROLE_SETS.adminOwner]);
  assert.deepEqual([...ROLE_ORDER], [...USER_ROLE_VALUES]);
  assert.equal(needsBranch(ROLE_CODES.cashier), true);
  assert.equal(needsBranch(ROLE_CODES.inventoryManager), true);
  assert.equal(needsBranch(ROLE_CODES.admin), false);
  assert.equal(needsBranch(ROLE_CODES.owner), false);
});

/* ---------------------------------------------------------------------------
 * Baris, nama cabang, urutan
 * -------------------------------------------------------------------------*/

test("nama cabang dari daftar cabang; admin dan pemilik 'Semua cabang'", () => {
  assert.equal(names.get(1), "Cempaka Putih");
  assert.equal(names.get(9), "Matraman", "cabang nonaktif tetap punya nama");

  assert.deepEqual(branchCell({ role: "admin", store_nbr: null }, names), { kind: "all" });
  assert.deepEqual(branchCell({ role: "owner", store_nbr: 3 }, names), { kind: "all" }, "pemilik melihat semua cabang");
  assert.deepEqual(branchCell({ role: "cashier", store_nbr: 2 }, names), { kind: "branch", storeNbr: 2, name: "Rawamangun" });
  assert.deepEqual(branchCell({ role: "cashier", store_nbr: 77 }, names), { kind: "branch", storeNbr: 77, name: null });
  assert.deepEqual(branchCell({ role: "inventory_manager", store_nbr: null }, names), { kind: "unset" });
  // Tanpa daftar cabang (gagal dimuat) nomor tetap ada, nama null.
  assert.deepEqual(branchCell({ role: "cashier", store_nbr: 1 }, new Map()), { kind: "branch", storeNbr: 1, name: null });
});

test("baris: nama dari full_name (dirapikan) atau username, huruf depan, status, 2FA", () => {
  const dedi = byId("u-dedi");
  assert.equal(dedi.name, "Dedi Saputra");
  assert.equal(dedi.initial, "D");
  const lina = byId("u-lina");
  assert.equal(lina.name, "lina");
  assert.equal(lina.hasFullName, false);
  assert.equal(lina.initial, "L");
  assert.deepEqual(lina.branch, { kind: "branch", storeNbr: 9, name: "Matraman" });
  assert.equal(byId("u-raka").twoFactor, true);
  assert.equal(byId("u-joko").active, false);
  assert.equal(byId("u-ayu").email, "ayu@example.test");
  assert.equal(byId("u-sari").email, null);
});

test("urutan: aktif dulu, lalu admin, pemilik, manajer stok, kasir, lalu nama", () => {
  assert.deepEqual(nameList(rows), [
    "Raka Pratama",
    "Sari Wulandari",
    "Dedi Saputra",
    "Hadi Gunawan",
    "Ayu Rahmawati",
    "Budi",
    "Dimas Prasetyo",
    "lina",
    "Joko Susilo",
    "Tono",
  ]);
});

/* ---------------------------------------------------------------------------
 * Tab, filter, halaman
 * -------------------------------------------------------------------------*/

test("jumlah per tab: Semua, Aktif, Nonaktif", () => {
  assert.deepEqual(tabCounts(rows), { all: 10, active: 8, inactive: 2 });
  assert.deepEqual(tabCounts([]), { all: 0, active: 0, inactive: 0 });
});

test("tab dan filter: cari nama atau username, peran, cabang", () => {
  const f = (patch) => filterUsers(rows, { ...DEFAULT_PENGGUNA_FILTER, ...patch });

  assert.equal(f({}).length, 10);
  assert.deepEqual(nameList(f({ tab: "inactive" })), ["Joko Susilo", "Tono"]);
  assert.equal(f({ tab: "active" }).length, 8);

  assert.deepEqual(nameList(f({ query: "pra" })), ["Raka Pratama", "Dimas Prasetyo"]);
  assert.deepEqual(nameList(f({ query: "  DEDI " })), ["Dedi Saputra"], "tanpa beda huruf besar, spasi dibuang");
  assert.deepEqual(nameList(f({ query: "@lin" })), ["lina"], "@ di depan username boleh");
  assert.deepEqual(nameList(f({ query: "hadi" })), ["Hadi Gunawan"]);
  assert.deepEqual(f({ query: "zzz" }), []);

  assert.deepEqual(nameList(f({ tab: "active", role: "cashier" })), ["Ayu Rahmawati", "Budi", "Dimas Prasetyo", "lina"]);
  assert.deepEqual(nameList(f({ storeNbr: 2 })), ["Hadi Gunawan", "Dimas Prasetyo"]);
  assert.deepEqual(nameList(f({ storeNbr: 2, role: "cashier" })), ["Dimas Prasetyo"]);
  assert.deepEqual(f({ storeNbr: 2, tab: "inactive" }), []);
});

test("filter aktif: cari, peran, atau cabang (tab bukan filter)", () => {
  assert.equal(isFiltered(DEFAULT_PENGGUNA_FILTER), false);
  assert.equal(isFiltered({ ...DEFAULT_PENGGUNA_FILTER, tab: "inactive" }), false);
  assert.equal(isFiltered({ ...DEFAULT_PENGGUNA_FILTER, query: "  " }), false);
  assert.equal(isFiltered({ ...DEFAULT_PENGGUNA_FILTER, query: "a" }), true);
  assert.equal(isFiltered({ ...DEFAULT_PENGGUNA_FILTER, role: "owner" }), true);
  assert.equal(isFiltered({ ...DEFAULT_PENGGUNA_FILTER, storeNbr: 1 }), true);
});

test("pilihan Cabang: cabang yang dipakai akun, urut nomor", () => {
  assert.deepEqual(branchOptions(rows), [
    { storeNbr: 1, name: "Cempaka Putih" },
    { storeNbr: 2, name: "Rawamangun" },
    { storeNbr: 4, name: "Kelapa Gading" },
    { storeNbr: 6, name: "Bekasi Timur" },
    { storeNbr: 9, name: "Matraman" },
    { storeNbr: 77, name: null },
  ]);
});

test("halaman berisi 8 akun, seperti papan", () => {
  assert.equal(PENGGUNA_RULES.pageSize, 8);
  const first = pageOf(rows, 1);
  assert.deepEqual(
    { page: first.page, pageCount: first.pageCount, from: first.from, to: first.to, total: first.total },
    { page: 1, pageCount: 2, from: 1, to: 8, total: 10 },
  );
  assert.equal(first.items.length, 8);
  const second = pageOf(rows, 2);
  assert.deepEqual(nameList(second.items), ["Joko Susilo", "Tono"]);
  assert.deepEqual([second.from, second.to], [9, 10]);
  assert.equal(pageOf(rows, 9).page, 2, "halaman di luar batas dijepit");
  assert.equal(pageOf(rows, 0).page, 1);
  const empty = pageOf([], 1);
  assert.deepEqual([empty.page, empty.pageCount, empty.from, empty.to, empty.total], [1, 1, 0, 0, 0]);
});

test("daftar diambil sekaligus dengan batas besar, dan ditandai kalau mungkin terpotong", () => {
  assert.equal(PENGGUNA_RULES.fetchLimit, 500, "batas tertinggi GET /auth/users (le=500)");
  assert.equal(isListTruncated(499), false);
  assert.equal(isListTruncated(500), true);
});

/* ---------------------------------------------------------------------------
 * Ringkasan dan keadaan layar
 * -------------------------------------------------------------------------*/

test("baris ringkasan: akun aktif, lalu manajer stok dan kasir yang aktif", () => {
  assert.deepEqual(summarize(rows), {
    active: 8,
    roles: [
      { role: "inventory_manager", count: 2 },
      { role: "cashier", count: 4 },
    ],
  });
  // Peran tanpa akun aktif tidak ditulis "0 manajer stok".
  assert.deepEqual(summarize(rows.filter((row) => row.role !== "inventory_manager")), {
    active: 6,
    roles: [{ role: "cashier", count: 4 }],
  });
  assert.deepEqual(summarize([]), { active: 0, roles: [] });
});

test("keadaan kosong: belum ada akun, filter tanpa hasil, tab kosong", () => {
  const filter = DEFAULT_PENGGUNA_FILTER;
  assert.equal(penggunaEmptyKind([], filter, 0), "store");
  assert.equal(penggunaEmptyKind(rows, filter, 10), null);
  assert.equal(penggunaEmptyKind(rows, { ...filter, query: "zzz" }, 0), "filter");
  const onlyActive = rows.filter((row) => row.active);
  assert.equal(penggunaEmptyKind(onlyActive, { ...filter, tab: "inactive" }, 0), "tab");
});

test("layar: memuat, gagal tanpa data, atau data (data lama tetap tampil saat gagal)", () => {
  assert.equal(penggunaScreen({ hasData: false, isLoading: true, isError: false }), "loading");
  assert.equal(penggunaScreen({ hasData: false, isLoading: false, isError: true }), "error");
  assert.equal(penggunaScreen({ hasData: true, isLoading: false, isError: true }), "data");
  assert.equal(penggunaScreen({ hasData: true, isLoading: false, isError: false }), "data");
});

/* ---------------------------------------------------------------------------
 * Halaman yang bisa dibuka, dari routes.tsx lewat nav-menu
 * -------------------------------------------------------------------------*/

test("halaman yang bisa dibuka tiap peran diambil dari routes.tsx, ditambah Profil", () => {
  const pages = (role) => openablePages(navMenu.buildNavMenu(routes, role), navMenu.NAV_PROFILE);
  const ids = (role) => pages(role).map((page) => page.id);

  assert.deepEqual(ids(ROLE_CODES.cashier), ["dashboard", "kasir", "transactions", "cash_management", "settings", "profile"]);
  assert.deepEqual(ids(ROLE_CODES.inventoryManager), [
    "dashboard",
    "inventory",
    "stock_movement",
    "predictions",
    "reports",
    "settings",
    "profile",
  ]);
  assert.ok(!ids(ROLE_CODES.owner).includes("user_management"), "pemilik tidak membuka Pengguna");
  assert.ok(!ids(ROLE_CODES.owner).includes("mlops"));
  assert.ok(ids(ROLE_CODES.admin).includes("user_management"));
  // Label dari menu (menu.*), bukan teks yang ditulis di halaman.
  assert.deepEqual(
    pages(ROLE_CODES.cashier).map((page) => page.labelKey),
    ["menu.home", "menu.kasir", "menu.transactions", "menu.cash", "menu.settings", "menu.profile"],
  );
});

/* ---------------------------------------------------------------------------
 * Aksi dan baris sendiri
 * -------------------------------------------------------------------------*/

test("baris sendiri: peran tidak bisa diubah dan akun tidak bisa dinonaktifkan", () => {
  assert.deepEqual(userActions(byId("u-raka"), "u-raka"), {
    isSelf: true,
    canEdit: true,
    canChangeRole: false,
    canDeactivate: false,
    canReactivate: false,
    canUnlock: true,
  });
  assert.deepEqual(userActions(byId("u-ayu"), "u-raka"), {
    isSelf: false,
    canEdit: true,
    canChangeRole: true,
    canDeactivate: true,
    canReactivate: false,
    canUnlock: true,
  });
  // Akun nonaktif: hanya Ubah dan Aktifkan kembali (tidak bisa masuk, jadi tidak ada kunci).
  assert.deepEqual(userActions(byId("u-joko"), "u-raka"), {
    isSelf: false,
    canEdit: true,
    canChangeRole: true,
    canDeactivate: false,
    canReactivate: true,
    canUnlock: false,
  });
  // Tanpa akun yang masuk (belum termuat) semua aksi berbahaya tertutup.
  assert.equal(userActions(byId("u-ayu"), null).canDeactivate, false);
  assert.equal(userActions(byId("u-ayu"), null).canChangeRole, false);
});

/* ---------------------------------------------------------------------------
 * Form Ubah
 * -------------------------------------------------------------------------*/

test("form Ubah diisi dari akun; hanya yang berubah yang dikirim", () => {
  const ayu = byId("u-ayu");
  const form = editFormFrom(ayu);
  assert.deepEqual(form, {
    fullName: "Ayu Rahmawati",
    role: "cashier",
    storeNbr: 1,
    email: "ayu@example.test",
    phone: "0812 3456 7890",
  });
  assert.deepEqual(editChanges(ayu, form, false), {});
  assert.deepEqual(editChanges(ayu, { ...form, fullName: "  Ayu R.  " }, false), { full_name: "Ayu R." });
  assert.deepEqual(editChanges(ayu, { ...form, phone: "  " }, false), { phone: null });
  assert.deepEqual(editChanges(ayu, { ...form, email: "AYU@example.test" }, false), {}, "beda huruf besar saja bukan perubahan");
  assert.deepEqual(editChanges(ayu, { ...form, email: "" }, false), { email: null });
  assert.deepEqual(editChanges(ayu, { ...form, storeNbr: 2 }, false), { store_nbr: 2 });
  assert.deepEqual(editFormFrom(byId("u-lina")).fullName, "", "tanpa nama lengkap, isian kosong");
});

test("form Ubah: admin dan pemilik tanpa cabang, kasir dan manajer stok wajib cabang", () => {
  const ayu = byId("u-ayu");
  const sari = byId("u-sari");
  // Kasir jadi admin: cabang dikosongkan.
  assert.deepEqual(editChanges(ayu, { ...editFormFrom(ayu), role: "admin" }, false), { role: "admin", store_nbr: null });
  // Pemilik jadi kasir: cabang ikut dikirim.
  assert.deepEqual(editChanges(sari, { ...editFormFrom(sari), role: "cashier", storeNbr: 2 }, false), {
    role: "cashier",
    store_nbr: 2,
  });
  // Pemilik jadi kasir tanpa cabang: ditolak sebelum dikirim.
  assert.deepEqual(editFormErrors({ ...editFormFrom(sari), role: "cashier", storeNbr: null }), { storeNbr: "required" });
  assert.deepEqual(editFormErrors(editFormFrom(sari)), {});
  // Kasir tanpa cabang (data lama) juga diminta memilih cabang.
  assert.deepEqual(editFormErrors(editFormFrom(byId("u-budi"))), { storeNbr: "required" });
});

test("form Ubah: peran akun sendiri tidak pernah dikirim", () => {
  const raka = byId("u-raka");
  assert.deepEqual(editChanges(raka, { ...editFormFrom(raka), role: "cashier", storeNbr: 1 }, true), {});
  assert.deepEqual(editChanges(raka, { ...editFormFrom(raka), fullName: "Raka P." }, true), { full_name: "Raka P." });
});

test("form Ubah: nama wajib, email dan nomor HP dicek dulu", () => {
  const base = editFormFrom(byId("u-ayu"));
  assert.deepEqual(editFormErrors({ ...base, fullName: "   " }), { fullName: "required" });
  assert.deepEqual(editFormErrors({ ...base, fullName: "x".repeat(101) }), { fullName: "too_long" });
  assert.deepEqual(editFormErrors({ ...base, email: "bukan-email" }), { email: "invalid" });
  assert.deepEqual(editFormErrors({ ...base, phone: "12ab" }), { phone: "invalid" });
  assert.deepEqual(editFormErrors({ ...base, email: "", phone: "" }), {});
});

test("pilihan cabang di form: cabang aktif, ditambah cabang akun itu kalau sudah nonaktif", () => {
  assert.deepEqual(editBranchOptions(BRANCHES, 1), [
    { storeNbr: 1, name: "Cempaka Putih", inactive: false },
    { storeNbr: 2, name: "Rawamangun", inactive: false },
    { storeNbr: 4, name: "Kelapa Gading", inactive: false },
    { storeNbr: 6, name: "Bekasi Timur", inactive: false },
  ]);
  assert.deepEqual(editBranchOptions(BRANCHES, 9).at(-1), { storeNbr: 9, name: "Matraman", inactive: true });
  assert.deepEqual(editBranchOptions(BRANCHES, 77).at(-1), { storeNbr: 77, name: null, inactive: true });
  assert.equal(editBranchOptions(BRANCHES, null).length, 4);
});

/* ---------------------------------------------------------------------------
 * Pesan error server
 * -------------------------------------------------------------------------*/

test("error server dipetakan ke kalimat sendiri, bukan teks mentah backend", () => {
  const c = (status, detail) => classifyUserError({ status, detail });
  assert.equal(c(400, "Cannot change your own role — ask another admin/owner to do it."), "self_role");
  assert.equal(c(400, "Cannot deactivate your own account."), "self_deactivate");
  assert.equal(c(400, "Cannot delete your own account."), "self_deactivate");
  assert.equal(c(400, "Role 'cashier' requires store_nbr to be set."), "branch_required");
  assert.equal(
    c(400, { code: "CABANG_TIDAK_VALID", message: "Branch 9 not found or inactive.", store_nbr: 9 }),
    "branch_invalid",
  );
  assert.equal(c(409, "Email already registered to another user."), "email_taken");
  assert.equal(c(422, [{ loc: ["body", "role"], msg: "Input should be ..." }]), "invalid_input");
  assert.equal(c(404, "User not found"), "not_found");
  assert.equal(c(403, "Requires owner or admin privileges"), "forbidden");
  assert.equal(c(401, "Not authenticated"), "session");
  assert.equal(c(0, undefined), "network");
  assert.equal(c(503, "Tidak dapat menghubungi server"), "network");
  assert.equal(c(500, "boom"), "server");
  assert.equal(c(400, "something else"), "server");
});
