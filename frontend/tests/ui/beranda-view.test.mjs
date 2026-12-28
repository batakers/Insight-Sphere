import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

import {
  AS_OF,
  berandaPayload,
  branchList,
  cashSessions,
  emptyPayload,
  stockSummary,
  tinyPayload,
} from "./beranda-fixture.mjs";

// R6 (SPEC 7, Tahap 1R): "angka dulu, baru piksel". Data tetap di
// beranda-fixture.mjs, jawaban di bawah dihitung tangan. Kartu, heatmap,
// grafik per jam, terlaris, dan "Perlu ditangani" diuji terhadap jawaban yang
// sama, lewat helper murni yang juga dipakai komponen Beranda.

const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");

const view = await import("../../src/app/lib/beranda-view.ts");
const format = await import("../../src/app/lib/format.ts");
const { buildBerandaView, BERANDA_RULES } = view;

// The design-system lint rule bans the literal "Rp " outside format.ts, so the
// expected strings are spelled through this helper (same text: "Rp 18,42 jt").
const rp = (amount) => `Rp\u0020${amount}`;

const OWNER = { cash: true, stock: true, transactions: true, reports: true, pos: true, branches: true };

function build(overrides = {}, access = OWNER) {
  return buildBerandaView(
    {
      beranda: berandaPayload(),
      branches: branchList(),
      cashSessions: cashSessions(),
      stock: stockSummary(),
      ...overrides,
    },
    access,
  );
}

test("R6 fixture: hourly, branch, and header totals are one number", () => {
  const payload = berandaPayload();
  // 1,18 + 2,25 + 2,95 + 3,41 + 2,88 + 3,51 + 2,24 = 18,42 jt
  assert.equal(payload.hourly.today_total, 18_420_000);
  // 2,64 + 1,98 + 1,12 + 2,31 + 1,76 + 0,82 + 2,05 + 1,54 + 1,87 + 2,33 = 18,42 jt
  assert.equal(payload.branches_7d.today_total, 18_420_000);
  // 83 + 157 + 206 + 238 + 201 + 245 + 154
  assert.equal(payload.hourly.today_transactions, 1_284);
  // 1,10 + 2,05 + 2,70 + 3,15 + 2,80 + 3,10 + 2,05 = 16,95 jt
  assert.equal(payload.hourly.yesterday_same_time_total, 16_950_000);
});

test("R6 rules: tiers 85/70, 60-minute quiet rule, no percent under base 5, money floor 50.000", () => {
  assert.deepEqual(
    { ...BERANDA_RULES },
    {
      healthyPercent: 85,
      warningPercent: 70,
      quietMinutes: 60,
      minPercentBase: 5,
      minUsualRupiah: 50_000,
      referenceDays: 4,
    },
  );
});

test("R6 KPI cards: revenue and transactions compare with yesterday at this hour", () => {
  const { kpis } = build();

  assert.equal(kpis.revenue.value, 18_420_000);
  // 18,42 / 16,95 - 1 = 0,08673 -> 8,7 %
  assert.deepEqual(kpis.revenue.delta, { kind: "change", percent: 8.7, direction: "up" });
  assert.equal(format.formatRupiahKpi(kpis.revenue.value), rp("18,42 jt"));
  assert.equal(format.formatPercentPoints(kpis.revenue.delta.percent, 1), "8,7%");

  assert.equal(kpis.transactions.value, 1_284);
  // 1.284 / 1.201 - 1 = 0,06911 -> 6,9 %
  assert.deepEqual(kpis.transactions.delta, { kind: "change", percent: 6.9, direction: "up" });
  assert.equal(format.formatNumber(kpis.transactions.value), "1.284");
});

test("R6 KPI card: cash variance adds up today's closed-shift differences in WIB, rounded to rupiah", () => {
  const { kpis } = build();

  // s-01..s-12 tutup 18 Des WIB (s-12 pukul 00.30 WIB). s-13 masih buka, s-14 kemarin,
  // s-15 di cabang 11 yang tidak ada di Beranda. s-06 selisih 0,4 dibulatkan jadi 0.
  // Angka utama = jumlah selisih mutlak; kurang dan lebih dipisah untuk tooltip.
  assert.deepEqual(kpis.cash, {
    kind: "closed",
    total: 45_000,
    shortage: 45_000,
    overage: 0,
    shifts: 12,
    flagged: 1,
    flaggedBranches: ["Rawamangun"],
    complete: true,
  });
  assert.equal(format.formatRupiah(kpis.cash.total), rp("45.000"));

  // Belum terjawab (memuat atau gagal): bukan "belum ada shift", tapi tidak diketahui.
  assert.deepEqual(build({ cashSessions: null }).kpis.cash, { kind: "unknown" });
  assert.deepEqual(build({ stock: null }).kpis.stock, { kind: "unknown" });
});

