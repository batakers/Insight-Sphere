import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

// Antrian pekerjaan (SPEC 4.8, T4-02): dibuat saat dibayar di Kasir, lalu maju di papan.

const view = await import("../../src/app/lib/antrian-view.ts");
const layanan = await import("../../src/app/lib/layanan-view.ts");
const { buildReceiptHtml } = await import("../../src/app/lib/pos-receipt.ts");
const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");

const NOW = Date.parse("2026-12-23T14:30:00+07:00");
const at = (time, day = "2026-12-23") => `${day}T${time}:00+07:00`;

/* ---------- Kasir ---------- */

const item = (over = {}) => ({
  product_id: "j", name: "Jilid spiral", price: 15_000, quantity: 1, is_service: true, waiting: true, work_minutes: 60, ...over,
});

test("Antrian: layanan membawa setelan bawaannya ke kasir", () => {
  const [jilid] = layanan.serviceProducts([{ id: "j", sku: "J", name: "Jilid", category: "Jilid", unit: "buku", price: 15_000,
    cost_price: null, needs_waiting: true, work_minutes: 60, tiers: [], off_branches: [] }], 1);
  assert.deepEqual([jilid.waiting, jilid.work_minutes], [true, 60]);
});

test("Antrian: janji selesai mengikuti pekerjaan yang paling lama", () => {
  assert.equal(view.workMinutes([item(), item({ product_id: "f", work_minutes: 10 }), item({ product_id: "x", waiting: false, work_minutes: 900 })]), 60);
  assert.equal(view.workMinutes([item({ work_minutes: null })]), 30, "layanan yang biasanya tidak ditunggu");
  assert.equal(view.workMinutes([item({ waiting: false }), item({ is_service: false })]), null, "tidak ada yang ditunggu");
  assert.equal(view.dueInput(NOW, 60), "2026-12-23T15:30");
});

test("Antrian: nama wajib, nomor HP boleh kosong, dan jam tidak boleh lewat", () => {
  const draft = { name: "Rina", phone: "", dueAt: null };
  assert.deepEqual(view.queueErrors(draft, NOW), {});
  assert.deepEqual(view.queueErrors({ ...draft, name: "  " }, NOW), { name: "required" });
  assert.deepEqual(view.queueErrors({ ...draft, phone: "123" }, NOW), { phone: "invalid" });
  for (const phone of ["0812-3456-7890", "+62 812 3456 7890", "6281234567890"]) assert.deepEqual(view.queueErrors({ ...draft, phone }, NOW), {});
  assert.deepEqual(view.queueErrors({ ...draft, dueAt: "2026-12-23T14:00" }, NOW), { dueAt: "past" });
  assert.deepEqual(view.queueRequest({ name: " Rina ", phone: " ", dueAt: null }), { customer_name: "Rina" });
  assert.deepEqual(view.queueRequest({ name: "Rina", phone: "0812 3456 7890", dueAt: "2026-12-24T10:00" }), {
    customer_name: "Rina", customer_phone: "0812 3456 7890", due_at: "2026-12-24T10:00:00+07:00",
  });
});

test("Struk: nomor antrian dan perkiraan ambil dalam WIB", () => {
  const labels = { title: "Struk", number: "No.", subtotal: "Subtotal", promo: "Promo", discount: "Diskon", total: "TOTAL", cash: "Tunai",
    change: "Kembalian", amountDue: "Kurang", paid: "LUNAS", thanks: "Terima kasih", madeWith: "dibuat dengan", queue: "Antrian", pickup: "ambil ±" };
  const sale = { transactionId: "f1dc341a", total: 15_000, method: "QRIS", lines: [], discount: null, cash: null,
    recordedAt: { date: "2026-12-23", time: "14:30:00" }, queue: { code: "A-033", customerName: "Rina", dueAt: at("15:30") } };
  const html = buildReceiptHtml(sale, labels, "id-ID", new Date(0), String);
  assert.match(html, /<strong>Antrian A-033<\/strong> · ambil ± 15\.30/);
  const tomorrow = buildReceiptHtml({ ...sale, queue: { ...sale.queue, dueAt: at("10:00", "2026-12-24") } }, labels, "id-ID", new Date(0), String);
  assert.match(tomorrow, /ambil ± 24 Des[^<]*10\.00/);
  assert.doesNotMatch(buildReceiptHtml({ ...sale, queue: null }, labels, "id-ID", new Date(0), String), /Antrian/);
});

/* ---------- Papan ---------- */

const order = (over = {}) => ({
  id: "o", transaction_id: "3e7a90c2-0000", code: "A-031", status: "working", customer_name: "Bu Wati", customer_phone: null,
  due_at: at("14:05"), day: "2026-12-23", store_nbr: 1, branch_name: "Cempaka Putih", total_amount: 50_000, payment_method: "CASH", manual_message: null,
  jobs: [{ name: "Jilid hard cover", quantity: 2, unit: "buku" }],
  events: [{ status: "waiting", at: at("13:05"), by: "Ayu" }, { status: "working", at: at("13:20"), by: "Dimas" }], ...over,
});

