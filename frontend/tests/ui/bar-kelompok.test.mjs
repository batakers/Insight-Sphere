import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

import * as navMenu from "../../src/app/lib/nav-menu.ts";

// Menu di bawah 1024 px (T10-02 dan T10-03, DESIGN 12): lima kelompok, di bawah layar
// di HP dan di sisi kiri di tablet. Tiap tombol langsung membuka halaman utamanya;
// halaman lain di kelompok itu jadi tab di atas. Menggantikan menu geser.
const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");

const route = (id, allowedRoles, layout) => ({ id, path: `/${id}`, allowedRoles, layout });
const staff = ["admin", "owner", "inventory_manager"];
const routes = [
  route("dashboard"),
  route("kasir", ["admin", "owner", "cashier"], "fullscreen"),
  route("transactions", ["admin", "owner", "cashier"]),
  route("queue"),
  route("inventory", staff),
  route("stock_movement", staff),
  route("reports", staff),
  route("branches", ["admin", "owner"]),
  route("settings"),
];
const tabsFor = (role) => navMenu.buildBarTabs(navMenu.buildNavMenu(routes, role));

test("pemilik mendapat lima kelompok, dan Pengaturan menjadi Lainnya", () => {
  assert.deepEqual(tabsFor("owner").map((tab) => [tab.id, tab.labelKey]), [
    ["home", "menu.home"],
    ["sales", "menu.group.sales"],
    ["stock", "menu.group.stock"],
    ["reports", "menu.reports"],
    ["more", "menu.group.more"],
  ]);
  assert.deepEqual(tabsFor("owner").at(-1).items.map((item) => item.id), ["branches", "settings"]);
});

test("tiap tombol langsung membuka halaman utama kelompoknya", () => {
  const opens = (role) => tabsFor(role).filter((tab) => tab.id !== "more").map((tab) => tab.items[0].id);
  assert.deepEqual(opens("owner"), ["dashboard", "transactions", "inventory", "reports"]);
  assert.deepEqual(opens("cashier"), ["dashboard", "transactions"]);
  assert.deepEqual(opens("inventory_manager"), ["dashboard", "queue", "inventory", "reports"]);
});

