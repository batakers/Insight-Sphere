import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { AS_OF, overview } from "./fixtures/laporan-payload.mjs";

// R7 (SPEC 7, Tahap 1R): halaman Laporan. Semua turunan angka (kartu, grafik, tabel
// cabang, metode bayar, terlaris, unduhan, keadaan muat) dihitung di
// src/app/lib/laporan-view.ts dan dicek di sini terhadap data tetap. Jawaban dihitung
// tangan, bukan dengan kode yang diuji.

const view = await import("../../src/app/lib/laporan-view.ts");

const close = (actual, expected, message) =>
  assert.ok(Math.abs(actual - expected) <= 1e-9, `${message ?? ""} ${actual} != ${expected}`);

const withSeries = (period, windows, series, extra = {}) => ({
  ...overview,
  period,
  windows: { ...overview.windows, ...windows },
  series_unit: period === "year" ? "month" : "day",
  series,
  ...extra,
});
const point = (key, revenue, transactions, isPartial = false) => ({
  key,
  date_from: key.length === 7 ? `${key}-01` : key,
  revenue,
  transactions,
  is_partial: isPartial,
});

// ---------------------------------------------------------------------------
// Jendela periode WIB: sama persis dengan backend.
// ---------------------------------------------------------------------------

test("WIB clock: 17.30 UTC is 00.30 the next day in Jakarta", () => {
  assert.deepEqual(view.wibNow(new Date("2026-11-30T17:30:00Z")), {
    date: "2026-12-01",
    time: "00:30:00",
    iso: "2026-12-01T00:30:00+07:00",
  });
  assert.deepEqual(view.wibNow(new Date(AS_OF)), { date: "2026-12-18", time: "14:30:00", iso: AS_OF });
});

test("period windows compare the same calendar position of the previous period", () => {
  const cases = [
    ["month", "2026-12-18T14:30:00+07:00",
      ["2026-12-01", "2026-12-18", "14:30:00"], ["2026-11-01", "2026-11-18", "14:30:00"], ["2026-11-01", "2026-11-30", null]],
    ["week", "2026-12-18T14:30:00+07:00",
      ["2026-12-14", "2026-12-18", "14:30:00"], ["2026-12-07", "2026-12-11", "14:30:00"], ["2026-12-07", "2026-12-13", null]],
    // Bulan ke-3 kuartal, tanggal 18 -> 18 Sep.
    ["quarter", "2026-12-18T14:30:00+07:00",
      ["2026-10-01", "2026-12-18", "14:30:00"], ["2026-07-01", "2026-09-18", "14:30:00"], ["2026-07-01", "2026-09-30", null]],
    ["year", "2026-12-18T14:30:00+07:00",
      ["2026-01-01", "2026-12-18", "14:30:00"], ["2025-01-01", "2025-12-18", "14:30:00"], ["2025-01-01", "2025-12-31", null]],
    // 31 Mar: Februari tidak punya tanggal 31, jadi 28 Feb sehari penuh.
    ["month", "2026-03-31T14:30:00+07:00",
      ["2026-03-01", "2026-03-31", "14:30:00"], ["2026-02-01", "2026-02-28", null], ["2026-02-01", "2026-02-28", null]],
    // 31 Mar kuartal 1 -> 31 Des kuartal 4.
    ["quarter", "2026-03-31T14:30:00+07:00",
      ["2026-01-01", "2026-03-31", "14:30:00"], ["2025-10-01", "2025-12-31", "14:30:00"], ["2025-10-01", "2025-12-31", null]],
    ["quarter", "2026-09-30T10:00:00+07:00",
      ["2026-07-01", "2026-09-30", "10:00:00"], ["2026-04-01", "2026-06-30", "10:00:00"], ["2026-04-01", "2026-06-30", null]],
    ["year", "2025-12-31T14:30:00+07:00",
      ["2025-01-01", "2025-12-31", "14:30:00"], ["2024-01-01", "2024-12-31", "14:30:00"], ["2024-01-01", "2024-12-31", null]],
    ["year", "2025-03-01T14:30:00+07:00",
      ["2025-01-01", "2025-03-01", "14:30:00"], ["2024-01-01", "2024-03-01", "14:30:00"], ["2024-01-01", "2024-12-31", null]],
    ["year", "2028-02-29T14:30:00+07:00",
      ["2028-01-01", "2028-02-29", "14:30:00"], ["2027-01-01", "2027-02-28", null], ["2027-01-01", "2027-12-31", null]],
    ["week", "2026-01-01T08:00:00+07:00",
      ["2025-12-29", "2026-01-01", "08:00:00"], ["2025-12-22", "2025-12-25", "08:00:00"], ["2025-12-22", "2025-12-28", null]],
    // 00.30 WIB tanggal 1 sudah bulan baru.
    ["month", "2026-11-30T17:30:00Z",
      ["2026-12-01", "2026-12-01", "00:30:00"], ["2026-11-01", "2026-11-01", "00:30:00"], ["2026-11-01", "2026-11-30", null]],
  ];
  const tuple = (w) => [w.date_from, w.date_to, w.until];
  for (const [period, iso, current, compare, previous] of cases) {
    const windows = view.periodWindows(period, new Date(iso));
    assert.deepEqual(tuple(windows.current), current, `${period} ${iso} current`);
    assert.deepEqual(tuple(windows.compare), compare, `${period} ${iso} compare`);
    assert.deepEqual(tuple(windows.previous), previous, `${period} ${iso} previous`);
  }
});

