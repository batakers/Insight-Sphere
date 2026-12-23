// Scan barcode lewat kamera HP di Kasir (SPEC 4.6, T5-12).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");
const scan = await import("../../src/app/lib/camera-scan.ts");
const { findByCode, findScanMatch, findScanned } = await import("../../src/app/lib/pos-catalog.ts");

const goods = [
  { id: "1", name: "Pulpen 8991234567890", sku: "PLP-1", barcode: "2000000000015", stock: 5 },
  { id: "2", name: "Lem stik", sku: "LEM-1", barcode: null, stock: 5 },
  { id: "3", name: "Permen", sku: "PRM-1", barcode: "012345678905", stock: 5 },
];

test("barang yang masih di depan kamera dihitung sekali", () => {
  const seen = new Map();
  const at = (code, now) => scan.noteScan(seen, code, now);
  assert.equal(at("A", 0), true);
  // Terlihat terus selama 5 detik: tetap satu barang.
  for (let now = 150; now <= 5_000; now += 150) assert.equal(at("A", now), false, `${now}`);
  // Hilang sebentar lalu ditunjukkan lagi: barang kedua.
  assert.equal(at("A", 5_000 + scan.REPEAT_AFTER_MS + 200), true);
});

test("dua barcode sekaligus di layar tidak saling memicu", () => {
  const seen = new Map();
  let added = 0;
  for (let now = 0; now < 3_000; now += 150) {
    for (const code of ["A", "B"]) if (scan.noteScan(seen, code, now)) added += 1;
  }
  assert.equal(added, 2);
});

test("hasil kamera harus sama persis dengan barcode atau SKU", () => {
  const find = (code) => findScanned(goods, code)?.id ?? null;
  assert.equal(find("2000000000015"), "1");
  assert.equal(find("lem-1"), "2");
  // Kode yang hanya kebetulan ada di nama barang tidak menambah apa pun, beda dengan kolom cari.
  assert.equal(find("8991234567890"), null);
  assert.equal(findScanMatch(goods, "8991234567890")?.id, "1");
  assert.equal(findByCode(goods, "  "), null);
});

test("UPC 12 angka dan EAN 13 angka yang berawalan nol adalah barang yang sama", () => {
  assert.equal(findScanned(goods, "0012345678905")?.id, "3");
  assert.equal(findScanned([{ ...goods[2], barcode: "0012345678905" }], "012345678905")?.id, "3");
});

test("masalah kamera dijelaskan sesuai sebabnya", () => {
  const named = (name) => scan.cameraProblem(Object.assign(new Error("x"), { name }));
  assert.equal(named("NotAllowedError"), "denied");
  assert.equal(named("NotFoundError"), "missing");
  assert.equal(named("OverconstrainedError"), "missing");
  assert.equal(named("NotReadableError"), "failed");
  assert.equal(scan.cameraProblem(undefined), "failed");
});

test("pembaca barcode disajikan sendiri dan hanya dimuat saat kamera dibuka", () => {
  const reader = read("src/app/lib/barcode-reader.ts");
  assert.match(reader, /new URL\("zxing-wasm\/reader\/zxing_reader\.wasm", import\.meta\.url\)/);
  assert.doesNotMatch(reader, /https?:\/\//);
  const kasir = read("src/app/components/pages/KasirPage.tsx");
  assert.match(kasir, /import\("@\/app\/components\/pos\/CameraScanDialog"\)/);
  assert.doesNotMatch(kasir, /barcode-reader|barcode-detector/);
  // Paket pembaca dan berkas wasm-nya harus versi yang sama persis.
  const lock = JSON.parse(read("package-lock.json")).packages;
  assert.equal(lock["node_modules/barcode-detector"].dependencies["zxing-wasm"], lock["node_modules/zxing-wasm"].version);
});

test("kamera dimatikan saat ditutup, dan semua teks ada dalam dua bahasa", () => {
  assert.match(read("src/app/hooks/useCameraScan.ts"), /getTracks\(\)\.forEach\(\(track\) => track\.stop\(\)\)/);
  const [id, en] = read("src/app/i18n.tsx").split("\n  EN: {");
  const keys = ["title", "open", "close", "done", "hint", "added", "full", "unknown", "state.starting", "state.denied",
    "state.missing", "state.insecure", "state.failed"];
  for (const key of keys) for (const block of [id, en]) assert.ok(block.includes(`"kasir.camera.${key}":`), key);
});
