import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

// Struk digital (SPEC 4.9, T4-08): QR dan Kirim WA setelah bayar, dan halaman untuk pembeli tanpa login.

const share = await import("../../src/app/lib/receipt-share.ts");
const routePolicy = await import("../../src/app/lib/route-policy.ts");
const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");

test("Struk digital: tautan memakai alamat aplikasi dan kode acaknya", () => {
  assert.equal(share.receiptLink("https://kasir.contoh.id", "aB3-_x"), "https://kasir.contoh.id/struk/aB3-_x");
});

test("Kirim WA: teks siap kirim, langsung ke nomornya kalau ada", () => {
  const link = "https://kasir.contoh.id/struk/abc";
  const url = new URL(share.whatsappReceiptUrl({ store: "Toko Contoh", link, phone: "6281234567890" }));
  assert.equal(url.origin + url.pathname, "https://wa.me/6281234567890");
  assert.equal(url.searchParams.get("text"), `Halo Kak, ini struk belanja di Toko Contoh: ${link}`);
  assert.equal(new URL(share.whatsappReceiptUrl({ store: "", link, phone: null })).pathname, "/");
  assert.match(new URL(share.whatsappReceiptUrl({ store: "", link, phone: null })).searchParams.get("text"), /^Halo Kak, ini struk belanja kamu: /);
});

test("Struk digital: bisa dikirim lagi dari Riwayat selama 30 hari", () => {
  const sale = { receipt_code: "abc", date: "2026-12-23" };
  assert.equal(share.canShareReceipt(sale, Date.parse("2027-01-22T23:00:00+07:00")), true);
  assert.equal(share.canShareReceipt(sale, Date.parse("2027-01-23T00:30:00+07:00")), false);
  assert.equal(share.canShareReceipt({ ...sale, receipt_code: null }, Date.parse("2026-12-23T12:00:00+07:00")), false);
});

test("Halaman struk: publik, tanpa menu aplikasi, dan tidak masuk mesin pencari", () => {
  assert.equal(routePolicy.isPublicPath("/struk/abc"), true);
  assert.equal(routePolicy.getShellMode("/struk/abc"), "public");
  assert.equal(routePolicy.shouldHydrateAuth("/struk/abc"), false);
  const page = read("app/struk/[code]/page.tsx");
  assert.match(page, /index: false/);
  assert.match(page, /referrer: "no-referrer"/);
  const route = read("app/api/receipts/[code]/route.ts");
  assert.match(route, /encodeURIComponent\(code\)/);
  assert.match(route, /no-store/);
});

test("Halaman struk: tidak meminta nama atau nomor pembeli", () => {
  const view = read("src/app/components/struk/DigitalReceipt.tsx") + read("src/app/lib/receipt-share.ts");
  assert.doesNotMatch(view, /customer_name|customer_phone/);
});

test("Layar sukses dan Riwayat: QR dan tombol Kirim WA", () => {
  assert.match(read("src/app/components/pos/PaymentModal.tsx"), /<ReceiptShare/);
  assert.match(read("src/app/components/pos/ReceiptShare.tsx"), /<QRCodeSVG/);
  assert.match(read("src/app/components/riwayat/RiwayatDetail.tsx"), /canShareReceipt\(/);
});

test("Struk digital: token Ritma dan semua teks ada dalam dua bahasa", () => {
  const used = new Set();
  for (const path of ["src/app/components/struk/DigitalReceipt.tsx", "src/app/components/struk/DigitalReceiptPage.tsx", "src/app/components/pos/ReceiptShare.tsx"]) {
    const source = read(path);
    assert.doesNotMatch(source, /\b(?:bg|text|border|ring)-(?:slate|gray|zinc|red|green|blue|amber|rose|emerald|indigo)-\d{2,3}\b/, path);
    for (const match of source.matchAll(/["`](struk\.[a-z_.]+)["`]/g)) used.add(match[1]);
  }
  const i18n = read("src/app/i18n.tsx");
  const enStart = i18n.indexOf("\n  EN: {");
  const keysIn = (block) => [...new Set([...block.matchAll(/"(struk\.[^"]+)":/g)].map((match) => match[1]))].sort();
  assert.deepEqual(keysIn(i18n.slice(0, enStart)), [...used].sort());
  assert.deepEqual(keysIn(i18n.slice(enStart)), [...used].sort());
});