test("period windows match the backend on every date of the shared fixture", () => {
  const fixture = JSON.parse(readFileSync(new URL("./fixtures/period-windows.json", import.meta.url), "utf8"));
  assert.ok(fixture.cases.length > 800);
  for (const [day, period, currentFrom, compareFrom, compareTo, compareUntil, previousFrom, previousTo] of fixture.cases) {
    const windows = view.periodWindows(period, new Date(`${day}T${fixture.time}+07:00`));
    assert.deepEqual(
      [
        windows.current.date_from, windows.current.date_to, windows.current.until,
        windows.compare.date_from, windows.compare.date_to, windows.compare.until,
        windows.previous.date_from, windows.previous.date_to, windows.previous.until,
      ],
      [currentFrom, day, fixture.time, compareFrom, compareTo, compareUntil, previousFrom, previousTo, null],
      `${period} ${day}`,
    );
  }
});

// ---------------------------------------------------------------------------
// Kartu angka, pembulatan, dan aturan basis kecil.
// ---------------------------------------------------------------------------

test("KPI cards: omzet, transaksi, per transaksi with deltas rounded to one decimal", () => {
  const [revenue, transactions, ticket] = view.buildKpis(overview);

  assert.deepEqual([revenue.id, transactions.id, ticket.id], ["revenue", "transactions", "average_ticket"]);
  assert.equal(revenue.value, 2_130_000);
  assert.equal(revenue.compare, 2_000_000);
  assert.deepEqual(revenue.delta, { kind: "pct", change: 0.065, tone: "up" }); // 2.130.000 / 2.000.000 - 1

  assert.equal(transactions.value, 150);
  // 150 / 160 - 1 = -6,25% -> -6,3% (setengah dibulatkan menjauhi nol, sama dengan labelnya).
  assert.deepEqual(transactions.delta, { kind: "pct", change: -0.063, tone: "down" });

  close(ticket.value, 14_200); // 2.130.000 / 150
  close(ticket.compare, 12_500); // 2.000.000 / 160
  assert.deepEqual(ticket.delta, { kind: "pct", change: 0.136, tone: "up" });
});