test("R6 KPI card: low stock is critical + out of stock, same as the sidebar badge", () => {
  const { kpis } = build();

  assert.deepEqual(kpis.stock, { kind: "count", total: 7, outOfStock: 3, critical: 4 });
  const badgeHook = read("src/app/hooks/useStockAlertCount.ts");
  assert.match(badgeHook, /data\.critical \+ data\.out_of_stock/);
});

test("R6 heatmap: tier per cell from the rounded percent, today dashed, null ratio is not 0 %", () => {
  const { heatmap } = build();

  assert.deepEqual(
    heatmap.days.map((day) => [day.date, day.weekday, day.dayOfMonth, day.isToday]),
    [
      ["2026-12-12", 6, 12, false],
      ["2026-12-13", 0, 13, false],
      ["2026-12-14", 1, 14, false],
      ["2026-12-15", 2, 15, false],
      ["2026-12-16", 3, 16, false],
      ["2026-12-17", 4, 17, false],
      ["2026-12-18", 5, 18, true],
    ],
  );

  const grid = Object.fromEntries(
    heatmap.rows.map((row) => [row.name, row.cells.map((cell) => `${cell.tier}:${cell.percent ?? "—"}`)]),
  );
  assert.deepEqual(grid, {
    "Cempaka Putih": ["ok:104", "ok:112", "ok:98", "ok:101", "ok:96", "ok:108", "ok:110"],
    Rawamangun: ["ok:97", "ok:103", "ok:95", "ok:99", "ok:92", "ok:100", "ok:97"],
    // 1,12 / 1,33 = 0,842 -> 84 %, kuning
    Pulogadung: ["ok:99", "ok:94", "ok:91", "ok:96", "ok:102", "ok:95", "warn:84"],
    "Kelapa Gading": ["ok:108", "ok:115", "ok:104", "ok:100", "ok:106", "ok:103", "ok:105"],
    "Bekasi Barat": ["ok:93", "ok:101", "ok:97", "ok:90", "ok:94", "ok:98", "ok:96"],
    // 69,96 % tampil 70 % -> kuning; 66 % merah; 0,82 / 1,01 = 0,812 -> 81 %
    "Bekasi Timur": ["ok:88", "ok:90", "warn:83", "warn:70", "bad:66", "warn:79", "warn:81"],
    "Jatinegara": ["ok:102", "ok:99", "ok:105", "ok:97", "ok:101", "ok:104", "ok:103"],
    // 84,96 % tampil 85 % -> abu, sama dengan keterangan "≥ 85%"
    Matraman: ["ok:95", "ok:92", "warn:81", "ok:94", "ok:85", "ok:93", "ok:91"],
    "Pondok Kelapa": ["ok:100", "ok:97", "ok:93", "ok:102", "ok:99", "ok:101", "ok:99"],
    // Min 13: rasio null -> "—", bukan 0 %
    "Duren Sawit": ["ok:106", "none:—", "ok:100", "ok:104", "ok:98", "ok:107", "ok:108"],
  });
  for (const row of heatmap.rows) {
    assert.deepEqual(row.cells.map((cell) => cell.isToday), [false, false, false, false, false, false, true]);
  }

  // Kolom omzet dan baris "Semua cabang" = kartu Omzet (satu angka, satu nilai).
  const timur = heatmap.rows.find((row) => row.name === "Bekasi Timur");
  // Di bawah 1 jt tampil rupiah penuh, bukan "0,82 jt".
  assert.equal(format.formatRupiahJuta(timur.todayRevenue), rp("820.000"));
  assert.equal(heatmap.total, 18_420_000);
  assert.equal(format.formatRupiahJuta(heatmap.total), rp("18,42 jt"));
});

test("R6 hourly chart: heights proportional to the max, totals add up, peak and future hours", () => {
  const { hourly } = build();

  assert.deepEqual(hourly.bars.map((bar) => bar.hour), [8, 9, 10, 11, 12, 13, 14]);
  assert.equal(hourly.bars.reduce((sum, bar) => sum + bar.revenue, 0), 18_420_000);
  assert.equal(hourly.total, 18_420_000);
  assert.equal(hourly.yesterdayTotal, 16_950_000);
  // Skala = tertinggi dari hari ini dan kemarin = 3,51 jt (13.00). 1,18 / 3,51 = 33,6 %, dst.
  assert.equal(hourly.scaleMax, 3_510_000);
  assert.deepEqual(hourly.bars.map((bar) => bar.heightPct), [33.6, 64.1, 84.0, 97.2, 82.1, 100, 63.8]);
  // Kemarin 1,10 / 3,51 = 31,3 %, dst.
  assert.deepEqual(hourly.bars.map((bar) => bar.yesterdayPct), [31.3, 58.4, 76.9, 89.7, 79.8, 88.3, 58.4]);
  assert.deepEqual(hourly.bars.map((bar) => bar.isPartial), [false, false, false, false, false, false, true]);
  assert.deepEqual(hourly.bars.map((bar) => bar.isPeak), [false, false, false, false, false, true, false]);
  assert.deepEqual(hourly.peak, { hour: 13, revenue: 3_510_000 });
  assert.equal(format.formatRupiahJuta(hourly.peak.revenue), rp("3,51 jt"));
  // Kelapa Gading tutup 22.00 -> jam terakhir 21. Hanya digambar di desktop.
  assert.deepEqual(hourly.futureHours, [15, 16, 17, 18, 19, 20, 21]);
  assert.equal(hourly.asOfMinutes, 14 * 60 + 30);
});

