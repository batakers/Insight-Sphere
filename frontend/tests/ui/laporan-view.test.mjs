import assert from "node:assert/strict";
import test from "node:test";

import { AS_OF, overview, summary } from "./fixtures/laporan-payload.mjs";

// R7 (SPEC 7, Tahap 1R): halaman Laporan. Semua turunan angka (kartu, grafik, tabel
// cabang, metode bayar, terlaris, unduhan) dihitung di src/app/lib/laporan-view.ts dan
// dicek di sini terhadap data tetap. Jawaban dihitung tangan, bukan dengan kode yang diuji.

const view = await import("../../src/app/lib/laporan-view.ts");

const close = (actual, expected, message) =>
  assert.ok(Math.abs(actual - expected) <= 1e-6, `${message ?? ""} ${actual} != ${expected}`); // deltas are rounded to 1e-6

// ---------------------------------------------------------------------------
// Jendela periode WIB (sama dengan backend).
// ---------------------------------------------------------------------------

test("WIB clock: 17.30 UTC is 00.30 the next day in Jakarta", () => {
  assert.deepEqual(view.wibNow(new Date("2026-11-30T17:30:00Z")), {
    date: "2026-12-01",
    time: "00:30:00",
    iso: "2026-12-01T00:30:00+07:00",
  });
  assert.deepEqual(view.wibNow(new Date(AS_OF)), {
    date: "2026-12-18",
    time: "14:30:00",
    iso: AS_OF,
  });
});

test("period windows compare the same elapsed time of the previous period", () => {
  const at = (iso) => new Date(iso);
  const cases = [
    ["month", "2026-12-18T14:30:00+07:00",
      ["2026-12-01", "2026-12-18", "14:30:00"], ["2026-11-01", "2026-11-18", "14:30:00"], ["2026-11-01", "2026-11-30", null]],
    ["week", "2026-12-18T14:30:00+07:00",
      ["2026-12-14", "2026-12-18", "14:30:00"], ["2026-12-07", "2026-12-11", "14:30:00"], ["2026-12-07", "2026-12-13", null]],
    ["quarter", "2026-12-18T14:30:00+07:00",
      ["2026-10-01", "2026-12-18", "14:30:00"], ["2026-07-01", "2026-09-17", "14:30:00"], ["2026-07-01", "2026-09-30", null]],
    ["year", "2026-12-18T14:30:00+07:00",
      ["2026-01-01", "2026-12-18", "14:30:00"], ["2025-01-01", "2025-12-18", "14:30:00"], ["2025-01-01", "2025-12-31", null]],
    // 31 Mar: Februari lebih pendek, jadi seluruh Februari.
    ["month", "2026-03-31T14:30:00+07:00",
      ["2026-03-01", "2026-03-31", "14:30:00"], ["2026-02-01", "2026-02-28", null], ["2026-02-01", "2026-02-28", null]],
    ["quarter", "2026-09-30T10:00:00+07:00",
      ["2026-07-01", "2026-09-30", "10:00:00"], ["2026-04-01", "2026-06-30", null], ["2026-04-01", "2026-06-30", null]],
    ["week", "2026-01-01T08:00:00+07:00",
      ["2025-12-29", "2026-01-01", "08:00:00"], ["2025-12-22", "2025-12-25", "08:00:00"], ["2025-12-22", "2025-12-28", null]],
    // 00.30 WIB tanggal 1 sudah bulan baru.
    ["month", "2026-11-30T17:30:00Z",
      ["2026-12-01", "2026-12-01", "00:30:00"], ["2026-11-01", "2026-11-01", "00:30:00"], ["2026-11-01", "2026-11-30", null]],
  ];
  const tuple = (w) => [w.date_from, w.date_to, w.until];
  for (const [period, iso, current, compare, previous] of cases) {
    const windows = view.periodWindows(period, at(iso));
    assert.deepEqual(tuple(windows.current), current, `${period} ${iso} current`);
    assert.deepEqual(tuple(windows.compare), compare, `${period} ${iso} compare`);
    assert.deepEqual(tuple(windows.previous), previous, `${period} ${iso} previous`);
  }
});