test("tone and arrow follow the rounded label, so color and text never disagree", () => {
  // -9,95% tampil "-10%", jadi merah. -9,94% tampil "-9,9%", jadi abu.
  assert.deepEqual(view.compareDelta(90_050, 100_000, 50), { kind: "pct", change: -0.1, tone: "drop" });
  assert.deepEqual(view.compareDelta(90_060, 100_000, 50), { kind: "pct", change: -0.099, tone: "down" });
  // -10,04% tampil "-10%": merah.
  assert.deepEqual(view.compareDelta(89_960, 100_000, 50), { kind: "pct", change: -0.1, tone: "drop" });
  // +0,04% dan -0,04% tampil "±0%": datar, abu, tanpa panah.
  assert.deepEqual(view.compareDelta(100_040, 100_000, 50), { kind: "pct", change: 0, tone: "flat" });
  assert.deepEqual(view.compareDelta(99_960, 100_000, 50), { kind: "pct", change: 0, tone: "flat" });
  assert.equal(Object.is(view.compareDelta(99_960, 100_000, 50).change, -0), false);
  assert.equal(view.formatChange(view.compareDelta(90_050, 100_000, 50).change, "ID"), "−10%");
  assert.equal(view.formatChange(view.compareDelta(99_960, 100_000, 50).change, "ID"), "±0%");
});

test("delta rule: tiny base under 5 shows the base, no data is a dash", () => {
  assert.deepEqual(view.compareDelta(40_000, 0, 0), { kind: "none" });
  assert.deepEqual(view.compareDelta(10_000, 6_000, 2), { kind: "tiny", base: 6_000 });
  assert.deepEqual(view.compareDelta(3, 1, 1), { kind: "tiny", base: 1 });
  assert.equal(view.compareDelta(6, 5, 5).kind, "pct");
  assert.equal(view.compareDelta(180_000, 200_000, 16).tone, "drop");
  assert.equal(view.compareDelta(181_000, 200_000, 16).tone, "down");
  assert.deepEqual(view.compareDelta(100, 100, 50), { kind: "pct", change: 0, tone: "flat" });
  assert.deepEqual(view.compareDelta(0, 50_000, 10), { kind: "pct", change: -1, tone: "drop" });
  assert.deepEqual(view.compareDelta(null, null, 0), { kind: "none" });
});

test("KPI cards fall back to tiny and empty rules from the totals", () => {
  const zero = { revenue: 0, transactions: 0, average_ticket: null };
  const tiny = view.buildKpis({
    totals: {
      current: { revenue: 42_000, transactions: 3, average_ticket: 14_000 },
      compare: { revenue: 12_000, transactions: 1, average_ticket: 12_000 },
      previous: { revenue: 12_000, transactions: 1, average_ticket: 12_000 },
    },
  });
  assert.deepEqual(tiny.map((card) => card.delta), [
    { kind: "tiny", base: 12_000 },
    { kind: "tiny", base: 1 },
    { kind: "tiny", base: 12_000 },
  ]);
  const empty = view.buildKpis({ totals: { current: zero, compare: zero, previous: zero } });
  assert.deepEqual(empty.map((card) => [card.value, card.delta.kind]), [[0, "none"], [0, "none"], [null, "none"]]);
});

test("change labels use the locale, a real minus sign, and one decimal", () => {
  assert.equal(view.formatChange(0.065, "ID"), "+6,5%");
  assert.equal(view.formatChange(-0.063, "ID"), "−6,3%");
  assert.equal(view.formatChange(0.136, "EN"), "+13.6%");
  assert.equal(view.formatChange(0, "ID"), "±0%");
  assert.equal(view.formatChange(-1, "ID"), "−100%");
  assert.equal(view.formatChange(12.5, "ID"), "10×+"); // di atas +999%
});

// ---------------------------------------------------------------------------
// Grafik omzet per hari, dari seri backend.
// ---------------------------------------------------------------------------