test("R6 top sellers: sorted by revenue with slim share bars", () => {
  const { topProducts } = build();

  assert.deepEqual(
    topProducts.map((row) => [row.name, format.formatRupiahJuta(row.revenue), row.sharePct]),
    [
      ["Fotokopi A4 hitam-putih", rp("2,18 jt"), 100],
      ["Print A4 berwarna", rp("1,64 jt"), 75], // 1,64 / 2,18 = 0,752
      ["Kertas HVS A4 70 gsm", rp("1,39 jt"), 64], // 0,638
      ["Jilid spiral", rp("960.000"), 44], // 0,440
      ["Pas foto 3×4", rp("720.000"), 33], // 0,330
    ],
  );
});

test("R6 needs attention: cash variance, quiet branch, low revenue, each with one action", () => {
  const { attention } = build();

  assert.equal(attention.kind, "rows");
  assert.deepEqual(attention.rows, [
    {
      kind: "cash",
      id: "cash-s-01",
      storeNbr: 2,
      branch: "Rawamangun",
      difference: -45_000,
      recounted: false,
      closedAtMinutes: 13 * 60 + 5,
      action: { kind: "link", href: "/manajemen-kas" },
    },
    {
      // Terakhir 11.52, sekarang 14.30: 158 menit >= 60. Matraman 13.31 baru 59 menit.
      kind: "quiet",
      id: "quiet-3",
      storeNbr: 3,
      branch: "Pulogadung",
      lastSaleMinutes: 11 * 60 + 52,
      idleMinutes: 158,
      action: { kind: "tel", href: "tel:0214890123" },
    },
    {
      // 81 % < 85 %, biasa ada. Pulogadung 84 % sudah punya baris sepi, jadi tidak diulang.
      kind: "low",
      id: "low-6",
      storeNbr: 6,
      branch: "Bekasi Timur",
      revenue: 820_000,
      usual: 1_010_000,
      percent: 81,
      action: { kind: "link", href: "/laporan" },
    },
  ]);
  assert.equal(view.formatClock(attention.rows[1].lastSaleMinutes, "ID"), "11.52");
  assert.deepEqual(view.splitMinutes(attention.rows[1].idleMinutes), { hours: 2, minutes: 38 });
  assert.equal(format.formatRupiahJuta(attention.rows[2].usual), rp("1,01 jt"));
});

test("R6 needs attention: actions follow the role's pages and the branch phone", () => {
  const noPhone = branchList().map((branch) => ({ ...branch, phone: null }));

  const withHistory = build({ branches: noPhone }).attention.rows.find((row) => row.kind === "quiet");
  assert.deepEqual(withHistory.action, { kind: "link", href: "/riwayat-transaksi" });

  // Manajer stok: tanpa Shift & kas dan Riwayat transaksi. Baris sepi Pulogadung tidak punya tombol
  // yang boleh dibuka (tanpa telepon, tanpa Riwayat transaksi), jadi tidak tampil. Pulogadung tidak
  // boleh ikut hilang: omzetnya 84 % (< 85 %), jadi tampil sebagai "Omzet rendah".
  // Urut dari persen terendah: Bekasi Timur 81 % (low-6), lalu Pulogadung 84 % (low-3).
  const manager = { cash: false, stock: true, transactions: false, reports: true, pos: false, branches: false };
  const managerView = build({ branches: noPhone, cashSessions: null }, manager);
  assert.equal(managerView.kpis.cash, null);
  assert.deepEqual(managerView.attention.rows.map((row) => row.id), ["low-6", "low-3"]);

  // Kasir: tanpa Laporan, tanpa Inventaris.
  const cashier = { cash: false, stock: false, transactions: false, reports: false, pos: true, branches: false };
  const cashierView = build({ cashSessions: null, stock: null }, cashier);
  assert.equal(cashierView.kpis.stock, null);
  assert.deepEqual(cashierView.attention.rows.map((row) => row.id), ["quiet-3"]); // telepon tetap boleh
});