test("summary request covers the current window, by month for a year", () => {
  const windows = view.periodWindows("month", new Date(AS_OF));
  assert.deepEqual(view.summaryRequest("month", windows), {
    date_from: "2026-12-01",
    date_to: "2026-12-18",
    group_by: "day",
  });
  const year = view.periodWindows("year", new Date(AS_OF));
  assert.deepEqual(view.summaryRequest("year", year), {
    date_from: "2026-01-01",
    date_to: "2026-12-18",
    group_by: "month",
  });
});

// ---------------------------------------------------------------------------
// Kartu angka dan aturan basis kecil.
// ---------------------------------------------------------------------------

test("KPI cards: omzet, transaksi, per transaksi with deltas vs the same elapsed time", () => {
  const cards = view.buildKpis(overview);

  assert.deepEqual(cards.map((card) => card.id), ["revenue", "transactions", "average_ticket"]);
  const [revenue, transactions, ticket] = cards;

  assert.equal(revenue.value, 2_130_000);
  assert.equal(revenue.compare, 2_000_000);
  assert.equal(revenue.delta.kind, "pct");
  close(revenue.delta.change, 0.065); // 2.130.000 / 2.000.000 - 1
  assert.equal(revenue.delta.tone, "up");

  assert.equal(transactions.value, 150);
  close(transactions.delta.change, -0.0625); // 150 / 160 - 1, turun sedikit: abu, bukan merah
  assert.equal(transactions.delta.tone, "down");

  close(ticket.value, 14_200); // 2.130.000 / 150
  close(ticket.compare, 12_500); // 2.000.000 / 160
  close(ticket.delta.change, 0.136);
  assert.equal(ticket.delta.tone, "up");
});

test("delta rule: tiny base under 5 is shown as the base, no data is a dash, big drop is red", () => {
  // Basis 0 transaksi: tidak ada data, jadi "—", bukan 0% atau +100%.
  assert.deepEqual(view.compareDelta(40_000, 0, 0), { kind: "none" });
  // Basis 1-4 transaksi: tampil "Nov Rp 6.000" abu, tanpa persen.
  assert.deepEqual(view.compareDelta(10_000, 6_000, 2), { kind: "tiny", base: 6_000 });
  assert.deepEqual(view.compareDelta(3, 1, 1), { kind: "tiny", base: 1 });
  // Basis 5 sudah boleh persen.
  assert.equal(view.compareDelta(6, 5, 5).kind, "pct");
  // Turun 10% atau lebih: merah. Kurang dari itu: abu. Tepat sama: datar.
  assert.equal(view.compareDelta(180_000, 200_000, 16).tone, "drop");
  assert.equal(view.compareDelta(181_000, 200_000, 16).tone, "down");
  assert.deepEqual(view.compareDelta(100, 100, 50), { kind: "pct", change: 0, tone: "flat" });
  // Periode berjalan kosong melawan pembanding yang ramai: -100%, merah.
  assert.deepEqual(view.compareDelta(0, 50_000, 10), { kind: "pct", change: -1, tone: "drop" });
  // Rata-rata pembanding null (tanpa transaksi): "—".
  assert.deepEqual(view.compareDelta(null, null, 0), { kind: "none" });
});

