import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

// Tahap 8: komponen shadcn/ui bergaya Ritma, dan gerak halaman (DESIGN 8).

const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");
const ui = (name) => read(`src/app/components/ui/${name}.tsx`);
const { blobFrames } = await import("../../src/app/lib/theme-blob.ts");
const { staggerMs } = await import("../../src/app/lib/motion.ts");

const points = (frame) =>
  frame
    .slice("polygon(".length, -1)
    .split(",")
    .map((pair) => pair.split(" ").map((value) => Number(value.replace("px", ""))));

const contains = (polygon, [x, y]) =>
  polygon.reduce((inside, [x1, y1], index) => {
    const [x2, y2] = polygon[(index + 1) % polygon.length];
    return y1 > y !== y2 > y && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1 ? !inside : inside;
  }, false);

test("ganti tema: tetesnya mulai dari tombol, lalu menutup seluruh layar", () => {
  for (const [origin, viewport] of [
    [{ x: 1200, y: 40 }, { width: 1440, height: 900 }],
    [{ x: 340, y: 40 }, { width: 375, height: 812 }],
    [{ x: 720, y: 450 }, { width: 1440, height: 900 }],
  ]) {
    const frames = blobFrames(origin, viewport).map(points);
    // The browser only moves between two polygons with the same number of points.
    assert.equal(new Set(frames.map((frame) => frame.length)).size, 1);
    assert.ok(frames[0].every(([x, y]) => x === origin.x && y === origin.y));
    const { width, height } = viewport;
    for (const corner of [[0, 0], [width, 0], [0, height], [width, height]]) {
      assert.ok(contains(frames.at(-1), corner), `sudut ${corner} belum tertutup`);
    }
  }
});

