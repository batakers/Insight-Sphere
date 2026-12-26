// Tautan notifikasi, asal gambar, dan jawaban HTML dari backend (T12-08).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { insideAppLink } from "../../src/app/lib/notification-link.ts";
import { securityHeaders } from "../../security-headers.mjs";

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

test("Tautan notifikasi hanya ke halaman aplikasi ini", () => {
  for (const link of ["/", "/profil", "/riwayat-transaksi?day=2026-12-26"]) assert.equal(insideAppLink(link), link);
  for (const link of [
    null, "", "https://jahat.example", "//jahat.example", "/\\jahat.example", " javascript:alert(1)",
    "javascript:alert(1)", "/profil\njavascript:x", "profil",
  ]) {
    assert.equal(insideAppLink(link), undefined, String(link));
  }
  assert.match(read("src/app/components/NotificationCenter.tsx"), /link: insideAppLink\(n\.action_link\)/);
});

test("Browser hanya memuat gambar dari aplikasi ini dan host yang diizinkan", () => {
  const policy = (hosts) => securityHeaders(hosts).find(({ key }) => key === "Content-Security-Policy").value;
  assert.match(policy(""), /(^|; )img-src 'self' data: blob:(;|$)/);
  assert.match(policy("gambar.toko.id, cdn.toko.id"), /img-src 'self' data: blob: https:\/\/gambar\.toko\.id https:\/\/cdn\.toko\.id/);
  assert.match(policy(""), /object-src 'none'/);
  assert.match(policy(""), /frame-ancestors 'none'/);
  for (const bad of ["*", "evil.example; script-src *", "'unsafe-inline'"]) {
    assert.throws(() => securityHeaders(bad), /IMAGE_HOSTS/, bad);
  }
  assert.match(read("next.config.mjs"), /securityHeaders\(process\.env\.IMAGE_HOSTS\)/);
});

test("Proxy tidak pernah meneruskan halaman HTML backend ke alamat aplikasi", () => {
  assert.match(read("app/api/backend/[...path]/route.ts"), /startsWith\("text\/html"\)/);
});

test("Laporan yang terlalu besar dan server yang sibuk punya pesannya sendiri", () => {
  const page = read("src/app/components/pages/LaporanPage.tsx");
  assert.match(page, /413: "lap\.dl\.too_big"/);
  assert.match(page, /429: "lap\.dl\.waiting"/);
});