test("daily bars mark today partial and empty days, scale to the peak, and add up to the total", () => {
  const chart = view.buildBars(overview);

  assert.equal(chart.unit, "day");
  assert.equal(chart.buckets.length, 18);
  assert.equal(chart.buckets.reduce((sum, b) => sum + b.revenue, 0), overview.totals.current.revenue);

  const third = chart.buckets[2];
  assert.deepEqual([third.key, third.revenue, third.isEmpty, third.isPartial, third.minHeightPx], ["2026-12-03", 0, true, false, 0]);
  const today = chart.buckets[17];
  assert.deepEqual([today.key, today.revenue, today.isPartial, today.isEmpty], ["2026-12-18", 90_000, true, false]);
  assert.ok(chart.buckets.slice(0, 17).every((b) => !b.isPartial));
  // Batang yang ada omzetnya selalu terlihat, minimal 2 px.
  assert.ok(chart.buckets.filter((b) => b.revenue > 0).every((b) => b.minHeightPx === 2));

  assert.deepEqual(chart.peak, { key: "2026-12-12", revenue: 240_000 });
  assert.equal(chart.buckets[11].heightPct, 100);
  assert.equal(chart.buckets[0].heightPct, 50); // 120.000 / 240.000
  assert.equal(today.heightPct, 37.5);
  assert.equal(third.heightPct, 0);
  assert.equal(chart.fullAverage, 120_000); // 2.040.000 / 17 hari penuh (3 Des ikut)
  assert.equal(chart.compareAverage, 110_000); // 3.300.000 / 30 hari November
  close(chart.compareHeightPct, (110_000 / 240_000) * 100);
  assert.deepEqual(chart.lowest, { key: "2026-12-06", revenue: 90_000 });
});

test("a tiny bar next to a big one still gets its 2 px", () => {
  const chart = view.buildBars(withSeries("month", {
    current: { date_from: "2026-12-01", date_to: "2026-12-02", until: "10:00:00" },
  }, [point("2026-12-01", 1_000_000, 50), point("2026-12-02", 500, 1, true)]));
  assert.equal(chart.buckets[1].heightPct, 0.05);
  assert.equal(chart.buckets[1].minHeightPx, 2);
});

test("peak ignores today's partial bar, and the scale keeps the comparison line inside", () => {
  const chart = view.buildBars(withSeries(
    "month",
    { current: { date_from: "2026-12-01", date_to: "2026-12-02", until: "10:00:00" } },
    [point("2026-12-01", 50_000, 5), point("2026-12-02", 400_000, 30, true)],
    { totals: { ...overview.totals, previous: { revenue: 6_000_000, transactions: 400, average_ticket: 15_000 } } },
  ));
  assert.deepEqual(chart.peak, { key: "2026-12-01", revenue: 50_000 });
  assert.equal(chart.compareAverage, 200_000);
  assert.equal(chart.buckets[1].heightPct, 100);
  assert.equal(chart.compareHeightPct, 50);
});

test("no 'per full day' average while no finished day has sales, and no comparison line without data", () => {
  const noSalesYet = view.buildBars(withSeries(
    "month",
    { current: { date_from: "2026-12-01", date_to: "2026-12-03", until: "09:00:00" } },
    [point("2026-12-01", 0, 0), point("2026-12-02", 0, 0), point("2026-12-03", 30_000, 2, true)],
    { totals: { ...overview.totals, previous: { revenue: 0, transactions: 0, average_ticket: null } } },
  ));
  assert.equal(noSalesYet.fullAverage, null); // bukan "Rp 0 per hari penuh"
  assert.equal(noSalesYet.peak, null);
  assert.equal(noSalesYet.compareAverage, null);
  assert.equal(noSalesYet.compareHeightPct, null);
  assert.deepEqual(noSalesYet.buckets.map((b) => [b.isEmpty, b.isPartial, b.heightPct]), [
    [true, false, 0], [true, false, 0], [false, true, 100],
  ]);
});

test("year chart uses months and compares with the previous year's average month", () => {
  const chart = view.buildBars(withSeries(
    "year",
    {
      current: { date_from: "2026-01-01", date_to: "2026-03-10", until: "12:00:00" },
      previous: { date_from: "2025-01-01", date_to: "2025-12-31", until: null },
    },
    [point("2026-01", 3_000_000, 200), point("2026-02", 0, 0), point("2026-03", 1_000_000, 70, true)],
    { totals: { ...overview.totals, previous: { revenue: 24_000_000, transactions: 2000, average_ticket: 12_000 } } },
  ));
  assert.equal(chart.unit, "month");
  assert.deepEqual(chart.buckets.map((b) => [b.key, b.revenue, b.isPartial, b.isEmpty]), [
    ["2026-01", 3_000_000, false, false],
    ["2026-02", 0, false, true],
    ["2026-03", 1_000_000, true, false],
  ]);
  assert.equal(chart.compareAverage, 2_000_000); // 24.000.000 / 12 bulan
  assert.equal(chart.fullAverage, 1_500_000); // (3.000.000 + 0) / 2 bulan penuh
  assert.deepEqual(chart.peak, { key: "2026-01", revenue: 3_000_000 });
});