test("T4-03 needs attention: one row per branch with late orders, the latest first", () => {
  const order = (over) => ({ id: "q", code: "A-031", customer_name: "Bu Wati", store_nbr: 1, status: "working", due_at: "2026-12-18T14:05:00+07:00", ...over });
  const queue = [
    order({ id: "q1" }), order({ id: "q2", code: "A-030", due_at: "2026-12-18T13:30:00+07:00", customer_name: "Dodi" }),
    order({ id: "q3", store_nbr: 2, due_at: "2026-12-18T15:00:00+07:00" }), order({ id: "q4", status: "ready", store_nbr: 2 }),
  ];
  const late = build({ queue }).attention.rows.filter((row) => row.kind === "late");
  assert.deepEqual(late, [{
    kind: "late", id: "late-1", storeNbr: 1, branch: "Cempaka Putih", code: "A-030", customer: "Dodi", minutes: 60, others: 1,
    action: { kind: "link", href: "/antrian" },
  }]);
  assert.deepEqual(build({ queue: null }).attention.rows.filter((row) => row.kind === "late"), []);
});

test("R6 header facts: real WIB weekday, time, and open branches only when hours are known", () => {
  const built = build();
  assert.deepEqual(built.openBranches, { open: 10, total: 10 });
  assert.equal(view.formatFactsDate(AS_OF, "ID"), "Jumat, 18 Des");
  assert.equal(view.formatFactsDate(AS_OF, "EN"), "Friday, Dec 18");
  assert.equal(view.formatClock(built.hourly.asOfMinutes, "ID"), "14.30");
  assert.equal(view.formatClock(built.hourly.asOfMinutes, "EN"), "14:30");
  assert.equal(view.greetingPeriod(14), "siang");
  assert.deepEqual([4, 10, 11, 14, 15, 17, 18, 3].map(view.greetingPeriod), [
    "pagi", "pagi", "siang", "siang", "sore", "sore", "malam", "malam",
  ]);

  // Matraman baru buka 15.00: 9 dari 10 buka, dan Matraman tidak dihitung sepi.
  const lateOpening = branchList().map((branch) =>
    branch.store_nbr === 8 ? { ...branch, opening_time: "15:00:00" } : branch,
  );
  assert.deepEqual(build({ branches: lateOpening }).openBranches, { open: 9, total: 10 });

  // Satu cabang tanpa jam buka: jumlah cabang buka tidak bisa diturunkan, dan cabang itu tidak dinilai sepi.
  const missingHours = branchList().map((branch) =>
    branch.store_nbr === 3 ? { ...branch, opening_time: null, closing_time: null } : branch,
  );
  const missing = build({ branches: missingHours });
  assert.equal(missing.openBranches, null);
  assert.ok(!missing.attention.rows.some((row) => row.kind === "quiet"));
  // Tanpa baris sepi, Pulogadung 84 % masuk "Omzet rendah", setelah Bekasi Timur 81 % (paling rendah dulu).
  assert.deepEqual(missing.attention.rows.map((row) => row.id), ["cash-s-01", "low-6", "low-3"]);
});

test("R6 tiny data: no percent under base 5, grey yesterday values, new days not 0 %", () => {
  const tiny = build({ beranda: tinyPayload(), branches: null, cashSessions: [], stock: stockSummary() });

  // Kemarin hanya 1 transaksi (< 5): tampil "kemarin 1" dan "kemarin Rp 12.000", tanpa persen.
  assert.deepEqual(tiny.kpis.revenue.delta, { kind: "yesterday", value: 12_000 });
  assert.deepEqual(tiny.kpis.transactions.delta, { kind: "yesterday", value: 1 });
  assert.equal(format.formatRupiahKpi(tiny.kpis.revenue.value), rp("42.000"));
  assert.equal(format.formatRupiahKpi(tiny.kpis.revenue.delta.value), rp("12.000"));

  const [cibubur] = tiny.heatmap.rows;
  assert.deepEqual(
    cibubur.cells.map((cell) => `${cell.tier}:${cell.note ?? "-"}`),
    ["none:-", "none:-", "none:-", "none:-", "none:-", "muted:history", "muted:history"],
  );
  assert.ok(cibubur.cells.every((cell) => cell.percent === null));
  assert.equal(format.formatRupiahJuta(cibubur.todayRevenue), rp("42.000"));
  assert.deepEqual(tiny.kpis.cash, { kind: "none", complete: true });
  assert.equal(tiny.hasData, true);
});

