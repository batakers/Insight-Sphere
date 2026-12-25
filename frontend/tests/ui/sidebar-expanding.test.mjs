import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

// Sidebar desktop "Expanding" (pilihan pemilik project, 25 Des 2026, DESIGN 3):
// deretan ikon yang melebar di atas halaman saat tombolnya ditekan.
const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");

const sidebar = read("src/app/components/Sidebar.tsx");
const nav = read("src/app/components/SidebarNav.tsx");
const branch = read("src/app/components/BranchLabel.tsx");
const account = read("src/app/components/AccountMenu.tsx");
const i18n = read("src/app/i18n.tsx");
const styles = read("src/app/lib/nav.ts");
/** The classes of one SIDEBAR entry; nav.ts imports without an extension, so Node cannot load it. */
const classes = (name) => {
  const value = styles.match(new RegExp(`\\n  ${name}:\\s*((?:"[^"]*"\\s*\\+?\\s*)+),`))?.[1] ?? "";
  return [...value.matchAll(/"([^"]*)"/g)].map((part) => part[1]).join("");
};

test("sidebar mulai sebagai deretan ikon dan tertutup lagi di halaman baru", () => {
  assert.doesNotMatch(sidebar, /localStorage/, "keadaan terbuka tidak disimpan");
  assert.match(sidebar, /useState<MenuSheetState>\(\(\) => \(\{ open: false, pathname \}\)\)/);
  assert.match(sidebar, /syncMenuSheet\(menu, pathname\)/);
  assert.match(sidebar, /<SidebarNav collapsed=\{!open\} onNavigate=\{close\} \/>/);
});

test("satu tombol di atas deretan ikon membuka dan menutup menu", () => {
  const toggle = sidebar.match(/<Button\b[\s\S]*?<\/Button>/)?.[0] ?? "";
  assert.match(toggle, /aria-expanded=\{open\}/);
  assert.match(toggle, /aria-controls=/);
  assert.match(toggle, /t\(open \? "shell\.account\.collapse" : "shell\.account\.expand"\)/);
  assert.doesNotMatch(account, /onToggleCollapsed|PanelLeft/, "tidak ada tombol kedua di menu akun");
  for (const key of ["collapse", "expand"]) {
    assert.equal((i18n.match(new RegExp(`"shell\\.account\\.${key}":`, "g")) ?? []).length, 2, `ID dan EN: ${key}`);
  }
});

test("menu melebar di atas halaman, jadi halaman tidak bergeser", () => {
  assert.match(sidebar, /<div className=\{cn\("relative h-full shrink-0", LAYOUT_CLASS\.sidebarCollapsed\)\}>/);
  assert.match(classes("aside"), /\babsolute\b/);
  assert.match(classes("aside"), /transition-\[width\] duration-320 ease-out/);
});

test("halaman meredup, dan ketukan di luar atau Esc menutup menu", () => {
  assert.match(sidebar, /className=\{cn\([^)]*SIDEBAR\.scrim[^)]*\)\}\s*onClick=\{close\}|onClick=\{close\}\s*className=\{cn\([^)]*SIDEBAR\.scrim/);
  assert.match(classes("scrim"), /\bfixed inset-0\b/);
  assert.match(sidebar, /document\.addEventListener\("keydown", onKeyDown\)/, "Safari tidak memberi fokus ke tombol yang diklik");
  assert.match(sidebar, /event\.key !== "Escape" \|\| event\.defaultPrevented/, "Esc di menu akun hanya menutup menu akun");
  assert.match(sidebar, /toggleRef\.current\?\.focus\(\)/);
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
