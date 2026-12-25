import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

// Kepala halaman (DESIGN 3): judul, keterangan, dan tombol di tempat yang sama di semua halaman.
const root = fileURLToPath(new URL("../../src/app", import.meta.url));
const read = (path) => (existsSync(join(root, path)) ? readFileSync(join(root, path), "utf8") : "");
const head = read("components/PageHead.tsx");
const heads = [
  "beranda/BerandaHeader",
  "cabang/CabangHeader",
  "inventaris/InventarisHeader",
  "pengguna/PenggunaHeader",
  "pergerakan/GerakHeader",
  "profil/ProfilHeader",
  "riwayat/RiwayatHeader",
  "shift-kas/ShiftHeader",
  "pages/AntrianPage",
  "pages/ImporPage",
  "pages/LaporanPage",
  "pages/LayananPage",
  "pages/MlopsPage",
  "pages/OpnamePage",
  "pages/PengaturanPage",
  "pages/PenjelasanAiPage",
  "pages/PromoPage",
  "pages/SaranRestokPage",
];
const source = (name) => read(`components/${name}.tsx`);
const i18n = read("i18n.tsx");

test("judul halaman 24 px di HP dan 36 px mulai tablet; sapaan Beranda 28 px supaya tidak mengalahkan angka", () => {
  assert.match(read("lib/typography.ts"), /pageTitle: "font-display text-display-md font-extrabold md:text-display-lg"/);
  assert.match(head, /className=\{cn\(T\.pageTitle, "m-0[^"]*", accent !== undefined && "md:text-number-kpi/);
  assert.match(source("beranda/BerandaHeader"), /accent=\{name\}/);
});

test("semua halaman memakai kepala halaman yang sama", () => {
  for (const name of heads) assert.match(source(name), /<PageHead\b/, name);
  const own = readdirSync(join(root, "components"), { recursive: true })
    .map((path) => path.replaceAll("\\", "/"))
    .filter((path) => path.endsWith(".tsx") && !["PageHead.tsx", "motion/Reveal.tsx"].includes(path))
    .filter((path) => /<RevealTitle\b|headerTools/.test(read(`components/${path}`)));
  assert.deepEqual(own, [], "halaman yang menyusun kepalanya sendiri");
});

test("keterangan di bawah judul memakai satu gaya", () => {
  assert.match(read("components/PageFacts.tsx"), /"mt-1 mb-0 text-small text-text-secondary tabular-nums md:mt-1\.5 md:text-body"/);
  for (const file of ["beranda", "inventaris", "pengguna", "profil"]) {
    assert.doesNotMatch(read(`lib/${file}-ui.ts`), /^ {2}(?:header|headerTools|title|facts|greeting):/m, file);
  }
});

test("aksi utama hitam dan cuma satu, dan aksi lain bergaris", () => {
  for (const name of heads) {
    const block = source(name).match(/<PageHead\b[\s\S]*?<\/PageHead>/)?.[0] ?? "";
    const buttons = block.match(/<Button\b[^>]*>/g) ?? [];
    assert.ok(buttons.length <= 1, `${name}: ${buttons.length} tombol`);
    for (const button of buttons) assert.doesNotMatch(button, /variant=/, `${name}: bawaan tombol adalah arang`);
  }
  for (const name of ["cabang/CabangHeader", "inventaris/InventarisHeader", "pengguna/PenggunaHeader", "pergerakan/GerakHeader", "pages/LayananPage", "pages/PromoPage"]) {
    assert.match(source(name), /<\/PageHead>/, `${name} punya aksi utama`);
  }
  assert.match(head, /more\.map\([\s\S]*?variant="outline"/);
});

test("di HP aksi lain ada di balik satu tombol, kecuali kalau itu satu-satunya aksi", () => {
  assert.match(head, /useBreakpoint\("md"\)/);
  assert.match(head, /const inMenu = !wide && \(more\.length > 1 \|\| \(more\.length === 1 && Boolean\(children\)\)\);/);
  assert.match(head, /<DropdownMenuTrigger asChild>[\s\S]*?aria-label=\{t\("page\.more"\)\}/);
});

test("halaman turunan punya jalan kembali di atas judulnya, dengan nama halaman induknya", () => {
  assert.ok(head.indexOf("{back ?") > 0 && head.indexOf("{back ?") < head.indexOf("<RevealTitle"));
  assert.match(head, /aria-label=\{t\("page\.back", \{ page: back\.label \}\)\}/);
  for (const [name, href, label] of [
    ["ImporPage", "/inventaris", "inventaris.title"],
    ["LayananPage", "/inventaris", "inventaris.title"],
    ["OpnamePage", "/pergerakan-stok", "gerak.title"],
  ]) {
    assert.ok(source(`pages/${name}`).includes(`back={{ href: "${href}", label: t("${label}") }}`), name);
    assert.doesNotMatch(source(`pages/${name}`), /ArrowLeft/, name);
  }
});

test("teks kepala halaman ada dalam dua bahasa", () => {
  for (const key of ["page\\.more", "page\\.back"]) assert.equal((i18n.match(new RegExp(`"${key}":`, "g")) ?? []).length, 2, key);
});

test("di HP judul tidak naik turun antar halaman: barisnya selalu setinggi tombol", () => {
  assert.ok(head.includes("grid-rows-[minmax(2.75rem,auto)] ") && head.includes("md:grid-rows-none"));
});