test("bar labels: real calendar weekdays, sparse labels on phones", () => {
  const chart = view.buildBars(overview);
  const labels = view.barLabels(chart, "month", "ID");

  assert.deepEqual(labels.map((l) => l.text).slice(0, 3), ["1", "2", "3"]);
  assert.ok(labels.every((l) => l.wide));
  assert.deepEqual(labels.filter((l) => l.narrow).map((l) => l.text), ["1", "5", "10", "15", "18"]);
  assert.equal(labels[11].long, "Sab, 12 Des"); // 12 Des 2026 hari Sabtu
  assert.equal(labels[5].long, "Min, 6 Des");
  assert.equal(view.barLabels(chart, "month", "EN")[11].long, "Sat, 12 Dec");

  const week = view.buildBars(withSeries(
    "week",
    { current: { date_from: "2026-12-14", date_to: "2026-12-18", until: "14:30:00" } },
    overview.series.slice(-5),
  ));
  assert.deepEqual(view.barLabels(week, "week", "ID").map((l) => l.text), ["Sen 14", "Sel 15", "Rab 16", "Kam 17", "Jum 18"]);
});

test("the 'Hari ini' chip sits above today's bar only when it covers no other bar", () => {
  const geometry = { plotPx: 172, topRoomPx: 28, columnPx: 40, chipWidthPx: 150, chipHeightPx: 18, gapPx: 4 };
  // Batang hari ini 37,5% (64,5 px), tiga batang sebelumnya 50% (86 px): chip akan menutupinya.
  assert.equal(view.partialChipPlacement({ ...geometry, heightsPct: [50, 50, 50, 50, 37.5] }), "subtitle");
  // Hari ini paling tinggi: chip di atasnya, di ruang atas grafik.
  assert.equal(view.partialChipPlacement({ ...geometry, heightsPct: [50, 60, 40, 30, 100] }), "above");
  // Batang di bawah lebar chip lebih rendah dari puncak hari ini + jarak: muat.
  assert.equal(view.partialChipPlacement({ ...geometry, heightsPct: [100, 40, 40, 40, 60] }), "above");
  // Batang ke-5 dari kanan (di luar lebar chip 150 px = 4 kolom) boleh lebih tinggi.
  assert.equal(view.partialChipPlacement({ ...geometry, heightsPct: [100, 10, 10, 10, 20] }), "above");
  // HP: kolom sempit (17 px), chip menutupi 9 kolom; salah satunya lebih tinggi.
  assert.equal(
    view.partialChipPlacement({ ...geometry, columnPx: 17, heightsPct: [10, 80, 10, 10, 10, 10, 10, 10, 10, 30] }),
    "subtitle",
  );
  // Belum diukur: aman di subjudul.
  assert.equal(view.partialChipPlacement({ ...geometry, columnPx: 0, heightsPct: [10, 20] }), "subtitle");
});

test("keyboard and tap selection for the exact bar value", () => {
  assert.equal(view.stepSelection(null, "ArrowLeft", 18), 17); // mulai dari hari ini
  assert.equal(view.stepSelection(null, "ArrowRight", 18), 17);
  assert.equal(view.stepSelection(5, "ArrowLeft", 18), 4);
  assert.equal(view.stepSelection(0, "ArrowLeft", 18), 0);
  assert.equal(view.stepSelection(17, "ArrowRight", 18), 17);
  assert.equal(view.stepSelection(5, "Home", 18), 0);
  assert.equal(view.stepSelection(5, "End", 18), 17);
  assert.equal(view.stepSelection(5, "Tab", 18), undefined); // tidak ditangani
  assert.equal(view.stepSelection(null, "ArrowLeft", 0), undefined);
});

// ---------------------------------------------------------------------------
// Tabel per cabang dan label cabang di kepala halaman.
// ---------------------------------------------------------------------------

