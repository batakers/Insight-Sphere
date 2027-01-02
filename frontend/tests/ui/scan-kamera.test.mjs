// Scan barcode lewat kamera HP di Kasir (SPEC 4.6, T5-12).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { prepareZXingModule as prepareReader, readBarcodes } from "zxing-wasm/reader";
import { prepareZXingModule as prepareWriter, writeBarcode } from "zxing-wasm/writer";

const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");
const wasm = (path) => readFileSync(join(root, "node_modules/zxing-wasm/dist", path)).buffer;
prepareReader({ overrides: { wasmBinary: wasm("reader/zxing_reader.wasm") } });
prepareWriter({ overrides: { wasmBinary: wasm("writer/zxing_writer.wasm") } });
// Node tidak punya ImageData; isinya sama dengan yang dari kanvas.
globalThis.ImageData ??= class ImageData {
  constructor(data, width, height) {
    Object.assign(this, { data, width, height });
  }
};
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

test("yang dibaca hanya bagian tengah gambar yang terlihat kasir", () => {
  const view = { width: 343, height: 560 };
  // HP tegak, kamera 1080 x 1920: seluruh lebarnya terlihat, tinggi dipotong di tengah.
  const tall = scan.scanArea({ width: 1080, height: 1920 }, view);
  assert.deepEqual(tall, { x: 0, y: 555, width: 1080, height: 810 });
  // Kamera mendatar: sisi kiri dan kanan yang tersembunyi tidak ikut dibaca.
  const wide = scan.scanArea({ width: 1920, height: 1080 }, view);
  assert.ok(wide.width < 700 && wide.x > 600, JSON.stringify(wide));
  assert.ok(Math.abs(wide.x * 2 + wide.width - 1920) <= 1);
  // Gambar atau kotaknya belum punya ukuran.
  assert.equal(scan.scanArea({ width: 0, height: 0 }, view), null);
  assert.equal(scan.scanArea({ width: 1080, height: 1920 }, { width: 0, height: 0 }), null);
});

/** Gambar kamera dengan satu barcode di tengah, selebar `share` dari gambarnya. */
async function frame(text, format, share, { upright = true } = {}) {
  const { symbol } = await writeBarcode(text, { format, scale: 1, addQuietZones: false });
  const [width, height] = [1080, 810];
  const data = new Uint8ClampedArray(width * height * 4).fill(190);
  const along = upright ? width : height;
  const length = Math.round(along * share);
  const from = (along - length) >> 1;
  const middle = symbol.width * (symbol.height >> 1);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const [position, side, sideLength] = upright ? [x, y, height] : [y, x, width];
      const quiet = length / 8;
      if (position < from - quiet || position >= from + length + quiet || Math.abs(side - sideLength / 2) > 130) continue;
      const column = Math.floor(((position - from) / length) * symbol.width);
      const dark = column >= 0 && column < symbol.width && symbol.data[middle + column] === 0;
      data.fill(dark ? 25 : 240, (y * width + x) * 4, (y * width + x) * 4 + 3);
    }
  }
  return new ImageData(data, width, height);
}

test("barcode kemasan dan SKU terbaca dari dekat, dari agak jauh, dan saat HP dimiringkan", async () => {
  const readText = async (image) => (await readBarcodes(image, scan.READER_OPTIONS)).map((found) => found.text);
  assert.deepEqual(await readText(await frame("2000000000152", "EAN-13", 0.7)), ["2000000000152"]);
  assert.deepEqual(await readText(await frame("2000000000152", "EAN-13", 0.2)), ["2000000000152"]);
  assert.deepEqual(await readText(await frame("2000000000152", "EAN-13", 0.7, { upright: false })), ["2000000000152"]);
  assert.deepEqual(await readText(await frame("KRT-F4-70", "Code128", 0.6)), ["KRT-F4-70"]);
  // Kode QR bukan barcode barang.
  assert.equal(scan.READER_OPTIONS.formats.includes("QRCode"), false);
});

test("pembaca barcode disajikan sendiri dan hanya dimuat saat kamera dibuka", () => {
  const reader = read("src/app/lib/barcode-reader.ts");
  assert.match(reader, /new URL\("zxing-wasm\/reader\/zxing_reader\.wasm", import\.meta\.url\)/);
  assert.doesNotMatch(reader, /https?:\/\//);
  const kasir = read("src/app/components/pages/KasirPage.tsx");
  assert.match(kasir, /import\("@\/app\/components\/pos\/CameraScanDialog"\)/);
  assert.doesNotMatch(kasir, /barcode-reader|zxing-wasm/);
});

test("kamera dimatikan saat ditutup, dan semua teks ada dalam dua bahasa", () => {
  assert.match(read("src/app/hooks/useCameraScan.ts"), /getTracks\(\)\.forEach\(\(track\) => track\.stop\(\)\)/);
  const [id, en] = read("src/app/i18n.tsx").split("\n  EN: {");
  const keys = ["title", "open", "close", "done", "hint", "added", "full", "unknown", "state.starting", "state.denied",
    "state.missing", "state.insecure", "state.failed"];
  for (const key of keys) for (const block of [id, en]) assert.ok(block.includes(`"kasir.camera.${key}":`), key);
  // Jumlahnya ikut disebut: scan kedua barang yang sama harus terlihat berbeda dari yang pertama.
  for (const block of [id, en]) assert.match(block, /"kasir\.camera\.added": "[^"]*\{count\}/);
});