test("KPI cards fall back to tiny and empty rules from the totals", () => {
  const tiny = view.buildKpis({
    ...overview,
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

  const empty = view.buildKpis({
    ...overview,
    totals: {
      current: { revenue: 0, transactions: 0, average_ticket: null },
      compare: { revenue: 0, transactions: 0, average_ticket: null },
      previous: { revenue: 0, transactions: 0, average_ticket: null },
    },
  });
  assert.deepEqual(empty.map((card) => [card.value, card.delta.kind]), [[0, "none"], [0, "none"], [null, "none"]]);
});

test("change labels use the locale, a real minus sign, and one decimal", () => {
  assert.equal(view.formatChange(0.065, "ID"), "+6,5%");
  assert.equal(view.formatChange(-0.0625, "ID"), "−6,3%");
  assert.equal(view.formatChange(0.136, "EN"), "+13.6%");
  assert.equal(view.formatChange(0, "ID"), "±0%");
  assert.equal(view.formatChange(-1, "ID"), "−100%");
  assert.equal(view.formatChange(12.5, "ID"), "10×+"); // di atas +999%
});

// ---------------------------------------------------------------------------
// Grafik omzet per hari.
// ---------------------------------------------------------------------------

test("daily bars fill every day, mark today partial and empty days, and scale to the peak", () => {
  const chart = view.buildBars(summary.series, overview);

  assert.equal(chart.unit, "day");
  assert.equal(chart.buckets.length, 18); // 1-18 Des
  assert.deepEqual(chart.buckets.map((b) => b.key).slice(0, 4), ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"]);

  // Jumlah batang = total kartu omzet (satu angka, satu nilai).
  assert.equal(chart.buckets.reduce((sum, b) => sum + b.revenue, 0), overview.totals.current.revenue);

  const third = chart.buckets[2];
  assert.deepEqual([third.revenue, third.isEmpty, third.isPartial], [0, true, false]);

  const today = chart.buckets[17];
  assert.deepEqual([today.key, today.revenue, today.isPartial, today.isEmpty], ["2026-12-18", 90_000, true, false]);
  assert.ok(chart.buckets.slice(0, 17).every((b) => !b.isPartial));

  // Puncak hari penuh: Sabtu 12 Des 240.000, tingginya 100%.
  assert.deepEqual(chart.peak, { key: "2026-12-12", revenue: 240_000 });
  assert.equal(chart.buckets[11].heightPct, 100);
  assert.equal(chart.buckets[0].heightPct, 50); // 120.000 / 240.000
  assert.equal(today.heightPct, 37.5); // 90.000 / 240.000
  assert.equal(third.heightPct, 0);

  // Rata-rata hari penuh: 17 hari (termasuk 3 Des yang kosong), hari ini tidak ikut.
  assert.equal(chart.fullAverage, 120_000); // 2.040.000 / 17
  // Pembanding: rata-rata per hari seluruh November = 3.300.000 / 30.
  assert.equal(chart.compareAverage, 110_000);
  close(chart.compareHeightPct, (110_000 / 240_000) * 100);
  // Hari terendah di antara hari penuh yang berdata.
  assert.deepEqual(chart.lowest, { key: "2026-12-06", revenue: 90_000 });
});

test("peak ignores today's partial bar, and the scale keeps the comparison line inside", () => {
  const series = [
    { date: "2026-12-01", revenue: 50_000, transactions: 5 },
    { date: "2026-12-02", revenue: 400_000, transactions: 30 }, // hari ini, sebagian
  ];
  const payload = {
    ...overview,
    windows: { ...overview.windows, current: { date_from: "2026-12-01", date_to: "2026-12-02", until: "10:00:00" } },
    totals: { ...overview.totals, previous: { revenue: 6_000_000, transactions: 400, average_ticket: 15_000 } },
  };
  const chart = view.buildBars(series, payload);

  assert.deepEqual(chart.peak, { key: "2026-12-01", revenue: 50_000 });
  assert.equal(chart.compareAverage, 200_000); // 6.000.000 / 30
  assert.equal(chart.buckets[1].heightPct, 100); // skala = 400.000
  assert.equal(chart.compareHeightPct, 50);
});

test("no comparison line when the previous period had no sales, and no peak on day one", () => {
  const payload = {
    ...overview,
    windows: { ...overview.windows, current: { date_from: "2026-12-01", date_to: "2026-12-01", until: "09:00:00" } },
    totals: { ...overview.totals, previous: { revenue: 0, transactions: 0, average_ticket: null } },
  };
  const chart = view.buildBars([{ date: "2026-12-01", revenue: 30_000, transactions: 2 }], payload);

  assert.equal(chart.compareAverage, null);
  assert.equal(chart.compareHeightPct, null);
  assert.equal(chart.peak, null);
  assert.equal(chart.fullAverage, null);
  assert.deepEqual(chart.buckets.map((b) => [b.key, b.isPartial, b.heightPct]), [["2026-12-01", true, 100]]);
});

test("year chart uses months, compares with the previous year's average month", () => {
  const payload = {
    ...overview,
    period: "year",
    windows: {
      current: { date_from: "2026-01-01", date_to: "2026-03-10", until: "12:00:00" },
      compare: { date_from: "2025-01-01", date_to: "2025-03-10", until: "12:00:00" },
      previous: { date_from: "2025-01-01", date_to: "2025-12-31", until: null },
    },
    totals: { ...overview.totals, previous: { revenue: 24_000_000, transactions: 2000, average_ticket: 12_000 } },
  };
  const series = [
    { date: "2026-01", revenue: 3_000_000, transactions: 200 },
    { date: "2026-03", revenue: 1_000_000, transactions: 70 },
  ];
  const chart = view.buildBars(series, payload);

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
  const chart = view.buildBars(summary.series, overview);
  const labels = view.barLabels(chart, "month", "ID");

  // Semua tanggal di layar lebar; di HP tanggal 1, kelipatan 5, dan hari ini.
  assert.deepEqual(labels.map((l) => l.text).slice(0, 3), ["1", "2", "3"]);
  assert.ok(labels.every((l) => l.wide));
  assert.deepEqual(labels.filter((l) => l.narrow).map((l) => l.text), ["1", "5", "10", "15", "18"]);
  // 12 Des 2026 jatuh hari Sabtu, 6 Des hari Minggu (kalender 2026).
  assert.equal(labels[11].long, "Sab, 12 Des");
  assert.equal(labels[5].long, "Min, 6 Des");
  assert.equal(view.barLabels(chart, "month", "EN")[11].long, "Sat, 12 Dec");

  const week = view.buildBars(summary.series.slice(-5), {
    ...overview,
    period: "week",
    windows: { ...overview.windows, current: { date_from: "2026-12-14", date_to: "2026-12-18", until: "14:30:00" } },
  });
  assert.deepEqual(view.barLabels(week, "week", "ID").map((l) => l.text), ["Sen 14", "Sel 15", "Rab 16", "Kam 17", "Jum 18"]);
});

// ---------------------------------------------------------------------------
// Tabel per cabang.
// ---------------------------------------------------------------------------

test("branch rows sort by omzet, share the top bar, and carry their own delta", () => {
  const rows = view.buildBranchRows(overview.branches);

  assert.deepEqual(rows.map((r) => r.name), ["Rawamangun", "Cempaka Putih", "Bekasi Timur", "Matraman", "Kisaran"]);
  assert.deepEqual(rows.map((r) => r.shareOfTop), [1, 0.9, 0.18, 0.04, 0.01]);
  assert.deepEqual(rows.map((r) => r.transactions), [70, 60, 12, 5, 3]);
  close(rows[0].averageTicket, 1_000_000 / 70);
  assert.equal(rows[1].averageTicket, 15_000);

  const deltas = rows.map((r) => r.delta);
  close(deltas[0].change, 1_000_000 / 864_000 - 1);
  assert.equal(deltas[0].tone, "up");
  close(deltas[1].change, 900_000 / 930_000 - 1);
  assert.equal(deltas[1].tone, "down"); // -3,2%: abu
  assert.deepEqual(deltas[2], { kind: "pct", change: -0.1, tone: "drop" }); // -10%: merah
  assert.deepEqual(deltas[3], { kind: "none" }); // bulan lalu tanpa transaksi
  assert.deepEqual(deltas[4], { kind: "tiny", base: 6_000 }); // 2 transaksi bulan lalu
  assert.equal(rows[4].isActive, false);

  // Jumlah baris = total kartu.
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

// ---------------------------------------------------------------------------
// Metode bayar dan terlaris.
// ---------------------------------------------------------------------------

test("payment mix: Tunai, QRIS, Lainnya with shares that add up to 100", () => {
  const mix = view.buildPaymentMix(summary.payment_methods);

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
  assert.deepEqual(view.buildPaymentMix([{ method: "CASH", count: 0, total: 0 }]), []);
});

test("top products keep backend order and draw the bar from share_of_top", () => {
  const rows = view.buildTopProducts(overview.top_products);

  assert.deepEqual(rows.map((r) => [r.rank, r.name, r.revenue, r.widthPct]), [
    [1, "Kertas HVS A4", 400_000, 100],
    [2, "Fotokopi A4", 300_000, 75],
    [3, "Jilid spiral", 100_000, 25],
  ]);
});

// ---------------------------------------------------------------------------
// Label tanggal dan judul.
// ---------------------------------------------------------------------------

test("date range and period labels", () => {
  assert.equal(view.formatDateRange("2026-11-01", "2026-11-18", "ID"), "1–18 Nov");
  assert.equal(view.formatDateRange("2026-11-28", "2026-12-04", "ID"), "28 Nov – 4 Des");
  assert.equal(view.formatDateRange("2025-12-29", "2026-01-01", "ID"), "29 Des 2025 – 1 Jan 2026");
  assert.equal(view.formatDateRange("2026-12-18", "2026-12-18", "EN"), "18 Dec");
  // Rentang di tahun lain dari periode berjalan menyebut tahunnya.
  assert.equal(view.formatDateRange("2025-01-01", "2025-12-18", "ID", 2026), "1 Jan – 18 Des 2025");
  assert.equal(view.formatAsOf(AS_OF, "ID"), "Jumat 18 Des 14.30");
  assert.equal(view.formatAsOf(AS_OF, "EN"), "Friday 18 Dec 14:30");
  assert.equal(view.formatTime("14:30:00", "ID"), "14.30");
  // 01.12 UTC = 08.12 WIB pada hari yang sama.
  assert.equal(view.formatStamp("2026-12-18T01:12:00+00:00", "ID"), "Jum, 18 Des 08.12");
  assert.equal(view.formatStamp("2026-12-17T20:00:00Z", "EN"), "Fri, 18 Dec 03:00");
  assert.equal(view.monthName("2026-12-01", "ID"), "Desember 2026");
  assert.equal(view.monthShort("2026-11-01", "ID"), "Nov");
  assert.equal(view.quarterOf("2026-12-18"), 4);
  assert.equal(view.quarterOf("2026-07-01"), 3);
});

// ---------------------------------------------------------------------------
// Unduhan: rentang yang benar-benar dipakai /reporting/export.
// ---------------------------------------------------------------------------

test("export windows match the backend's rolling periods, ending today in WIB", () => {
  assert.deepEqual(view.exportWindow("week", "2026-12-18"), { date_from: "2026-12-11", date_to: "2026-12-18" });
  assert.deepEqual(view.exportWindow("month", "2026-12-18"), { date_from: "2026-11-18", date_to: "2026-12-18" });
  assert.deepEqual(view.exportWindow("quarter", "2026-12-18"), { date_from: "2026-09-19", date_to: "2026-12-18" });
  assert.deepEqual(view.exportWindow("year", "2026-12-18"), { date_from: "2025-12-18", date_to: "2026-12-18" });
  // Riwayat: tanggal WIB saat file dibuat. 20.00 UTC 17 Des = 03.00 WIB 18 Des.
  assert.deepEqual(view.historyWindow("month", "2026-12-17T20:00:00Z"), { date_from: "2026-11-18", date_to: "2026-12-18" });
});

// ---------------------------------------------------------------------------
// Keadaan layar.
// ---------------------------------------------------------------------------

test("screen states: loading, stale, error with and without data, new store", () => {
  assert.equal(view.screenState({ data: null, loading: true, error: false }), "loading");
  assert.equal(view.screenState({ data: null, loading: false, error: true }), "error");
  assert.equal(view.screenState({ data: overview, loading: true, error: false }), "stale");
  assert.equal(view.screenState({ data: overview, loading: false, error: true }), "error-with-data");
  assert.equal(view.screenState({ data: overview, loading: false, error: false }), "ready");

  const fresh = {
    ...overview,
    branches: [{ ...overview.branches[0], current: { revenue: 0, transactions: 0, average_ticket: null } }],
    totals: {
      current: { revenue: 0, transactions: 0, average_ticket: null },
      compare: { revenue: 0, transactions: 0, average_ticket: null },
      previous: { revenue: 0, transactions: 0, average_ticket: null },
    },
    top_products: [],
  };
  assert.equal(view.screenState({ data: fresh, loading: false, error: false }), "empty");
});

test("only the latest request may update the page", () => {
  const gate = view.createLatestGate();
  const first = gate.next();
  const second = gate.next();

  assert.equal(gate.isLatest(first), false); // jawaban lama yang datang terlambat diabaikan
  assert.equal(gate.isLatest(second), true);
});