test("tidak ada halaman yang hilang dari bar; Kasir layar penuh punya tombol sendiri di bar atas", () => {
  for (const role of ["admin", "owner", "inventory_manager", "cashier"]) {
    const menu = navMenu.buildNavMenu(routes, role).flatMap((group) => group.items.map((item) => item.id));
    assert.deepEqual(
      tabsFor(role).flatMap((tab) => tab.items.map((item) => item.id)),
      menu.filter((id) => id !== "kasir"),
      role,
    );
  }
  assert.match(header, /canOpenKasir && \([\s\S]*?lg:hidden[\s\S]*?href="\/kasir"/);
});

test("kelompok yang isinya satu halaman memakai nama halamannya", () => {
  const sales = tabsFor("inventory_manager").find((tab) => tab.id === "sales");
  assert.deepEqual([sales.labelKey, sales.items.length], ["menu.queue", 1]);
});

test("Lainnya selalu ada, karena akun dan mode gelap ada di sana", () => {
  const menu = navMenu.buildNavMenu([route("dashboard")], "cashier");
  assert.deepEqual(navMenu.buildBarTabs(menu).at(-1), { id: "more", labelKey: "menu.group.more", items: [] });
});

test("penanda berada di kelompok halaman yang terbuka; Profil ada di Lainnya", () => {
  const tabs = tabsFor("owner");
  assert.equal(navMenu.barTabOf(tabs, "stock_movement"), "stock");
  assert.equal(navMenu.barTabOf(tabs, "dashboard"), "home");
  assert.equal(navMenu.barTabOf(tabs, navMenu.NAV_PROFILE.id), "more");
  assert.equal(navMenu.barTabOf(tabs, null), null);
});

const bar = read("src/app/components/GroupBar.tsx");
const styles = read("src/app/lib/nav.ts");
const phoneBar = styles.match(/export const GROUP_BAR = \{([\s\S]*?)\n\} as const;/)?.[1] ?? "";
const layout = read("src/app/components/Layout.tsx");
const header = read("src/app/components/Header.tsx");

test("bar memakai menu, baris, dan penanda yang sama dengan sidebar", () => {
  assert.match(bar, /buildBarTabs\(buildNavMenu\(routes, role\)\)/);
  assert.match(bar, /<NavLink\b/);
  assert.match(read("src/app/components/SidebarNav.tsx"), /<NavLink\b/);
  assert.match(bar, /<ActivePill\b/);
});

test("hanya Lainnya yang membuka kartu; tombol lain adalah tautan", () => {
  assert.equal((bar.match(/aria-expanded=/g) ?? []).length, 1);
  assert.match(bar, /href=\{tab\.items\[0\]\.path\}/);
  assert.doesNotMatch(bar, /setPicked|cardHeight/, "kartu hanya punya satu isi");
});

test("kartu Lainnya tertutup lewat halaman yang redup, Esc, dan halaman baru, dan tidak bisa difokus saat tertutup", () => {
  assert.match(bar, /syncMenuSheet\(menu, pathname\)/);
  assert.match(bar, /onClick=\{close\}\s*className=\{cn\([^)]*GROUP_BAR\.scrim/);
  assert.match(bar, /inert=\{!open\}/);
  assert.match(bar, /document\.addEventListener\("keydown", onKeyDown\)/, "Safari tidak memberi fokus ke tombol yang diklik");
  assert.match(bar, /event\.key !== "Escape" \|\| event\.defaultPrevented/, "Esc di menu akun hanya menutup menu akun");
  assert.match(bar, /moreRef\.current\?\.focus\(\)/);
});

test("halaman sekelompok jadi deretan tab di atas isi halaman, di HP dan tablet", () => {
  const tabs = read("src/app/components/GroupPages.tsx");
  assert.match(tabs, /aria-current=\{item\.id === activeId \? "page" : undefined\}/);
  assert.match(tabs, /group\.items\.length < 2/, "kelompok satu halaman tidak butuh tab");
  assert.match(tabs, /tab\.id !== "more"/, "halaman di Lainnya sudah punya daftarnya sendiri");
  assert.match(layout, /\{wide \? null : <GroupPages \/>\}\s*<PageFade>/);
  assert.match(phoneBar, /tabs:[\s\S]*?overflow-x-auto[\s\S]*?lg:hidden/);
  assert.match(phoneBar, /tabLink:[\s\S]*?min-h-11/);
  assert.match(phoneBar, /tabLink:[\s\S]*?scroll-mt-4/, "halaman baru mulai dari paling atas, termasuk jaraknya");
});

test("sampai 1023 px bar kelompok yang tampil, dan sidebar mulai 1024 px", () => {
  assert.match(layout, /\{wide \? <Sidebar \/> : <GroupBar \/>\}/);
  assert.match(phoneBar, /root:[\s\S]*?lg:hidden/);
  assert.match(header, /<BranchLabel plain\b/, "cabang tetap bisa dipilih di HP dan tablet");
  const fullscreen = layout.match(/if \(shellMode === "fullscreen"\) \{([\s\S]*?)\n  \}\n/)?.[1] ?? "";
  assert.doesNotMatch(fullscreen, /GroupBar/, "Kasir tetap layar penuh");
});

test("menu geser lama sudah tidak ada", () => {
  assert.ok(!existsSync(join(root, "src/app/components/MobileMenu.tsx")));
  assert.doesNotMatch(header, /MobileMenu/);
  assert.doesNotMatch(read("src/app/components/ui/sheet.tsx"), /\n  menu:/);
  assert.doesNotMatch(read("src/app/i18n.tsx"), /"shell\.menu\.(?:open|close)"/);
});

test("di tablet bar berdiri di sisi kiri, dengan nama di bawah ikon dan jarak aman layar berponi", () => {
  const root = phoneBar.match(/root:([\s\S]*?),\n/)?.[1] ?? "";
  assert.match(root, /md:relative/);
  assert.match(root, /md:border-r/);
  for (const side of ["top", "bottom", "left"]) assert.match(root, new RegExp(`md:p[tbl]-\\[[^\\]]*env\\(safe-area-inset-${side},0px\\)`), side);
  assert.match(phoneBar, /bar:[\s\S]*?md:flex-col/);
  assert.match(phoneBar, /more:\s*"md:mt-auto"/, "Lainnya di ujung bawah, di samping kartunya");
  assert.match(phoneBar, /card:[\s\S]*?md:left-full/, "kartu terbuka di samping bar");
  assert.doesNotMatch(bar, /useBreakpoint/, "satu susunan untuk HP dan tablet");
});

test("isi halaman dan tombol yang menempel di bawah tidak tertutup bar", () => {
  assert.match(layout, /SAFE_AREA\.phoneBar/);
  assert.match(read("src/app/lib/layout.ts"), /phoneBar:\s*"pb-\[calc\(5\.75rem\+env\(safe-area-inset-bottom,0px\)\)\] md:pb-8/);
  assert.match(read("src/app/lib/opname-ui.ts"), /"sticky bottom-0 md:-bottom-6 /);
});

test("bar menjauhi garis bawah iPhone dan hilang saat keyboard terbuka", () => {
  assert.match(phoneBar, /env\(safe-area-inset-bottom,0px\)/);
  assert.match(phoneBar, /\[@media\(orientation:portrait\)_and_\(max-height:30rem\)\]:hidden/);
  assert.match(phoneBar, /tab:[\s\S]*?\bh-14\b/, "target sentuh lebih dari 44 px");
});

test("bayangan kartu tidak jatuh di atas bar", () => {
  assert.match(phoneBar, /bar:\s*"relative z-10 /);
});

test("nama Lainnya ada dalam dua bahasa", () => {
  assert.equal((read("src/app/i18n.tsx").match(/"menu\.group\.more":/g) ?? []).length, 2);
});

test("di tablet tulisan tidak terpotong walaupun halaman 88 px lebih sempit", () => {
  assert.match(phoneBar, /card:[\s\S]*?md:w-84/, "status koneksi muat di samping dua tombol");
  assert.match(styles, /branch: "[^"]*\bmd:max-w-44\b/, "kolom cari mendapat sisanya");
  assert.match(read("src/app/components/CommandPalette.tsx"), /<Kbd className="ml-auto pointer-coarse:hidden">/, "Ctrl K tidak berguna di layar sentuh");
  assert.match(read("src/app/components/beranda/BranchHeatmapCard.tsx"), /className="min-w-140 text-small"/, "kolom Omzet terlihat di 768 px");
});