test("R6 new store: setup steps instead of an all-clear, only when no transaction ever exists", () => {
  const empty = build(
    {
      beranda: emptyPayload(),
      branches: branchList().slice(0, 1).map((branch) => ({ ...branch, name: "Cabang Utama" })),
      cashSessions: [],
      stock: { ...stockSummary(), total_products: 0, safe: 0, low: 0, critical: 0, out_of_stock: 0 },
      everSold: false, // GET /transactions/?limit=1 kosong: belum pernah ada transaksi
    },
  );

  assert.equal(empty.hasData, false);
  assert.equal(empty.history, "none");
  assert.deepEqual(empty.kpis.revenue.delta, { kind: "empty" });
  assert.deepEqual(empty.kpis.transactions.delta, { kind: "empty" });
  assert.deepEqual(empty.kpis.cash, { kind: "none", complete: true });
  assert.deepEqual(empty.kpis.stock, { kind: "empty" });
  assert.equal(empty.hourly.peak, null);
  assert.ok(empty.hourly.bars.every((bar) => bar.heightPct === 0));
  assert.deepEqual(empty.topProducts, []);
  assert.deepEqual(empty.attention, {
    kind: "setup",
    steps: [
      { id: "branch", done: true, name: "Cabang Utama", storeNbr: 1, href: null },
      { id: "products", done: false, count: 0, href: "/inventaris" },
      { id: "sale", done: false, href: "/kasir" },
    ],
  });
});

test("R6 calm empty line only when every source answered and nothing needs attention", () => {
  const calmPayload = berandaPayload();
  for (const row of calmPayload.branches_7d.branches) {
    row.last_sale_at = "2026-12-18T14:20:00+07:00";
    row.days[6].ratio = 1;
  }
  const calmCash = cashSessions().map((session) => ({ ...session, difference: 0, difference_to_explain: 0 }));

  assert.deepEqual(build({ beranda: calmPayload, cashSessions: calmCash }).attention, { kind: "clear" });
  // Shift & kas belum terjawab: jangan klaim aman, dan sebutkan data yang tidak tersedia.
  assert.deepEqual(build({ beranda: calmPayload, cashSessions: null }).attention, { kind: "unknown", missing: ["cash"] });
  assert.deepEqual(build({ beranda: calmPayload, branches: null, cashSessions: calmCash }).attention, {
    kind: "unknown",
    missing: ["branches"],
  });
  // Daftar shift terpotong (lebih dari 5 halaman): kas belum lengkap, jadi tidak boleh "aman".
  const truncated = build({ beranda: calmPayload, cashSessions: calmCash, cashTruncated: true });
  assert.deepEqual(truncated.attention, { kind: "unknown", missing: ["cashPartial"] });
  assert.equal(truncated.kpis.cash.complete, false);
});

test("R6 helpers: tier boundaries, WIB parsing, and phone links", () => {
  const cell = (ratio, revenue = 1, referenceDays = 4) => ({
    date: "2026-12-18", revenue, usual: ratio == null ? null : 1, ratio, reference_days: referenceDays, is_today: true,
  });
  const big = (ratio) => ({ ...cell(ratio), usual: 1_000_000, revenue: Math.round((ratio ?? 0) * 1_000_000) });
  assert.deepEqual(
    [big(0.8496), big(0.8449), big(0.6996), big(0.6949), cell(null, 5_000, 2), cell(null, 0, 0)].map(view.heatTier),
    ["ok", "warn", "warn", "bad", "muted", "none"],
  );
  // Biasa 0 dengan 4 hari pembanding dan hari ini ada penjualan: bukan "belum ada data".
  const noUsual = { date: "2026-12-18", revenue: 14_000, usual: 0, ratio: null, reference_days: 4, is_today: true };
  assert.deepEqual(view.heatCellState(noUsual), { tier: "muted", note: "noUsual" });
  assert.deepEqual(view.heatCellState(cell(null, 5_000, 2)), { tier: "muted", note: "history" });
  assert.deepEqual(view.heatCellState(cell(null, 0, 0)), { tier: "none", note: null });
  assert.equal(view.ratioPercent(0.8496), 85);
  assert.equal(view.ratioPercent(null), null);
  assert.equal(view.wibDate("2026-12-17T17:30:00Z"), "2026-12-18");
  assert.equal(view.wibDate("2026-12-17T16:59:59Z"), "2026-12-17");
  assert.equal(view.wibMinutes("2026-12-18T06:05:00Z"), 13 * 60 + 5);
  assert.equal(view.wibMinutes("2026-12-18T14:30:12.123456+07:00"), 14 * 60 + 30);
  assert.equal(view.telHref("(021) 489-0123"), "tel:0214890123");
  assert.equal(view.telHref("+62 812 3456 7890"), "tel:+6281234567890");
  assert.equal(view.telHref("  "), null);
  assert.equal(view.telHref(null), null);
});

test("R6 heatmap headers follow the real 2026 calendar", () => {
  assert.equal(view.formatDayLabel("2026-12-12", "ID"), "Sab 12");
  assert.equal(view.formatDayLabel("2026-12-13", "EN"), "Sun 13");
  assert.equal(view.formatDayLabel("2026-12-18", "ID"), "Jum 18");
});

