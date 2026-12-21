import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

// Sisa desain lama yang masih tampil di halaman Ritma (cek 21 Des 2026):
// garis loading global, kotak memuat, dan jendela "Bagikan" di notifikasi.
// Plus data karangan di Prediksi Stok yang tampil walau mode demo mati (SPEC 4.10).

const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");

// Kelas warna Tailwind mentah dari palet lama. Ritma memakai token (`bg-bg-muted`,
// `text-danger-text`, `bg-action-ink`, ...), jadi tidak ada satu pun yang boleh tersisa.
const RAW_PALETTE =
  /\b(?:bg|text|border|from|to|via|ring|fill|stroke|divide|shadow|placeholder)-(?:slate|gray|zinc|neutral|stone|indigo|blue|violet|purple|sky|cyan|teal|emerald|green|red|rose|orange|amber|yellow)-\d{2,3}\b/g;

function rawPalette(source) {
  return [...new Set(source.match(RAW_PALETTE) ?? [])];
}

test("garis loading global memakai token Ritma, bukan indigo", () => {
  const loadingBar = read("src/app/components/ui/LoadingBar.tsx");
  assert.deepEqual(rawPalette(loadingBar), []);
  assert.match(loadingBar, /bg-brand-lime|bg-action-ink/);
});

test("kotak memuat (Skeletons) memakai token Ritma", () => {
  assert.deepEqual(rawPalette(read("src/app/components/Skeletons.tsx")), []);
});

test("spanduk Mode Cermin memakai token peringatan Ritma", () => {
  const banner = read("src/app/components/MirrorModeBanner.tsx");
  assert.deepEqual(rawPalette(banner), []);
  assert.match(banner, /bg-warning-bg/);
  assert.match(banner, /text-warning-text/);
  assert.doesNotMatch(banner, /A11Y\.focusRing\.default/, "cincin fokus indigo lama");
});

const STATUS_PAGES =["app/not-found.tsx", "app/forbidden.tsx", "app/error.tsx"];

