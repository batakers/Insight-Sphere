// Data tetap untuk tests/ui/laporan-view.test.mjs (R7). Bentuknya sama dengan
// GET /reporting/sales-overview. Angkanya saling cocok: jumlah omzet cabang = total =
// jumlah seri harian = jumlah metode bayar, seperti satu potret dari backend.
//
// Jumat 18 Des 2026 14.30 WIB, periode "Bulan ini". Jawaban dihitung tangan di test.

export const AS_OF = "2026-12-18T14:30:00+07:00";

const figures = (revenue, transactions) => ({
  revenue,
  transactions,
  average_ticket: transactions ? revenue / transactions : null,
});

const branch = (store_nbr, name, is_active, current, compare) => ({
  store_nbr,
  name,
  is_active,
  current: figures(...current),
  compare: figures(...compare),
});

// Omzet harian 1-18 Des (3 Des tanpa transaksi).
const daily = {
  "2026-12-01": 120_000,
  "2026-12-02": 130_000,
  "2026-12-04": 120_000,
  "2026-12-05": 160_000,
  "2026-12-06": 90_000,
  "2026-12-07": 120_000,
  "2026-12-08": 120_000,
  "2026-12-09": 120_000,
  "2026-12-10": 120_000,
  "2026-12-11": 130_000,
  "2026-12-12": 240_000,
  "2026-12-13": 90_000,
  "2026-12-14": 120_000,
  "2026-12-15": 120_000,
  "2026-12-16": 120_000,
  "2026-12-17": 120_000,
  "2026-12-18": 90_000,
};

export const overview = {
  as_of: AS_OF,
  period: "month",
  windows: {
    current: { date_from: "2026-12-01", date_to: "2026-12-18", until: "14:30:00" },
    compare: { date_from: "2026-11-01", date_to: "2026-11-18", until: "14:30:00" },
    previous: { date_from: "2026-11-01", date_to: "2026-11-30", until: null },
  },
  totals: {
    current: figures(2_130_000, 150),
    compare: figures(2_000_000, 160),
    previous: figures(3_300_000, 280),
  },
  // Urut nomor cabang, seperti dari backend.
  branches: [
    branch(1, "Cempaka Putih", true, [900_000, 60], [930_000, 66]),
    branch(2, "Rawamangun", true, [1_000_000, 70], [864_000, 76]),
    branch(3, "Bekasi Timur", true, [180_000, 12], [200_000, 16]),
    branch(4, "Matraman", true, [40_000, 5], [0, 0]),
    branch(5, "Kisaran", false, [10_000, 3], [6_000, 2]),
  ],
  series_unit: "day",
  series: Array.from({ length: 18 }, (_, index) => {
    const date = `2026-12-${String(index + 1).padStart(2, "0")}`;
    const revenue = daily[date] ?? 0;
    return {
      key: date,
      date_from: date,
      revenue,
      transactions: revenue === 0 ? 0 : date === "2026-12-18" ? 6 : 9,
      is_partial: index === 17,
    };
  }),
  // Urut omzet terbesar, seperti dari backend. SPLIT jatuh ke "Lainnya".
  payment_methods: [
    { method: "CASH", revenue: 1_300_000, transactions: 95 },
    { method: "QRIS", revenue: 820_000, transactions: 52 },
    { method: "SPLIT", revenue: 10_000, transactions: 3 },
  ],
  top_products: [
    { product_id: "p1", name: "Kertas HVS A4", revenue: 400_000, quantity: 80, share_of_top: 1 },
    { product_id: "p2", name: "Fotokopi A4", revenue: 300_000, quantity: 1500, share_of_top: 0.75 },
    { product_id: "p3", name: "Jilid spiral", revenue: 100_000, quantity: 20, share_of_top: 0.25 },
  ],
};