test("kontrol dasar setinggi 44 px atau lebih, dan semuanya punya cincin fokus", () => {
  assert.match(ui("button"), /default: "min-h-11 /);
  assert.match(ui("button"), /lg: "min-h-11\.5 /);
  assert.match(ui("button"), /icon: "size-11"/);
  assert.match(ui("input"), /\bh-11\b/);
  assert.match(ui("search-input"), /\bh-11\b/);
  for (const name of ["toggle-group", "tabs", "native-select", "table"]) assert.match(ui(name), /\bmin-h-11\b/, name);
  for (const name of ["button", "input", "checkbox", "radio-group", "toggle-group", "tabs", "table"]) {
    assert.match(ui(name), /focus-visible:outline-2/, name);
  }
  // Tailwind: `outline-none` empties the variable that `outline-2` reads, so the ring needs this rule outside the layers.
  assert.match(read("app/globals.css"), /\n:focus-visible \{\s*--tw-outline-style: solid;\s*\}/);
});

test("komponen dasar memakai token Ritma, bukan warna bawaan shadcn/ui", () => {
  const files = ["alert", "alert-dialog", "badge", "button", "card", "chart", "checkbox", "command", "empty", "field", "input", "item", "label", "native-select", "radio-group", "search-input", "sheet", "table", "tabs", "toggle-group", "tooltip"];
  for (const name of files) {
    assert.doesNotMatch(ui(name), /(?<![\w-])(?:bg|text|border|ring)-(?:primary|secondary|muted|accent|destructive|card|popover|input|ring|foreground|background)\b/, name);
    assert.doesNotMatch(ui(name), /#[0-9a-fA-F]{6}\b/, name);
  }
  // `data-open:` and friends come from globals.css, not from the shadcn package.
  const css = read("app/globals.css");
  for (const variant of ["data-open", "data-closed", "data-checked"]) assert.match(css, new RegExp(`@custom-variant ${variant} `));
});

test("pesan dan daftar kosong memakai Alert dan Empty, bukan kotak yang ditulis sendiri", () => {
  const folder = "src/app/components";
  // Not a message box: the line under a count, and the note under a field.
  const lines = ["opname/OpnameSheet.tsx", "shift/CloseShiftDialog.tsx"];
  for (const file of readdirSync(join(root, folder), { recursive: true }).map((path) => path.replaceAll("\\", "/"))) {
    if (!file.endsWith(".tsx") || file.startsWith("ui/") || lines.includes(file)) continue;
    assert.doesNotMatch(read(`${folder}/${file}`), /<(?:div|p|span)[^>]*role="alert"/, file);
  }
  for (const file of readdirSync(join(root, "src/app/lib")).filter((name) => name.endsWith("-ui.ts"))) {
    assert.doesNotMatch(read(`src/app/lib/${file}`), /\b(?:empty|error|notice)[A-Za-z]*: "[^"]*rounded-2xl/, file);
  }
});

test("isian memakai Field: tidak ada label atau kelompok isian yang ditulis sendiri di halaman", () => {
  const folder = "src/app/components";
  // The browser's own date and file fields, and the checkbox of a list row.
  const own = ["DayPicker.tsx", "pages/ImporPage.tsx", "pos/CartPanel.tsx", "restok/RestokRows.tsx"];
  for (const file of readdirSync(join(root, folder), { recursive: true }).map((path) => path.replaceAll("\\", "/"))) {
    if (!file.endsWith(".tsx") || file.startsWith("ui/")) continue;
    const source = read(`${folder}/${file}`).replace(/\/\*[\s\S]*?\*\//g, "");
    assert.doesNotMatch(source, /<(?:fieldset|legend)\b/, file);
    if (!own.includes(file)) assert.doesNotMatch(source, /<label\b/, file);
  }
});

test("baris daftar memakai Item: tombol yang ditulis sendiri hanya di tempat yang bukan baris daftar", () => {
  const folder = "src/app/components";
  // What opens a search, a cell of the wide table, a card of the board, and the facts line above it.
  const own = [
    "CommandPalette.tsx",
    "antrian/QueueColumns.tsx",
    "inventaris/InventarisHeader.tsx",
    "inventaris/StockMatrixTable.tsx",
    "pergerakan/ProductPicker.tsx",
  ];
  for (const file of readdirSync(join(root, folder), { recursive: true }).map((path) => path.replaceAll("\\", "/"))) {
    if (!file.endsWith(".tsx") || file.startsWith("ui/") || own.includes(file)) continue;
    const source = read(`${folder}/${file}`).replace(/<Item asChild[^>]*>\s*<button\b/g, "").replace(/asChild[^>]*>\s*<button\b/g, "");
    assert.doesNotMatch(source, /<button\b/, file);
  }
});

test("pencarian yang memilih memakai Command: panah dan Enter jalan, dan Enter tidak mengirim formulir", () => {
  for (const file of ["CommandMenu", "pergerakan/ProductPicker", "promo/TargetPicker"]) {
    const source = read(`src/app/components/${file}.tsx`);
    assert.match(source, /<Command\b[^>]*label=\{t\(/, file);
    const field = source.match(/<CommandInput\b[\s\S]*?<\/CommandInput>/)?.[0];
    assert.ok(field, file);
    // cmdk finds the field by its own id; another id sends the focus to the list.
    assert.doesNotMatch(field, /\sid=/, file);
    assert.match(source, /<CommandItem\b/, file);
    assert.doesNotMatch(source, /ArrowDown|role="(?:option|listbox|combobox)"/, file);
  }
});

test("keterangan memakai Tip, bukan title bawaan browser yang tidak muncul lewat keyboard", () => {
  const folder = "src/app/components";
  for (const file of readdirSync(join(root, folder), { recursive: true }).map((path) => path.replaceAll("\\", "/"))) {
    if (!file.endsWith(".tsx")) continue;
    // Of a component the word is a heading; an iframe needs its title.
    assert.doesNotMatch(read(`${folder}/${file}`), /<(?:a|button|div|li|p|span|Button|Link|CardContent|RevealRow)\s(?:[^<>]|=>)*?\stitle=/, file);
  }
  // Around the whole app it would load the tooltip on every page, the till included.
  assert.doesNotMatch(read("src/app/App.tsx"), /ooltip/);
});

test("semua gerak mati kalau pengguna memilih kurangi gerak", () => {
  const folder = "src/app/components/motion";
  for (const file of readdirSync(join(root, folder))) {
    const source = read(`${folder}/${file}`);
    if (/\banimate\(|initial/.test(source)) assert.match(source, /useReducedMotion\(\)/, file);
  }
  assert.match(read("src/app/components/ui/chart-bar.tsx"), /useMotionValue\(calm \? GROW_MS : 0\)/);
  assert.match(read("src/app/hooks/useThemeSwitch.ts"), /prefers-reduced-motion: reduce/);
});

test("baris terakhir daftar panjang tidak menunggu lebih dari 700 ms", () => {
  assert.equal(staggerMs(3, 4), 210);
  for (const count of [10, 40, 300]) assert.ok(staggerMs(count - 1, count) < 700, `${count} baris`);
  const source = read("src/app/components/motion/Reveal.tsx");
  assert.equal(source.match(/staggerMs\(index, count\)/g)?.length, 2);
});

test("tabel tetap urut saat kolomnya disembunyikan atau bahasanya berganti", () => {
  const table = ui("data-table");
  // Every column goes to the table; only the titles and cells of a hidden one are left out.
  assert.match(table, /headers: columns\.filter\(\(column\) => !column\.hidden\)/);
  assert.match(table, /useMemo\(\(\) => \(\{ lang, rows: \[\.\.\.rows\] \}\), \[lang, rows\]\)/);
  const shifts = read("src/app/components/shift-kas/ShiftTable.tsx");
  assert.equal(shifts.match(/hidden: compact/g)?.length, 2);
});

test("formulir yang ditolak memindahkan fokus ke isian pertama yang salah", () => {
  for (const file of ["promo/PromoForm", "layanan/LayananForm", "cabang/CabangDetail", "pergerakan/RecordForm", "shift-kas/PettyForm", "pengguna/InviteForm", "inventaris/BarangForm"]) {
    const source = read(`src/app/components/${file}.tsx`);
    assert.match(source, /<form ref=\{formRef\}/, file);
    assert.match(source, /refuse\(\);/, file);
  }
});

test("panel yang ditutup mengembalikan fokus ke tombol yang membukanya", () => {
  const panel = read("src/app/components/DockedPanel.tsx");
  assert.match(panel, /onCloseAutoFocus/);
  assert.match(panel, /document\.activeElement === document\.body\) opener\.current\?\.focus\(\)/);
});

test("setiap halaman punya judul tab sendiri", () => {
  const title = (path) => (existsSync(join(root, path)) ? read(path).match(/title: "([^"]+)"/)?.[1] : undefined);
  const titles = readdirSync(join(root, "app"), { recursive: true })
    .map((path) => path.replaceAll("\\", "/"))
    .filter((path) => path.endsWith("page.tsx") && !read(`app/${path}`).includes("redirect("))
    .map((path) => {
      let found = title(`app/${path}`);
      for (let folder = dirname(path); !found && folder !== "."; folder = dirname(folder)) found = title(`app/${folder}/layout.tsx`);
      assert.ok(found, path);
      return found;
    });
  assert.equal(new Set(titles).size, titles.length);
});

test("grafik yang gagal dimuat tidak mengganti seluruh halaman", () => {
  for (const file of ["beranda/HourlyRevenueCard", "laporan/OmzetBarChart", "ui/window-bars"]) {
    assert.match(read(`src/app/components/${file}.tsx`), /\(\) => ChartMissing\)/, file);
  }
});

test("pembaca layar mendapat angka yang benar, bukan angka yang sedang menghitung", () => {
  const source = read("src/app/components/motion/CountUp.tsx");
  assert.match(source, /<span className="sr-only">\{format\(value\)\}<\/span>/);
  assert.match(source, /aria-hidden="true">\{text\}/);
});

test("tabel yang bisa diurutkan: diurutkan dulu baru dibagi per halaman, dan arahnya terbaca pembaca layar", () => {
  const table = read("src/app/components/ui/data-table.tsx");
  assert.match(table, /aria-sort=\{toggle \? ariaSort\(sorted\) : undefined\}/);
  assert.match(table, /sortUndefined: "last"/);
  for (const page of ["PenjelasanAiPage", "MlopsPage"]) {
    const source = read(`src/app/components/pages/${page}.tsx`);
    assert.match(source, /paginate\(sorted\.rows, page\)/, page);
    assert.match(source, /onSort=\{\(\) => setPage\(1\)\}/, page);
  }
});
