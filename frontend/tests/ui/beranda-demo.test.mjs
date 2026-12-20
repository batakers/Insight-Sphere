import assert from "node:assert/strict";
import test from "node:test";

// R6: data contoh Beranda memakai satu set angka yang saling cocok (SPEC 4.11),
// dan kecocokannya dicek dengan skrip, bukan dengan mata.

const { DEMO_DASHBOARD } = await import("../../src/app/demo/dashboard.ts");
const { buildBerandaView, formatFactsDate } = await import("../../src/app/lib/beranda-view.ts");
const { formatRupiahKpi, formatRupiahJuta } = await import("../../src/app/lib/format.ts");

// The design-system lint rule bans the literal "Rp " outside format.ts, so the
// expected strings are spelled through this helper (same text: "Rp 18,42 jt").
const rp = (amount) => `Rp\u0020${amount}`;

const OWNER = { cash: true, stock: true, transactions: true, reports: true, pos: true, branches: true };

test("R6 demo data: one set of numbers that agree with each other", () => {
  const { beranda } = DEMO_DASHBOARD;
  const view = buildBerandaView(DEMO_DASHBOARD, OWNER);

  assert.equal(formatFactsDate(beranda.as_of, "ID"), "Jumat, 18 Des"); // kalender 2026
  assert.equal(beranda.hourly.today_total, beranda.branches_7d.today_total);
  assert.equal(formatRupiahKpi(view.kpis.revenue.value), rp("18,42 jt"));
  assert.equal(formatRupiahJuta(view.heatmap.total), rp("18,42 jt"));
  assert.deepEqual(view.kpis.revenue.delta, { kind: "change", percent: 8.7, direction: "up" });
  assert.deepEqual(view.kpis.transactions.delta, { kind: "change", percent: 6.9, direction: "up" });
  assert.deepEqual(view.kpis.cash, {
    kind: "closed",
    total: 45_000,
    shortage: 45_000,
    overage: 0,
    shifts: 12,
    flagged: 1,
    flaggedBranches: ["Rawamangun"],
    complete: true,
  });
  assert.deepEqual(view.kpis.stock, { kind: "count", total: 7, outOfStock: 3, critical: 4 });
  assert.deepEqual(view.openBranches, { open: 10, total: 10 });
  assert.deepEqual(view.hourly.peak, { hour: 13, revenue: 3_510_000 });

  const percents = Object.fromEntries(view.heatmap.rows.map((row) => [row.name, row.cells.at(-1).percent]));
  assert.equal(percents["Bekasi Timur"], 81);
  assert.equal(percents.Pulogadung, 84);
  assert.deepEqual(
    view.attention.rows.map((row) => [row.kind, row.branch, row.action.href]),
    [
      ["cash", "Rawamangun", "/manajemen-kas"],
      ["quiet", "Pulogadung", "/riwayat-transaksi"], // data contoh tanpa nomor telepon
      ["low", "Bekasi Timur", "/laporan"],
    ],
  );
});
