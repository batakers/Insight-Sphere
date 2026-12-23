// Masuk demo dan server yang sedang bangun (SPEC 4.14, T5-11).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");
const demo = await import("../../src/app/lib/demo-account.ts");
const wake = await import("../../src/app/lib/server-wake.ts");

test("server: diam sebentar dulu, lalu bangun, lalu tidak menjawab", () => {
  const state = (answered, waitedMs) => wake.serverState({ answered, waitedMs });
  assert.equal(state(true, 0), "ready");
  assert.equal(state(true, 90_000), "ready");
  assert.equal(state(false, 0), "checking");
  assert.equal(state(false, wake.WAKING_AFTER_MS - 1), "checking");
  assert.equal(state(false, wake.WAKING_AFTER_MS), "waking");
  assert.equal(state(false, wake.DOWN_AFTER_MS), "down");
  // Render butuh sekitar satu menit, jadi pesan "tidak menjawab" tidak boleh lebih cepat dari itu.
  assert.ok(wake.WAKING_AFTER_MS <= 3_000 && wake.DOWN_AFTER_MS >= 90_000);
});

test("akun demo di tampilan sama dengan di server, dan admin tidak termasuk", () => {
  const backend = read("../backend/domains/identity/demo.py");
  assert.match(backend, new RegExp(`DEMO_PIN = "${demo.DEMO_PIN}"`));
  assert.match(backend, new RegExp(`ROLE_OWNER: "${demo.DEMO_APPROVER}"`));
  assert.deepEqual([...demo.DEMO_ROLES].sort(), ["cashier", "inventory_manager", "owner"]);
});

test("tombol demo hanya tampil kalau server mengatakan ini demo", () => {
  const page = read("app/login/page.tsx");
  assert.match(page, /store\.isDemo && \(?\s*<DemoSignIn/);
  assert.match(page, /<ServerNotice state=\{store\.server\}/);
  const route = read("app/api/auth/demo-login/route.ts");
  assert.match(route, /\/auth\/demo-login/);
  assert.match(route, /completeSignIn\(/);
});

test("Profil akun demo terkunci, dan persetujuan atasan memberi tahu PIN demo", () => {
  const profil = read("src/app/components/pages/ProfilPage.tsx");
  assert.match(profil, /<DataDiriCard[^>]*locked=\{me\.is_demo\}/s);
  assert.match(profil, /<SecurityCard[^>]*locked=\{me\.is_demo\}/s);
  assert.match(read("src/app/components/pos/ApproverFields.tsx"), /user\?\.isDemo/);
});

test("semua teksnya ada dalam bahasa Indonesia dan Inggris", () => {
  const i18n = read("src/app/i18n.tsx");
  const [id, en] = i18n.split("\n  EN: {");
  const used = new Set();
  for (const file of ["app/login/page.tsx", "src/app/components/auth/DemoSignIn.tsx", "src/app/components/auth/ServerNotice.tsx",
    "src/app/components/pages/ProfilPage.tsx", "src/app/components/pos/ApproverFields.tsx"]) {
    for (const match of read(file).matchAll(/["`]((?:auth\.demo|auth\.server|profil\.demo|kasir\.demo)[a-z_.]*)["`]/g)) used.add(match[1]);
  }
  for (const role of demo.DEMO_ROLES) used.add(`auth.demo.${role}`);
  for (const state of ["waking", "down"]) used.add(`auth.server.${state}`);
  assert.ok(used.size >= 8, [...used].join());
  for (const key of used) for (const block of [id, en]) assert.ok(block.includes(`"${key}":`), key);
});
