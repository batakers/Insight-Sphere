import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

// Tahap 8: komponen shadcn/ui bergaya Ritma, dan gerak halaman (DESIGN 8).

const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");
const ui = (name) => read(`src/app/components/ui/${name}.tsx`);
const { blobFrames } = await import("../../src/app/lib/theme-blob.ts");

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
});

test("komponen dasar memakai token Ritma, bukan warna bawaan shadcn/ui", () => {
  const files = ["badge", "button", "card", "chart", "checkbox", "input", "label", "native-select", "radio-group", "search-input", "sheet", "table", "tabs", "toggle-group"];
  for (const name of files) {
    assert.doesNotMatch(ui(name), /(?<![\w-])(?:bg|text|border|ring)-(?:primary|secondary|muted|accent|destructive|card|popover|input|ring|foreground|background)\b/, name);
    assert.doesNotMatch(ui(name), /#[0-9a-fA-F]{6}\b/, name);
  }
  // `data-open:` and friends come from globals.css, not from the shadcn package.
  const css = read("app/globals.css");
  for (const variant of ["data-open", "data-closed", "data-checked"]) assert.match(css, new RegExp(`@custom-variant ${variant} `));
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
