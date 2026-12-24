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

test("kotak memuat dan tautan Lompat ke konten memakai token Ritma", () => {
  for (const file of ["src/app/components/ui/skeleton.tsx", "src/app/components/SkipLink.tsx"]) {
    assert.deepEqual(rawPalette(read(file)), [], file);
  }
});

test("spanduk Mode Cermin memakai token peringatan Ritma", () => {
  const banner = read("src/app/components/MirrorModeBanner.tsx");
  assert.deepEqual(rawPalette(banner), []);
  assert.match(banner, /bg-warning-bg/);
  assert.match(banner, /text-warning-text/);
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