test("Papan: lewat janji hanya untuk yang belum selesai", () => {
  assert.equal(view.lateMinutes(order(), NOW), 25);
  assert.equal(view.lateMinutes(order({ due_at: at("15:00") }), NOW), null);
  assert.equal(view.lateMinutes(order({ status: "ready" }), NOW), null);
});

test("Papan: tab, pencarian, dan kolomnya", () => {
  const rows = [
    order(), order({ id: "b", code: "A-034", customer_name: "Andi", status: "waiting", due_at: at("15:00") }),
    order({ id: "c", code: "A-029", customer_name: "Pak Herman", status: "ready" }), order({ id: "d", code: "A-001", status: "taken" }),
  ];
  assert.deepEqual(view.queueCounts(rows, NOW), { open: 3, late: 1, taken: 1, all: 4 });
  const ids = (tab, query = "") => view.queueColumns(rows, { tab, query }, NOW).map((column) => [column.status, column.orders.map((row) => row.id)]);
  assert.deepEqual(ids("open"), [["waiting", ["b"]], ["working", ["o"]], ["ready", ["c"]]]);
  assert.deepEqual(ids("late"), [["waiting", []], ["working", ["o"]], ["ready", []]]);
  assert.deepEqual(ids("taken"), [["taken", ["d"]]]);
  assert.deepEqual(ids("all", "a-029"), [["waiting", []], ["working", []], ["ready", ["c"]], ["taken", []]]);
  assert.deepEqual(ids("open", "wati")[1], ["working", ["o"]]);
});

test("Papan: maju dan mundur satu langkah", () => {
  assert.deepEqual(["waiting", "working", "ready", "taken", "cancelled"].map(view.nextStatus), ["working", "ready", "taken", null, null]);
  assert.deepEqual(["waiting", "working", "ready", "taken", "cancelled"].map(view.previousStatus), [null, "waiting", "working", "ready", null]);
});

test("Papan: yang siap menunjukkan lama menunggu, dan lebih dari 7 hari diberi tanda", () => {
  const ready = order({ status: "ready", events: [...order().events, { status: "ready", at: at("13:37"), by: "Dimas" }] });
  assert.equal(view.readyMinutes(ready, NOW), 53);
  assert.equal(view.isForgotten(ready, NOW), false);
  assert.equal(view.isForgotten(ready, NOW + 8 * 24 * 60 * 60_000), true);
  assert.equal(view.readyMinutes(order(), NOW), null);
  assert.deepEqual([28, 60, 125, 60 * 24 * 3 + 30].map(view.duration), [{ minutes: 28 }, { hours: 1, minutes: 0 }, { hours: 2, minutes: 5 }, { days: 3 }]);
});

test("Papan: jawaban server yang gagal punya pesannya sendiri", () => {
  const fail = (status, code) => view.classifyQueueError(status, code ? { detail: { code } } : null);
  assert.deepEqual([fail(409, "ANTRIAN_SUDAH_BERUBAH"), fail(404, "ANTRIAN_TIDAK_ADA"), fail(401), fail(0), fail(500)],
    ["changed", "not_found", "session", "network", "server"]);
});

test("Kasir: antrian yang mendesak tampil dulu, paling banyak delapan", () => {
  const rows = [
    order({ id: "nanti", status: "waiting", due_at: at("18:00") }), order({ id: "siap", status: "ready" }),
    order({ id: "lewat", status: "working", due_at: at("14:05") }), order({ id: "diambil", status: "taken" }),
  ];
  assert.deepEqual(view.stripOrders(rows, NOW).map((row) => row.id), ["lewat", "siap", "nanti"]);
  assert.equal(view.stripOrders(Array.from({ length: 12 }, (_, i) => order({ id: String(i) })), NOW).length, 8);
  assert.match(read("src/app/components/pages/KasirPage.tsx"), /<QueueStrip/);
});

test("Riwayat: nomor antrian di daftar, dan perjalanannya di panel", async () => {
  const { buildTransactionRows } = await import("../../src/app/lib/riwayat-view.ts");
  const sale = { id: "f1dc341a", time: "14:31:00", date: "2026-12-23", cashier_name: null, store_nbr: 1, branch_name: null, payment_method: "CASH",
    subtotal_amount: 1, promo_amount: 0, discount_pct: 0, discount_amount: 0, total_amount: 1, refunded_amount: 0, queue_code: "A-033" };
  assert.equal(buildTransactionRows([sale])[0].queue, "A-033");
  assert.equal(buildTransactionRows([{ ...sale, queue_code: null }])[0].queue, null);
  assert.match(read("src/app/components/riwayat/RiwayatDetail.tsx"), /<QueueTimeline/);
});

test("WhatsApp: tanda di kartu mengikuti langkahnya sekarang", () => {
  const phone = { customer_phone: "6281234567890" };
  const messages = [{ kind: "created", status: "sent", at: at("13:05") }];
  const state = (over) => view.messageState(order({ messages: [], ...over }));
  assert.equal(state({}), "none");
  assert.equal(state({ ...phone, messages }), "sent");
  assert.equal(state({ ...phone, messages, status: "ready" }), "noted", "pesan selesai belum tercatat");
  assert.equal(state({ ...phone, messages: [...messages, { kind: "ready", status: "failed", at: at("14:00") }], status: "ready" }), "failed");
  assert.equal(state({ ...phone, messages, status: "taken" }), null);
});