test("branch rows sort by omzet, share the top bar, and carry their own rounded delta", () => {
  const rows = view.buildBranchRows(overview.branches);

  assert.deepEqual(rows.map((r) => r.name), ["Rawamangun", "Cempaka Putih", "Bekasi Timur", "Matraman", "Kisaran"]);
  assert.deepEqual(rows.map((r) => r.shareOfTop), [1, 0.9, 0.18, 0.04, 0.01]);
  assert.deepEqual(rows.map((r) => r.transactions), [70, 60, 12, 5, 3]);
  close(rows[0].averageTicket, 1_000_000 / 70);
  assert.equal(rows[1].averageTicket, 15_000);
  assert.deepEqual(rows.map((r) => r.delta), [
    { kind: "pct", change: 0.157, tone: "up" }, // 1.000.000 / 864.000 - 1 = 15,74%
    { kind: "pct", change: -0.032, tone: "down" }, // 900.000 / 930.000 - 1 = -3,23%
    { kind: "pct", change: -0.1, tone: "drop" },
    { kind: "none" },
    { kind: "tiny", base: 6_000 },
  ]);
  assert.equal(rows[4].isActive, false);
  assert.equal(rows.reduce((sum, r) => sum + r.revenue, 0), overview.totals.current.revenue);
});

test("branch rows tie on omzet by branch number, and a single branch hides the table", () => {
  const rows = view.buildBranchRows([
    { ...overview.branches[2], store_nbr: 9, current: { revenue: 5_000, transactions: 1, average_ticket: 5_000 } },
    { ...overview.branches[3], store_nbr: 4, current: { revenue: 5_000, transactions: 1, average_ticket: 5_000 } },
  ]);
  assert.deepEqual(rows.map((r) => r.storeNbr), [4, 9]);
  assert.equal(view.showBranchTable(view.buildBranchRows(overview.branches.slice(0, 1))), false);
  assert.equal(view.showBranchTable(view.buildBranchRows(overview.branches)), true);
  assert.equal(view.showBranchTable([]), false);
});

test("header branch label comes from the loaded payload and counts active branches only", () => {
  // 4 cabang aktif; Kisaran nonaktif tetap di tabel, tapi tidak dihitung.
  assert.deepEqual(view.branchSummary(overview.branches), { kind: "many", count: 4 });
  assert.deepEqual(view.branchSummary(overview.branches.slice(1, 2)), { kind: "one", name: "Rawamangun" });
  // Filter ke satu cabang yang punya penjualan dari cabang nonaktif juga: tetap nama cabang aktifnya.
  assert.deepEqual(view.branchSummary([overview.branches[0], overview.branches[4]]), { kind: "one", name: "Cempaka Putih" });
  // Hanya cabang nonaktif yang tersisa (difilter admin): namanya.
  assert.deepEqual(view.branchSummary([overview.branches[4]]), { kind: "one", name: "Kisaran" });
  assert.deepEqual(view.branchSummary([]), { kind: "none" });
});

test("plural form for English counts", () => {
  assert.equal(view.pluralForm(1), "one");
  assert.equal(view.pluralForm(0), "other");
  assert.equal(view.pluralForm(2), "other");
  assert.equal(view.pluralForm(1_000), "other");
});

// ---------------------------------------------------------------------------
// Metode bayar dan terlaris.
// ---------------------------------------------------------------------------

test("payment mix: Tunai, QRIS, Lainnya with shares that add up to 100", () => {
  const mix = view.buildPaymentMix(overview.payment_methods);

  assert.deepEqual(mix.map((m) => [m.key, m.total, m.count]), [
    ["cash", 1_300_000, 95],
    ["qris", 820_000, 52],
    ["other", 10_000, 3],
  ]);
  // 61,03% / 38,50% / 0,47% -> sisa terbesar: 61 / 39 / 0; 0 ditulis "<1%".
  assert.deepEqual(mix.map((m) => m.sharePct), [61, 39, 0]);
  assert.deepEqual(mix.map((m) => m.shareLabel), ["61%", "39%", "<1%"]);
  close(mix[0].share, 1_300_000 / 2_130_000);
  assert.equal(mix.reduce((sum, m) => sum + m.total, 0), overview.totals.current.revenue);
  assert.deepEqual(view.buildPaymentMix([]), []);
  assert.deepEqual(view.buildPaymentMix([{ method: "CASH", revenue: 0, transactions: 0 }]), []);
});