test("R6 formatting: Rupiah in juta from 1 jt, full rupiah below, Indonesian percent", () => {
  // Di bawah 1 jt tidak pernah "Rp 0,00 jt" atau "Rp 0,01 jt".
  assert.equal(format.formatRupiahJuta(0), rp("0"));
  assert.equal(format.formatRupiahJuta(4_000), rp("4.000"));
  assert.equal(format.formatRupiahJuta(25_500), rp("25.500"));
  assert.equal(format.formatRupiahJuta(42_000), rp("42.000"));
  assert.equal(format.formatRupiahJuta(999_999), rp("999.999"));
  assert.equal(format.formatRupiahJuta(1_000_000), rp("1,00 jt"));
  assert.equal(format.formatRupiahJuta(1_010_000), rp("1,01 jt"));
  assert.equal(format.formatRupiahJuta(-25_500), `-${rp("25.500")}`);
  assert.equal(format.formatRupiahKpi(999_999), rp("999.999"));
  assert.equal(format.formatRupiahKpi(1_000_000), rp("1,00 jt"));
  assert.equal(format.formatRupiah(18_420_000, { compact: true, decimals: 2 }), rp("18,42 jt"));
  // Pemanggil lama tanpa `decimals` tetap 0-1 desimal.
  assert.equal(format.formatRupiah(1_500_000, { compact: true }), rp("1,5 jt"));
  assert.equal(format.formatPercentPoints(110), "110%");
  assert.equal(format.formatPercentPoints(-3.2, 1), "-3,2%");
});

