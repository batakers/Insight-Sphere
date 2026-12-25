import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

// Sidebar desktop (DESIGN 3): lebar dengan nama menu sejak awal, dan bisa
// diciutkan jadi deretan ikon dengan gerak Expanding pilihan pemilik project.
const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");

const sidebar = read("src/app/components/Sidebar.tsx");
const nav = read("src/app/components/SidebarNav.tsx") + read("src/app/components/NavLink.tsx");
const branch = read("src/app/components/BranchLabel.tsx");
const account = read("src/app/components/AccountMenu.tsx");
const i18n = read("src/app/i18n.tsx");
const styles = read("src/app/lib/nav.ts");
/** The classes of one SIDEBAR entry; nav.ts imports without an extension, so Node cannot load it. */
const classes = (name) => {
  const value = styles.match(new RegExp(`\\n  ${name}:\\s*((?:"[^"]*"\\s*\\+?\\s*)+),`))?.[1] ?? "";
  return [...value.matchAll(/"([^"]*)"/g)].map((part) => part[1]).join("");
};

test("sidebar mulai lebar, dan pilihan menciutkannya diingat di browser", () => {
  assert.match(sidebar, /localStorage\.getItem\(SIDEBAR_KEY\) === "true"/, "tanpa pilihan tersimpan, sidebar lebar");
  assert.match(sidebar, /localStorage\.setItem\(SIDEBAR_KEY, String\(next\)\)/);
  assert.match(sidebar, /<SidebarNav collapsed=\{collapsed\} \/>/, "membuka halaman tidak mengubah lebarnya");
});

test("sidebar tetap jalan kalau browser menolak penyimpanan", () => {
  assert.equal((sidebar.match(/try \{[^}]*localStorage/g) ?? []).length, 2, "saat membaca dan saat menyimpan");
});

test("satu tombol di atas menu menciutkan dan melebarkannya", () => {
  const toggle = sidebar.match(/<Button\b[\s\S]*?<\/Button>/)?.[0] ?? "";
  assert.match(toggle, /aria-expanded=\{!collapsed\}/);
  assert.match(toggle, /aria-controls=/);
  assert.match(sidebar, /t\(collapsed \? "shell\.account\.expand" : "shell\.account\.collapse"\)/);
  assert.match(toggle, /aria-label=\{toggleLabel\}/);
  assert.doesNotMatch(account, /onToggleCollapsed|PanelLeft/, "tidak ada tombol kedua di menu akun");
  for (const key of ["collapse", "expand"]) {
    assert.equal((i18n.match(new RegExp(`"shell\\.account\\.${key}":`, "g")) ?? []).length, 2, `ID dan EN: ${key}`);
  }
});

test("sidebar berada di samping halaman, tanpa menutup atau meredupkannya", () => {
  assert.match(sidebar, /ref=\{boxRef\} className=\{cn\("relative h-full shrink-0", width\)\}/, "tempatnya selebar sidebar");
  assert.doesNotMatch(sidebar, /scrim|Z\./);
});

test("halaman berubah ukuran sekali, lalu meluncur bersama tepi sidebar", () => {
  assert.match(classes("aside"), /\babsolute\b/, "lebar sidebar yang bergerak tidak mengubah ukuran halaman di tiap langkah");
  assert.match(classes("aside"), /transition-\[width\] duration-320 ease-out/);
  assert.match(sidebar, /flushSync\(\(\) => setCollapsed\(next\)\)/);
  assert.match(sidebar, /\.animate\(\[\{ translate: [\s\S]*?MOTION_MS\.sidebar/);
  assert.match(sidebar, /useReducedMotion\(\)/, "WAAPI tidak ikut aturan kurangi gerak di CSS");
});

test("ikon tidak bergeser saat menu melebar", () => {
  const height = (name) => classes(name).match(/(?:^| )h-[\d.]+/)?.[0].trim();
  assert.ok(height("groupLabel"), "tinggi label kelompok tetap");
  assert.equal(height("groupLabel"), height("groupDivider"));
  assert.doesNotMatch(nav, /itemCollapsed|"sr-only" : /, "nama menu tetap di tempatnya dan hanya memudar");
  assert.doesNotMatch(branch, /branchPickerMini/, "cabang memakai satu bentuk");
});

test("batang gulir mendatar tidak muncul selama menu melebar", () => {
  assert.match(classes("nav"), /\boverflow-x-hidden\b/);
});

test("garis pil di menu pertama tidak terpotong tepi daftar", () => {
  assert.match(classes("nav"), /-mx-1 -my-0\.5 .*px-1 py-0\.5/);
});

test("nama cabang yang panjang diakhiri titik tiga", () => {
  assert.match(branch, /cn\(SIDEBAR\.label, "text-ellipsis /);
});

test("di deretan ikon, foto profil adalah tombol menu akun 44 px", () => {
  assert.match(sidebar, /<AccountMenu side="right" align="end" icon=\{avatar\} \/>/);
  assert.match(account, /<Button\b[\s\S]*?size="icon"[\s\S]*?>\s*\{icon \?\? <Ellipsis/);
  assert.equal((sidebar.match(/<AccountMenu\b/g) ?? []).length, 2, "satu tombol per keadaan");
});

test("baris menu 44 px untuk sentuhan dan lebih rapat untuk mouse", () => {
  assert.match(classes("item"), /(?:^| )min-h-11/);
  assert.match(classes("item"), /pointer-fine:min-h-8\.5/);
});
