import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

// Tabel baku (DESIGN 10): dua tinggi baris, dan judul kolom yang tetap terlihat.
const root = fileURLToPath(new URL("../../src/app", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");
const table = read("components/ui/table.tsx");
const dataTable = read("components/ui/data-table.tsx");
const components = readdirSync(join(root, "components"), { recursive: true })
  .map((path) => path.replaceAll("\\", "/"))
  .filter((path) => path.endsWith(".tsx") && !path.startsWith("ui/"));

test("baris 56 px untuk sentuhan dan 40 px untuk mouse; baris dua teks selalu 56 px", () => {
  const cell = table.match(/const CELL =\s*"([^"]*)"/)?.[1] ?? "";
  for (const name of ["h-14", "pointer-fine:h-10", "pointer-fine:group-data-tall/table:h-14"]) {
    assert.ok(cell.split(" ").includes(name), name);
  }
  assert.equal((table.match(/cn\(CELL,/g) ?? []).length, 2, "sel biasa dan sel nama baris");
  assert.match(table, /data-tall=\{tall \|\| undefined\}/);
});

test("tabel yang barisnya berisi dua teks memakai baris tinggi", () => {
  for (const path of ["inventaris/StockMatrixTable", "laporan/BranchTable", "pergerakan/GerakTable", "cabang/CabangRows", "pengguna/UserTable"]) {
    assert.match(read(`components/${path}.tsx`), /<(?:Table|DataTable)\b[^>]*?\n?\s*\btall\b/, path);
  }
  for (const path of ["riwayat/RiwayatTable", "shift-kas/ShiftTable", "restok/RestokRows"]) {
    assert.match(read(`components/${path}.tsx`), /\btall=\{compact\b/, `${path}: cabang pindah ke bawah nama`);
  }
});

test("halaman tidak menulis sel nama baris sendiri", () => {
  for (const path of components) {
    assert.doesNotMatch(read(`components/${path}`), /<th\b[^>]*scope="row"/, path);
  }
});

test("tombol di dalam tabel 44 px untuk sentuhan, dan mengikuti baris yang rapat untuk mouse", () => {
  assert.match(table, /min-h-11 [^"]*pointer-fine:min-h-7\.5/, "judul kolom");
  assert.match(dataTable, /pressable flex min-h-11 [^"]*pointer-fine:min-h-7\.5/, "tombol pembuka baris");
  assert.match(dataTable, /CHOOSE = "flex size-11 [^"]*pointer-fine:h-9"/, "kotak centang");
});

test("judul kolom menempel di atas selama tabelnya tidak perlu digeser ke samping", () => {
  assert.match(table, /table\.offsetWidth <= box\.clientWidth/);
  assert.match(table, /data-fits=\{fits \|\| undefined\}/);
  assert.match(table, /overflow-x-auto overscroll-x-contain data-fits:overflow-visible/);
  assert.match(table, /group-data-fits\/table:sticky group-data-fits\/table:top-0/);
  assert.match(table, /\[&_tbody_button\]:scroll-mt-14/, "baris yang difokus tidak tertutup judul kolom");
});

test("di Inventaris angka stok dekat dengan nama barang", () => {
  const ui = read("lib/inventaris-ui.ts");
  assert.match(ui, /thProduct: "w-\[36%\] min-w-48"/);
  assert.match(ui, /thNumber: "w-28 min-w-20 /);
  const source = read("components/inventaris/StockMatrixTable.tsx");
  assert.equal((source.match(/showTotal \? null : <Table(?:Head|Cell) aria-hidden="true"/g) ?? []).length, 2, "satu cabang: sisa lebar di kanan angkanya");
});

test("judul kolom menempel tepat di tepi atas, tanpa celah tempat baris mengintip", () => {
  const layout = read("components/Layout.tsx");
  const main = layout.slice(layout.lastIndexOf("<main"));
  const [open, inside] = [main.slice(0, main.indexOf(">\n")), main.slice(main.indexOf(">\n"))];
  assert.doesNotMatch(open, /(?:^|[\s"])(?:md:|lg:)?pt-/, "ruang di atas <main> menggeser tepi tempat menempel");
  assert.match(inside, /<div className="mx-auto w-full max-w-\[1920px\] pt-4 md:pt-6 lg:pt-1\.5">/);
});

test("judul yang menempel berada di atas kolom nama Inventaris, yang menempel di kiri", () => {
  assert.match(table, /group-data-fits\/table:z-20/);
  assert.match(read("lib/elevation.ts"), /raised: "z-10"/);
});