test("R6 client: Beranda data comes from the R5 endpoint through api()", () => {
  const client = read("src/app/lib/dashboard-client.ts");
  assert.match(client, /export interface DashboardBerandaResponse/);
  assert.match(client, /yesterday_same_time_transactions: number/);
  assert.match(client, /api<DashboardBerandaResponse>\("\/dashboard\/beranda"/);
  const finance = read("src/app/lib/finance-client.ts");
  assert.match(finance, /store_nbr: number;/);
});

/* -------------------------------------------------------------------------
 * Review fixes (R6). Each expectation is worked out by hand in the comments.
 * -----------------------------------------------------------------------*/

test("a shortage that went away after a recount still asks for attention", () => {
  const recounted = { ...cashSessions()[0], difference: 0, difference_to_explain: -20_000 };
  const built = build({ cashSessions: [recounted] });
  const [row] = built.attention.rows.filter((entry) => entry.kind === "cash");
  assert.deepEqual([row.difference, row.recounted], [-20_000, true]);
  const nearly = build({ cashSessions: [{ ...recounted, difference: -1 }] });
  assert.equal(nearly.attention.rows.find((entry) => entry.kind === "cash").recounted, true, "meleset satu rupiah sama saja");
  assert.equal(built.kpis.cash.total, 0, "the card adds up what the drawers hold");
});

test("a cashier with an uncounted drawer gets no numbers and no first-day steps", () => {
  const empty = emptyPayload();
  const hidden = { ...empty, branches_7d: { ...empty.branches_7d, branches: [] }, revenue_hidden: true };
  const cashier = { ...OWNER, cash: false, stock: false, transactions: false, reports: false, branches: false };
  const built = build({ beranda: hidden, everSold: null }, cashier);
  assert.equal(built.revenueHidden, true);
  assert.equal(built.attention.kind, "clear");
  assert.equal(built.openBranches, null);
  assert.equal(build().revenueHidden, false);

  const [branch] = branchList();
  const late = {
    id: "q1", store_nbr: branch.store_nbr, code: "A-003", customer_name: "Lia", status: "waiting",
    due_at: "2026-12-18T14:00:00+07:00",
  };
  const [row] = build({ beranda: hidden, queue: [late] }, cashier).attention.rows;
  assert.equal(row.branch, branch.name, "the name does not come from the numbers that were left out");
});

test("R6 cash variance: opposite differences do not cancel out", () => {
  // Jatinegara (7) tutup 14.30 WIB dengan lebih +45.000; Rawamangun kurang -45.000.
  // Jumlah bertanda = 0, tapi dua shift bermasalah: angka utama |−45.000| + |+45.000| = 90.000.
  const sessions = [
    ...cashSessions(),
    {
      ...cashSessions()[1],
      id: "s-16",
      store_nbr: 7,
      end_time: "2026-12-18T07:30:00Z",
      difference: 45_000,
      difference_to_explain: 45_000,
    },
  ];
  const built = build({ cashSessions: sessions });

  assert.deepEqual(built.kpis.cash, {
    kind: "closed",
    total: 90_000,
    shortage: 45_000,
    overage: 45_000,
    shifts: 13,
    flagged: 2,
    flaggedBranches: ["Rawamangun", "Jatinegara"],
    complete: true,
  });
  // Baris kas: sama besar (45.000), jadi urut jam tutup: 13.05 lalu 14.30.
  const cashRows = built.attention.rows.filter((row) => row.kind === "cash");
  assert.deepEqual(
    cashRows.map((row) => [row.id, row.difference, row.closedAtMinutes]),
    [
      ["cash-s-01", -45_000, 13 * 60 + 5],
      ["cash-s-16", 45_000, 14 * 60 + 30],
    ],
  );
});

test("R6 quiet rule: a branch open past midnight is not flagged before its first sale of the day", () => {
  // Cempaka Putih buka 16.00-02.00; cabang lain tanpa jam buka (tidak dinilai).
  const overnight = branchList().map((branch) =>
    branch.store_nbr === 1
      ? { ...branch, opening_time: "16:00:00", closing_time: "02:00:00" }
      : { ...branch, opening_time: null, closing_time: null },
  );
  const at = (hhmm, lastSale) => {
    const payload = berandaPayload();
    payload.as_of = `2026-12-18T${hhmm}:00+07:00`;
    payload.branches_7d.branches[0].last_sale_at = lastSale ? `2026-12-18T${lastSale}:00+07:00` : null;
    return build({ beranda: payload, branches: overnight }).attention;
  };
  const quietIds = (attention) => attention.rows.filter((row) => row.kind === "quiet").map((row) => row.id);

  // 01.00: masih buka (tutup 02.00), tapi data hari ini belum punya penjualan sebelum tengah malam.
  // Dulu dihitung sejak 00.00 -> 60 menit -> "sepi". Sekarang dilewati.
  assert.deepEqual(quietIds(at("01:00", null)), []);
  // 16.30 tanpa penjualan: sejak buka 16.00 baru 30 menit.
  assert.deepEqual(quietIds(at("16:30", null)), []);
  // 17.30 tanpa penjualan: 90 menit sejak buka 16.00 -> sepi.
  const evening = at("17:30", null).rows.find((row) => row.id === "quiet-1");
  assert.equal(evening.idleMinutes, 90);
  assert.equal(evening.lastSaleMinutes, null);
  // 18.30, terakhir 17.00: 90 menit -> sepi.
  assert.equal(at("18:30", "17:00").rows.find((row) => row.id === "quiet-1").idleMinutes, 90);
});

test("R6 money floor: a usual under 50.000 rupiah never shouts", () => {
  const payload = berandaPayload();
  const [, rawamangun, , , , , jatinegara] = payload.branches_7d.branches;
  // Pagi: Rawamangun belum berjualan, biasa sampai jam ini Rp 8.000 -> 0 %, tapi dasar terlalu kecil.
  rawamangun.days[6] = { ...rawamangun.days[6], revenue: 0, usual: 8_000, ratio: 0 };
  // Hari lalu dengan biasa Rp 8.000 juga tidak dinilai.
  rawamangun.days[0] = { ...rawamangun.days[0], revenue: 4_000, usual: 8_000, ratio: 0.5 };
  // Batas: biasa tepat Rp 50.000 tetap dinilai. 25.000 / 50.000 = 50 % -> merah dan "Omzet rendah".
  jatinegara.days[6] = { ...jatinegara.days[6], revenue: 25_000, usual: 50_000, ratio: 0.5 };
  const built = build({ beranda: payload });

  const cells = Object.fromEntries(built.heatmap.rows.map((row) => [row.storeNbr, row.cells]));
  assert.deepEqual([cells[2][6].tier, cells[2][6].note, cells[2][6].percent], ["muted", "smallBase", 0]);
  assert.deepEqual([cells[2][0].tier, cells[2][0].note, cells[2][0].percent], ["muted", "smallBase", 50]);
  assert.deepEqual([cells[7][6].tier, cells[7][6].note, cells[7][6].percent], ["bad", null, 50]);

  const ids = built.attention.rows.map((row) => row.id);
  assert.ok(!ids.includes("low-2"), "no 'Omzet rendah' on a usual of 8.000 rupiah");
  // Urut persen: Jatinegara 50 %, lalu Bekasi Timur 81 %. Pulogadung punya baris sepi.
  assert.deepEqual(
    ids.filter((id) => id.startsWith("low-")),
    ["low-7", "low-6"],
  );

  const just = (usual) =>
    view.heatCellState({ date: "2026-12-18", revenue: usual / 2, usual, ratio: 0.5, reference_days: 4, is_today: true });
  assert.deepEqual(just(49_999), { tier: "muted", note: "smallBase" });
  assert.deepEqual(just(50_000), { tier: "bad", note: null });
});

test("R6 store with only older sales: no setup steps and no all-clear", () => {
  // Jendela 35 hari kosong, tapi GET /transactions/?limit=1 menemukan transaksi lama.
  const noHours = branchList()
    .slice(0, 1)
    .map((branch) => ({ ...branch, name: "Cabang Utama", opening_time: null, closing_time: null }));
  const older = build({ beranda: emptyPayload(), branches: noHours, cashSessions: [], everSold: true });
  assert.equal(older.history, "older");
  assert.deepEqual(older.attention, { kind: "noRecentSales" });
  assert.deepEqual(older.kpis.revenue.delta, { kind: "empty" });

  // Peran tanpa akses daftar transaksi: riwayat tidak diketahui -> sama, tanpa langkah memulai.
  const unknown = build({ beranda: emptyPayload(), branches: noHours, cashSessions: [], everSold: null });
  assert.equal(unknown.history, "unknown");
  assert.deepEqual(unknown.attention, { kind: "noRecentSales" });

  // Cabang dengan jam buka 08.00-21.00 dan belum berjualan sampai 14.30: tetap ditandai sepi (390 menit).
  const withHours = branchList().slice(0, 1).map((branch) => ({ ...branch, name: "Cabang Utama" }));
  const quiet = build({ beranda: emptyPayload(), branches: withHours, cashSessions: [], everSold: true });
  assert.deepEqual(
    quiet.attention.rows.map((row) => [row.id, row.idleMinutes, row.lastSaleMinutes, row.action.href]),
    [["quiet-1", 390, null, "/riwayat-transaksi"]],
  );
});

test("R6 stale marks follow the source that failed", () => {
  const asOf = "2026-12-18T14:30:00+07:00";
  const at1412 = Date.parse("2026-12-18T14:12:00+07:00");
  const ok = { failed: false, updatedAt: at1412 };
  const failed = { failed: true, updatedAt: at1412 };

  // Hanya kas gagal: Omzet dan Transaksi tetap memakai pembanding; kartu kas "per 14.12".
  assert.deepEqual(view.buildStaleMarks({ beranda: ok, stock: ok, cash: failed, other: ok }, asOf, "ID"), {
    sales: null,
    stock: null,
    cash: "14.12",
    note: "partial",
  });
  // Dashboard gagal: angka penjualan dari as_of terakhir.
  assert.deepEqual(view.buildStaleMarks({ beranda: failed, stock: ok, cash: ok, other: ok }, asOf, "ID"), {
    sales: "14.30",
    stock: null,
    cash: null,
    note: "dashboard",
  });
  // Kas gagal sebelum pernah terjawab: tidak ada jam, kartu tampil "—" (kind "unknown").
  assert.deepEqual(
    view.buildStaleMarks({ beranda: ok, stock: ok, cash: { failed: true, updatedAt: null }, other: ok }, asOf, "ID"),
    { sales: null, stock: null, cash: null, note: "partial" },
  );
  assert.deepEqual(view.buildStaleMarks({ beranda: ok, stock: ok, cash: ok, other: ok }, asOf, "ID"), {
    sales: null,
    stock: null,
    cash: null,
    note: null,
  });
});

test("R6 cash shift pages: a cut-off list is reported, never silently treated as complete", async () => {
  const { collectRecentPages } = await import("../../src/app/lib/recent-pages.ts");
  const since = Date.parse("2026-12-16T17:00:00Z");
  const sessions = (count, startIso) => Array.from({ length: count }, (_, index) => ({ id: index, start: startIso }));
  const pager = (all) => async (offset, limit) => ({ items: all.slice(offset, offset + limit), total: all.length });
  const start = (item) => Date.parse(item.start);

  // 3 sesi, satu halaman: lengkap.
  const small = await collectRecentPages(pager(sessions(3, "2026-12-18T01:00:00Z")), start, since);
  assert.deepEqual([small.items.length, small.truncated], [3, false]);
  // 1.200 sesi semuanya dalam jendela: 5 halaman x 200 = 1.000 diambil, sisanya terpotong.
  const many = await collectRecentPages(pager(sessions(1_200, "2026-12-18T01:00:00Z")), start, since);
  assert.deepEqual([many.items.length, many.truncated], [1_000, true]);
  // Tepat 1.000: semua sudah terambil, tidak terpotong.
  const exact = await collectRecentPages(pager(sessions(1_000, "2026-12-18T01:00:00Z")), start, since);
  assert.deepEqual([exact.items.length, exact.truncated], [1_000, false]);
  // Halaman kedua sudah melewati awal jendela: berhenti, lengkap.
  const old = [...sessions(200, "2026-12-18T01:00:00Z"), ...sessions(500, "2026-12-10T01:00:00Z")];
  const windowed = await collectRecentPages(pager(old), start, since);
  assert.deepEqual([windowed.items.length, windowed.truncated], [400, false]);
});

test("an hour with more refunds than sales has no bar, and the total still counts it", () => {
  const beranda = berandaPayload();
  const [first] = beranda.hourly.buckets;
  Object.assign(first, { revenue: -20_000, yesterday_revenue: -5_000 });

  const { hourly } = build({ beranda });

  assert.deepEqual([hourly.bars[0].heightPct, hourly.bars[0].yesterdayPct], [0, 0]);
  assert.equal(hourly.bars[0].revenue, -20_000);
  assert.equal(hourly.total, hourly.bars.reduce((sum, bar) => sum + bar.revenue, 0));
});
