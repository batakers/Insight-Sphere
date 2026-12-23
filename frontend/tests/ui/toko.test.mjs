import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

// Pengaturan toko dan struk (SPEC 4.15, T4-07).

const view = await import("../../src/app/lib/toko-view.ts");
const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");

const saved = {
  store_name: "Lisna Fotocopy Digital", receipt_name: "", receipt_thanks: "",
  receipt_show_cashier: true, receipt_auto_print: false, updated_at: null, updated_by_name: null,
};
const sale = { branchName: "Rawamangun", cashierName: "Ayu" };

test("Toko: kepala struk memakai nama di struk, lalu nama toko, lalu judul bawaan", () => {
  assert.equal(view.receiptStore(saved, sale).storeName, "Lisna Fotocopy Digital");
  assert.equal(view.receiptStore({ ...saved, receipt_name: " Lisna " }, sale).storeName, "Lisna");
  assert.equal(view.receiptStore({ ...saved, store_name: " " }, sale).storeName, null);
  assert.deepEqual(view.receiptStore(null, sale), { storeName: null, ...sale, thanks: null });
});

test("Toko: nama kasir dan kalimat penutup mengikuti pengaturan", () => {
  const store = view.receiptStore({ ...saved, receipt_show_cashier: false, receipt_thanks: "Sampai jumpa" }, sale);
  assert.deepEqual([store.cashierName, store.branchName, store.thanks], [null, "Rawamangun", "Sampai jumpa"]);
});

test("Toko: tombol Simpan hanya menyala kalau ada yang berubah", () => {
  const form = view.settingsForm(saved);
  assert.deepEqual(view.changedSettings(saved, form), []);
  assert.deepEqual(view.changedSettings(saved, { ...form, store_name: "Lisna Fotocopy Digital  " }), []);
  assert.deepEqual(view.changedSettings(saved, { ...form, receipt_auto_print: true }), ["receipt_auto_print"]);
});

test("Toko: struk sukses bayar dan cetak ulang memakai pengaturan yang sama", () => {
  for (const page of ["KasirPage", "TransactionHistoryPage"]) {
    const source = read(`src/app/components/pages/${page}.tsx`);
    assert.match(source, /useStoreSettings\(/, page);
    assert.match(source, /receiptStore\(settings,/, page);
  }
  assert.match(read("src/app/components/pos/PaymentModal.tsx"), /if \(!autoPrint \|\| printed\.current\) return;/);
});

test("Toko: tabnya hanya untuk admin dan pemilik, dan layar masuk tidak menunggu nama toko", () => {
  assert.match(read("src/app/components/pages/PengaturanPage.tsx"), /hasRole\(ROLE_SETS\.adminOwner, role\)/);
  assert.match(read("app/login/page.tsx"), /usePublicStoreName\(\)/);
});

test("Toko: semua teks ada dalam bahasa Indonesia dan Inggris, dan semuanya dipakai", () => {
  const panel = read("src/app/components/settings/TokoStrukPanel.tsx");
  const used = new Set([...panel.matchAll(/["`](toko\.[a-z_.]+)["`]/g)].map((match) => match[1]));
  used.add("toko.tab");
  for (const name of ["store_name", "receipt_name", "receipt_thanks"]) used.add(`toko.${name}`).add(`toko.${name}_help`);
  for (const rule of ["timezone", "rounding", "methods", "paper"]) used.add(`toko.fixed.${rule}`).add(`toko.fixed.${rule}_value`);
  for (const reason of ["forbidden", "session", "network", "server"]) used.add(`toko.error.${reason}`);
  const i18n = read("src/app/i18n.tsx");
  const enStart = i18n.indexOf("\n  EN: {");
  const keysIn = (block) => [...block.matchAll(/"(toko\.[^"]+)":/g)].map((match) => match[1]).sort();
  assert.deepEqual(keysIn(i18n.slice(0, enStart)), [...used].sort());
  assert.deepEqual(keysIn(i18n.slice(enStart)), [...used].sort());
});