test("payment mix extremes never show 100% beside another method", () => {
  const mix = view.buildPaymentMix([
    { method: "CASH", revenue: 996_000, transactions: 99 },
    { method: "QRIS", revenue: 4_000, transactions: 1 },
  ]);
  assert.deepEqual(mix.map((m) => m.sharePct), [100, 0]); // 99,6 / 0,4
  assert.deepEqual(mix.map((m) => m.shareLabel), [">99%", "<1%"]);
  assert.deepEqual(view.buildPaymentMix([{ method: "QRIS", revenue: 5_000, transactions: 1 }]).map((m) => m.shareLabel), ["100%"]);
});

test("top products keep backend order and draw the bar from share_of_top", () => {
  assert.deepEqual(view.buildTopProducts(overview.top_products).map((r) => [r.rank, r.name, r.revenue, r.widthPct]), [
    [1, "Kertas HVS A4", 400_000, 100],
    [2, "Fotokopi A4", 300_000, 75],
    [3, "Jilid spiral", 100_000, 25],
  ]);
});

// ---------------------------------------------------------------------------
// Label tanggal.
// ---------------------------------------------------------------------------

test("date range and period labels", () => {
  assert.equal(view.formatDateRange("2026-11-01", "2026-11-18", "ID"), "1–18 Nov");
  assert.equal(view.formatDateRange("2026-11-28", "2026-12-04", "ID"), "28 Nov – 4 Des");
  assert.equal(view.formatDateRange("2025-12-29", "2026-01-01", "ID"), "29 Des 2025 – 1 Jan 2026");
  assert.equal(view.formatDateRange("2026-12-18", "2026-12-18", "EN"), "18 Dec");
  assert.equal(view.formatDateRange("2025-01-01", "2025-12-18", "ID", 2026), "1 Jan – 18 Des 2025");
  assert.equal(view.formatAsOf(AS_OF, "ID"), "Jumat 18 Des 14.30");
  assert.equal(view.formatAsOf(AS_OF, "EN"), "Friday 18 Dec 14:30");
  assert.equal(view.formatTime("14:30:00", "ID"), "14.30");
  assert.equal(view.formatStamp("2026-12-18T01:12:00+00:00", "ID"), "Jum, 18 Des 08.12");
  assert.equal(view.formatStamp("2026-12-17T20:00:00Z", "EN"), "Fri, 18 Dec 03:00");
  assert.equal(view.monthName("2026-12-01", "ID"), "Desember 2026");
  assert.equal(view.monthShort("2026-11-01", "ID"), "Nov");
  assert.equal(view.quarterOf("2026-12-18"), 4);
  assert.equal(view.quarterOf("2026-07-01"), 3);
});

// ---------------------------------------------------------------------------
// Unduhan: "N hari" = N tanggal termasuk hari ini, sama dengan backend.
// ---------------------------------------------------------------------------

test("export windows are exactly N days including today", () => {
  assert.deepEqual(view.exportWindow("week", "2026-12-18"), { date_from: "2026-12-12", date_to: "2026-12-18" });
  assert.deepEqual(view.exportWindow("month", "2026-12-18"), { date_from: "2026-11-19", date_to: "2026-12-18" });
  assert.deepEqual(view.exportWindow("quarter", "2026-12-18"), { date_from: "2026-09-20", date_to: "2026-12-18" });
  assert.deepEqual(view.exportWindow("year", "2026-12-18"), { date_from: "2025-12-19", date_to: "2026-12-18" });
  // Riwayat: tanggal WIB saat file dibuat. 20.00 UTC 17 Des = 03.00 WIB 18 Des.
  assert.deepEqual(view.historyWindow("month", "2026-12-17T20:00:00Z"), { date_from: "2026-11-19", date_to: "2026-12-18" });
});

// ---------------------------------------------------------------------------
// Keadaan muat: reducer, kesalahan, dan keadaan layar.
// ---------------------------------------------------------------------------

