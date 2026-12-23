import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");

test("Sidebar group separator memilih border lebih solid saat collapsed", () => {
  // R2 (Ritma): saat lebar, kelompok menu dipisah label kecil tanpa garis.
  // Saat diciutkan, label hilang dan diganti garis border.panel yang solid.
  // Daftar menu pindah ke SidebarNav, yang dipakai desktop dan HP (23 Des 2026).
  const sidebar = read("src/app/components/SidebarNav.tsx");
  const nav = read("src/app/lib/nav.ts");
  assert.match(
    sidebar,
    /collapsed\s*\?\s*\(?\s*<div[^>]*SIDEBAR\.groupDivider[\s\S]*?:\s*\(?\s*<p[^>]*SIDEBAR\.groupLabel/,
  );
  assert.match(nav, /groupDivider:\s*"[^"]*border-t border-border-panel/);
  assert.doesNotMatch(nav, /groupLabel:\s*"[^"]*border-t/);
});

test("Mirror watermark hidden di mobile dan punya padding kompak di sm+", () => {
  const banner = read("src/app/components/MirrorModeBanner.tsx");
  // <sm: watermark disembunyikan supaya tidak overlap dengan POS mobile cart bar
  // (KasirPage `fixed inset-x-3 bottom-[...]` di breakpoint < xl). Banner top tetap muncul.
  assert.match(banner, /"hidden sm:block"/);
  assert.match(banner, /sm:bottom-4 sm:right-4/);
  assert.match(banner, /px-2 py-0\.5 shadow-sm backdrop-blur-sm/);
  assert.match(banner, /sm:px-3 sm:py-1/);
  assert.doesNotMatch(banner, /pointer-events-none fixed bottom-4 right-4 select-none/);
});

test("Login surfaces tidak meninggalkan literal copy ID/EN diluar i18n", () => {
  // R3: PortalTemplate is replaced by the one /login page (SignInForms) and
  // AuthScreen; the old portal pages are deleted (next.config redirects them).
  const pages = [
    "app/login/page.tsx",
    "app/login/forgot-password/page.tsx",
    "app/reset-password/[token]/page.tsx",
    "app/accept-invite/[token]/page.tsx",
    "src/app/components/auth/SignInForms.tsx",
    "src/app/components/auth/AuthScreen.tsx",
    "src/app/components/LoginControls.tsx",
  ];
  for (const path of pages) {
    const source = read(path);
    assert.doesNotMatch(source, /Masukkan username/);
    assert.doesNotMatch(source, /Lupa password\?/);
    assert.doesNotMatch(source, /Sign in to InsightSphere/);
  }
});