test("WhatsApp: tombol Kabari hanya kalau Fonnte tidak mengirimnya", () => {
  const needs = (status) => view.needsManualMessage(order({ customer_phone: "6281", messages: [{ kind: "created", status, at: at("13:05") }] }));
  assert.deepEqual(["pending", "sent", "failed", "noted", "manual"].map(needs), [false, false, true, true, true]);
  assert.equal(view.needsManualMessage(order({ messages: [] })), false, "tanpa nomor");
  assert.equal(view.whatsappUrl("6281", "Halo Kak & kawan"), "https://wa.me/6281?text=Halo%20Kak%20%26%20kawan");
  assert.match(read("src/app/components/antrian/QueueDetail.tsx"), /order\.manual_message/, "teksnya dari server");
});

test("Demo: nomor HP tidak disimpan, dan Kabari membuka WhatsApp tanpa nomor tujuan", () => {
  const shared = order({ messages: [], manual_message: { kind: "created", text: "Halo Kak Rina" } });
  assert.equal(view.messageState(shared), "noted");
  assert.equal(view.needsManualMessage(shared), true);
  assert.equal(view.whatsappUrl(null, "Halo"), "https://wa.me/?text=Halo");
  assert.doesNotMatch(read("src/app/components/antrian/QueueDetail.tsx"), /manual && order\.customer_phone/);
});

test("Demo: kasir membaca bahwa pengunjung lain bisa melihat nama yang diketik", () => {
  const fields = read("src/app/components/pos/QueueFields.tsx");
  assert.match(fields, /"kasir\.queue\.demo_name"/);
  assert.match(fields, /"kasir\.queue\.demo_phone"/);
  assert.match(read("src/app/components/pages/KasirPage.tsx"), /demo: user\?\.isDemo \?\? false/);
});

test("Pengaturan: tab WhatsApp untuk admin dan pemilik, tanpa isian token", () => {
  assert.match(read("src/app/components/pages/PengaturanPage.tsx"), /\{ id: "whatsapp" as const/);
  assert.doesNotMatch(read("src/app/components/settings/WhatsappPanel.tsx"), /<input|type="password"/);
});

/* ---------- Layar ---------- */

const files = [
  ...readdirSync(join(root, "src/app/components/antrian")).map((name) => ({ name, source: read(`src/app/components/antrian/${name}`) })),
  { name: "AntrianPage.tsx", source: read("src/app/components/pages/AntrianPage.tsx") },
  { name: "antrian-ui.ts", source: read("src/app/lib/antrian-ui.ts") },
];

test("Antrian: semua pegawai membukanya dari menu, dan kasir mengirim nama serta barisnya", () => {
  assert.match(read("src/app/routes.tsx"), /id: "queue",[\s\S]{0,160}allowedRoles: ROLE_SETS\.all/);
  assert.match(read("src/app/lib/nav-menu.ts"), /routeId: "queue"/);
  const checkout = read("src/app/hooks/useCheckout.ts");
  assert.match(checkout, /queued: true/);
  assert.match(checkout, /queue: queue/);
  assert.match(read("src/app/components/pages/KasirPage.tsx"), /queueErrors\(queueDraft/);
});

test("Antrian: token Ritma dan semua teks ada dalam dua bahasa", () => {
  const used = new Set();
  for (const { name, source } of files) {
    assert.doesNotMatch(source, /\b(?:bg|text|border|ring)-(?:slate|gray|zinc|red|green|blue|amber|rose|emerald|indigo)-\d{2,3}\b/, name);
    assert.doesNotMatch(source, /#[0-9a-fA-F]{6}\b|text-\[\d+px\]|aria-label="[^"]+"|["'`]\/api\//, name);
    for (const match of source.matchAll(/["`](antrian\.[a-z_.]+)["`]/g)) used.add(match[1]);
  }
  for (const code of ["changed", "not_found", "forbidden", "session", "network", "server"]) used.add(`antrian.error.${code}`);
  for (const code of ["open", "late", "taken", "all"]) used.add(`antrian.tab.${code}`);
  for (const code of ["none", "pending", "sent", "failed", "noted", "manual"]) used.add(`antrian.wa.${code}`);
  for (const code of ["waiting", "working", "ready", "taken", "cancelled"]) used.add(`antrian.status.${code}`);
  for (const code of ["waiting", "working", "ready", "taken", "cancelled"]) used.add(`antrian.event.${code}`);
  for (const code of ["working", "ready", "taken"]) used.add(`antrian.next.${code}`);
  const i18n = read("src/app/i18n.tsx");
  const enStart = i18n.indexOf("\n  EN: {");
  const keysIn = (block) => [...new Set([...block.matchAll(/"(antrian\.[^"]+)":/g)].map((match) => match[1]))].sort();
  assert.deepEqual(keysIn(i18n.slice(0, enStart)), [...used].sort());
  assert.deepEqual(keysIn(i18n.slice(enStart)), [...used].sort());
});