test("load reducer: Tahun fails, Bulan ini loads, Tahun loads: no banner and no 'per HH.MM' remain", () => {
  const reduce = (state, action) => view.laporanLoadReducer(state, action);
  let state = view.initialLaporanLoad;
  assert.equal(view.screenState(state), "loading");

  state = reduce(state, { type: "start", token: 1 }); // Tahun
  state = reduce(state, { type: "failure", token: 1, kind: "offline" });
  assert.equal(view.screenState(state), "error");
  assert.equal(state.error, "offline");

  state = reduce(state, { type: "start", token: 2 }); // Bulan ini
  assert.equal(state.error, null);
  state = reduce(state, { type: "success", token: 2, data: overview });
  assert.equal(view.screenState(state), "ready");

  state = reduce(state, { type: "start", token: 3 }); // Tahun lagi
  assert.equal(view.screenState(state), "stale");
  state = reduce(state, { type: "success", token: 3, data: { ...overview, period: "year" } });
  assert.equal(view.screenState(state), "ready");
  assert.equal(state.error, null);
  assert.equal(state.data.period, "year");
});

test("load reducer ignores answers from superseded requests, and keeps old numbers on failure", () => {
  const reduce = (state, action) => view.laporanLoadReducer(state, action);
  let state = reduce(view.initialLaporanLoad, { type: "start", token: 1 });
  state = reduce(state, { type: "success", token: 1, data: overview });
  state = reduce(state, { type: "start", token: 2 });
  state = reduce(state, { type: "start", token: 3 });
  state = reduce(state, { type: "failure", token: 2, kind: "server" }); // terlambat, diabaikan
  assert.equal(state.error, null);
  assert.equal(view.screenState(state), "stale");
  state = reduce(state, { type: "success", token: 2, data: { ...overview, period: "week" } }); // diabaikan
  assert.equal(state.data.period, "month");
  state = reduce(state, { type: "failure", token: 3, kind: "timeout" });
  assert.equal(view.screenState(state), "error-with-data");
  assert.equal(state.error, "timeout");
  assert.equal(state.data, overview);
});

test("error kind: a timeout is not 'not connected'", () => {
  assert.equal(view.errorKind({ timedOut: true, status: undefined }), "timeout");
  assert.equal(view.errorKind({ timedOut: false, status: 500 }), "server");
  assert.equal(view.errorKind({ timedOut: false, status: 422 }), "server");
  assert.equal(view.errorKind({ timedOut: false, status: undefined }), "offline");
});

test("screen state: a new store with no sale anywhere is 'empty'", () => {
  const zero = { revenue: 0, transactions: 0, average_ticket: null };
  const fresh = { ...overview, totals: { current: zero, compare: zero, previous: zero }, top_products: [] };
  const state = view.laporanLoadReducer(
    view.laporanLoadReducer(view.initialLaporanLoad, { type: "start", token: 1 }),
    { type: "success", token: 1, data: fresh },
  );
  assert.equal(view.screenState(state), "empty");
});

test("a day with more refunds than sales has no bar but is not an empty day", () => {
  const noPast = { totals: { ...overview.totals, previous: { revenue: 0, transactions: 0, average_ticket: null } } };
  const series = [point("2026-12-21", 100_000, 4), point("2026-12-22", -30_000, 0), point("2026-12-23", 50_000, 2, true)];
  const chart = view.buildBars(withSeries("week", {}, series, noPast));

  assert.deepEqual(chart.buckets.map((bucket) => bucket.heightPct), [100, 0, 50]);
  assert.equal(chart.buckets[1].isEmpty, false);
  assert.equal(chart.lowest.key, "2026-12-21", "hari refund bukan penjualan terendah");
});

test("a branch with more refunds than sales gets no share bar", () => {
  const [first] = overview.branches;
  const rows = view.buildBranchRows([
    { ...first, store_nbr: 1, current: { revenue: 100_000, transactions: 4, average_ticket: 25_000 } },
    { ...first, store_nbr: 2, current: { revenue: -10_000, transactions: 0, average_ticket: null } },
  ]);
  assert.deepEqual(rows.map((row) => row.shareOfTop), [1, 0]);
});