test("halaman 404, 403, error, dan layar memuat global memakai token Ritma", () => {
  for (const file of [...STATUS_PAGES, "app/loading.tsx"]) {
    const source = read(file);
    assert.deepEqual(rawPalette(source), [], file);
    assert.doesNotMatch(source, /\bbtn\(/, `${file} masih memakai tombol lama (lib/buttons)`);
  }
});

test("halaman status memakai merek Ritma dan tidak mengklaim hal yang tidak dicek", () => {
  const i18n = read("src/app/i18n.tsx");
  assert.doesNotMatch(i18n, /InsightSphere — /);
  assert.doesNotMatch(i18n, /Data operasional Anda tetap aman|Your operational data is safe/);
  for (const file of STATUS_PAGES) {
    assert.doesNotMatch(read(file), /\.footer"\)/, `${file} masih menampilkan baris kaki lama`);
  }
});

test("menu notifikasi tidak lagi membuka jendela Bagikan tiruan", () => {
  const notifications = read("src/app/components/NotificationCenter.tsx");
  assert.doesNotMatch(notifications, /ExportShareModal/);
  assert.doesNotMatch(notifications, /\bShare2\b/);
  assert.doesNotMatch(notifications, /handleShare/);
  assert.doesNotMatch(notifications, /notif\.share/);
});

// --- Prediksi Stok -----------------------------------------------------------

const view = await import("../../src/app/lib/prediksi-stok-view.ts");
const demo = await import("../../src/app/lib/prediksi-stok-demo.ts");

function prediction(overrides = {}) {
  return {
    id: "log-1",
    store_nbr: 1,
    branch_id: null,
    family: "KERTAS",
    predicted_for_date: "2026-12-28",
    prediction_type: "demand",
    predicted_value: 120,
    actual_value: null,
    recommended_stock: 150,
    safety_stock_buffer: null,
    safety_stock_source: null,
    reasoning_text: "",
    model_version: null,
    horizon_days: 7,
    product_id: null,
    prediction_level: "family",
    created_at: "2026-12-21T00:00:00Z",
    ...overrides,
  };
}

test("baris prediksi asli tidak mengarang stok dan keyakinan", () => {
  const row = view.mapApiPrediction(prediction(), 0);
  assert.equal(row.rowKey, "log-1");
  assert.equal(row.stock, null, "API prediksi tidak membawa stok; jangan tulis 0");
  assert.equal(row.confidence, null, "tanpa angka aktual, keyakinan tidak diketahui");
  assert.equal(row.forecast7d, 150);
  assert.equal(row.category, "KERTAS");
});

test("keyakinan dihitung dari angka aktual kalau ada", () => {
  const row = view.mapApiPrediction(prediction({ predicted_value: 90, actual_value: 100 }), 0);
  assert.equal(row.confidence, 90);
});

test("selisih stok hanya ditandai kalau stoknya diketahui", () => {
  assert.equal(view.hasStockGap({ stock: null }, 150), false);
  assert.equal(view.hasStockGap({ stock: 40 }, 150), true);
  assert.equal(view.hasStockGap({ stock: 200 }, 150), false);
});

test("tanpa prediksi asli, tidak ada baris, kategori, atau grafik", () => {
  assert.deepEqual(view.buildForecastRows([]), []);
  assert.deepEqual(view.buildCategoryTotals([]), []);
  assert.deepEqual(view.categoriesOf([]), []);
});

test("total per kategori dijumlah dari prediksi asli", () => {
  const totals = view.buildCategoryTotals([
    prediction({ id: "a", family: "KERTAS", recommended_stock: 100 }),
    prediction({ id: "b", family: "KERTAS", recommended_stock: 50 }),
    prediction({ id: "c", family: "TINTA", recommended_stock: null, predicted_value: 30.4 }),
  ]);
  assert.deepEqual(totals, [
    { name: "KERTAS", next: 150 },
    { name: "TINTA", next: 30 },
  ]);
});

test("pilihan kategori diambil dari baris yang ada", () => {
  const rows = view.buildForecastRows([
    prediction({ id: "a", family: "TINTA" }),
    prediction({ id: "b", family: "KERTAS" }),
    prediction({ id: "c", family: "TINTA" }),
  ]);
  assert.deepEqual(view.categoriesOf(rows), ["TINTA", "KERTAS"]);
});

test("data contoh Prediksi Stok hanya ada di modul demo", () => {
  const page = read("src/app/components/pages/PrediksiStokPage.tsx");
  for (const fake of ["Beras Premium", "94.3%", "128.4k", "XGBoost Ensemble", "14 APR 26", "21 APR 26", '"Sembako", "Minuman"']) {
    assert.ok(!page.includes(fake), `halaman masih memuat data karangan: ${fake}`);
  }
  const t = (key) => key;
  assert.ok(demo.demoForecastRows(t).some((row) => row.name === "Beras Premium 5kg"));
  assert.ok(demo.demoWeeklyDemand(t).length > 0);
  assert.ok(demo.demoCategoryTotals(t).length > 0);
});

test("halaman Prediksi Stok memilih data demo hanya saat mode demo menyala", () => {
  const page = read("src/app/components/pages/PrediksiStokPage.tsx");
  assert.match(page, /const demoMode = isDemoDataEnabled\(\);/);
  assert.match(page, /demoMode \? demoForecastRows\(t\) : buildForecastRows\(apiPredictions\)/);
  assert.match(page, /demoMode \? demoCategoryTotals\(t\) : buildCategoryTotals\(apiPredictions\)/);
  assert.match(page, /demoMode \? demoWeeklyDemand\(t\) : \[\]/);

  // Spanduk "Kritis" dan panel "Info Model" berisi angka karangan: hanya untuk demo.
  for (const key of ['t("pred.alert.critical")', 't("pred.info.title")']) {
    const at = page.indexOf(key);
    assert.ok(at > 0, `${key} tidak ditemukan`);
    const before = page.slice(Math.max(0, at - 1200), at);
    assert.match(before, /\{demoMode && \(/, `${key} harus berada di dalam blok demoMode`);
  }
});

test("stok dan keyakinan yang tidak diketahui ditulis sebagai tanda pisah", () => {
  const page = read("src/app/components/pages/PrediksiStokPage.tsx");
  assert.match(page, /p\.stock === null \? "—"/);
  assert.match(page, /p\.confidence === null \? "—"/);
  assert.match(page, /hasStockGap\(p, forecast\)/);
});
