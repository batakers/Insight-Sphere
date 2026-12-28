// R6 (SPEC 7, Tahap 1R): data tetap untuk test Beranda.
//
// Bentuknya sama persis dengan jawaban API: `GET /dashboard/beranda` (R5,
// `backend/domains/dashboard/schemas.py`), `GET /branches`,
// `GET /finance/cash-sessions`, dan `GET /inventory/stock/summary`.
// Waktunya Jumat 18 Des 2026 pukul 14.30 WIB, sepuluh cabang aktif.
// Angka yang diharapkan dihitung tangan di `beranda-view.test.mjs`.

export const AS_OF = "2026-12-18T14:30:00+07:00";
export const TODAY = "2026-12-18";
export const DATES = [
  "2026-12-12", // Sab
  "2026-12-13", // Min
  "2026-12-14", // Sen
  "2026-12-15", // Sel
  "2026-12-16", // Rab
  "2026-12-17", // Kam
  "2026-12-18", // Jum, hari ini
];

/**
 * Per cabang: persen 6 hari lalu (rasio x 100, `null` = rasio null), omzet
 * hari ini, nilai biasa hari ini, dan jam transaksi terakhir (WIB).
 * Omzet hari lalu = rasio x biasa, jadi rasio API = omzet / biasa.
 */
const BRANCHES = [
  { nbr: 1, name: "Cempaka Putih", past: [104, 112, 98, 101, 96, 108], today: 2_640_000, usual: 2_400_000, last: "14:28" },
  { nbr: 2, name: "Rawamangun", past: [97, 103, 95, 99, 92, 100], today: 1_980_000, usual: 2_040_000, last: "14:22" },
  { nbr: 3, name: "Pulogadung", past: [99, 94, 91, 96, 102, 95], today: 1_120_000, usual: 1_330_000, last: "11:52" },
  { nbr: 4, name: "Kelapa Gading", past: [108, 115, 104, 100, 106, 103], today: 2_310_000, usual: 2_200_000, last: "14:29" },
  { nbr: 5, name: "Bekasi Barat", past: [93, 101, 97, 90, 94, 98], today: 1_760_000, usual: 1_830_000, last: "14:15" },
  // Sel 15 = 69,96 % (tampil 70 %, kuning); Rab 16 = 66 % (merah).
  { nbr: 6, name: "Bekasi Timur", past: [88, 90, 83, 69.96, 66, 79], today: 820_000, usual: 1_010_000, last: "14:05" },
  { nbr: 7, name: "Jatinegara", past: [102, 99, 105, 97, 101, 104], today: 2_050_000, usual: 1_990_000, last: "14:26" },
  // Rab 16 = 84,96 % (tampil 85 %, abu). Terakhir 13.31: 59 menit, belum sepi.
  { nbr: 8, name: "Matraman", past: [95, 92, 81, 94, 84.96, 93], today: 1_540_000, usual: 1_690_000, last: "13:31" },
  { nbr: 9, name: "Pondok Kelapa", past: [100, 97, 93, 102, 99, 101], today: 1_870_000, usual: 1_890_000, last: "14:18" },
  // Min 13 tutup: tanpa transaksi dan tanpa pembanding, rasio null.
  { nbr: 10, name: "Duren Sawit", past: [106, null, 100, 104, 98, 107], today: 2_330_000, usual: 2_160_000, last: "14:24" },
];

function day(date, revenue, usual, referenceDays, isToday = false) {
  return {
    date,
    revenue,
    usual,
    ratio: usual == null || usual === 0 ? null : revenue / usual,
    reference_days: referenceDays,
    is_today: isToday,
  };
}

function branchRow({ nbr, name, past, today, usual, last }) {
  const days = past.map((percent, index) =>
    percent == null
      ? day(DATES[index], 0, null, 0)
      : day(DATES[index], Math.round((percent / 100) * usual), usual, 4),
  );
  days.push(day(TODAY, today, usual, 4, true));
  return {
    store_nbr: nbr,
    name,
    today_revenue: today,
    last_sale_at: `${TODAY}T${last}:00+07:00`,
    days,
  };
}

/** Omzet per jam: 08-13 selesai, 14 berjalan (s.d. 14.30). */
const HOURS = [
  { hour: 8, revenue: 1_180_000, transactions: 83, yesterday: 1_100_000 },
  { hour: 9, revenue: 2_250_000, transactions: 157, yesterday: 2_050_000 },
  { hour: 10, revenue: 2_950_000, transactions: 206, yesterday: 2_700_000 },
  { hour: 11, revenue: 3_410_000, transactions: 238, yesterday: 3_150_000 },
  { hour: 12, revenue: 2_880_000, transactions: 201, yesterday: 2_800_000 },
  { hour: 13, revenue: 3_510_000, transactions: 245, yesterday: 3_100_000 },
  { hour: 14, revenue: 2_240_000, transactions: 154, yesterday: 2_050_000 },
];

export function berandaPayload() {
  const buckets = HOURS.map(({ hour, revenue, transactions, yesterday }) => ({
    hour,
    revenue,
    transactions,
    yesterday_revenue: yesterday,
    is_partial: hour === 14,
  }));
  const todayTotal = buckets.reduce((sum, bucket) => sum + bucket.revenue, 0);
  const yesterdayTotal = buckets.reduce((sum, bucket) => sum + bucket.yesterday_revenue, 0);
  const branches = BRANCHES.map(branchRow);
  return {
    as_of: AS_OF,
    date: TODAY,
    hourly: {
      current_hour: 14,
      buckets,
      today_total: todayTotal,
      today_transactions: buckets.reduce((sum, bucket) => sum + bucket.transactions, 0),
      yesterday_same_time_total: yesterdayTotal,
      yesterday_same_time_transactions: 1_201,
      change_vs_yesterday: todayTotal / yesterdayTotal - 1,
    },
    branches_7d: {
      dates: DATES,
      branches,
      today_total: branches.reduce((sum, row) => sum + row.today_revenue, 0),
    },
    // Urutan sengaja diacak; helper mengurutkan dari omzet terbesar.
    top_products_today: [
      { product_id: "p-5", name: "Pas foto 3×4", revenue: 720_000, quantity: 48, share_of_top: 720_000 / 2_180_000 },
      { product_id: "p-1", name: "Fotokopi A4 hitam-putih", revenue: 2_180_000, quantity: 7_266, share_of_top: 1 },
      { product_id: "p-4", name: "Jilid spiral", revenue: 960_000, quantity: 64, share_of_top: 960_000 / 2_180_000 },
      { product_id: "p-2", name: "Print A4 berwarna", revenue: 1_640_000, quantity: 820, share_of_top: 1_640_000 / 2_180_000 },
      { product_id: "p-3", name: "Kertas HVS A4 70 gsm", revenue: 1_390_000, quantity: 26, share_of_top: 1_390_000 / 2_180_000 },
    ],
  };
}

/** `GET /branches`: jam buka 08.00-21.00, Kelapa Gading sampai 22.00. Hanya Pulogadung punya telepon. */
export function branchList() {
  return BRANCHES.map(({ nbr, name }) => ({
    id: `00000000-0000-4000-8000-${String(nbr).padStart(12, "0")}`,
    store_nbr: nbr,
    branch_code: `CB${nbr}`,
    name,
    address: `Jl. Cabang ${nbr}`,
    phone: nbr === 3 ? "(021) 489-0123" : null,
    email: null,
    opening_time: "08:00:00",
    closing_time: nbr === 4 ? "22:00:00" : "21:00:00",
    is_active: true,
    created_at: "2026-01-02T03:00:00Z",
    updated_at: "2026-01-02T03:00:00Z",
    deleted_at: null,
  }));
}

function session(id, storeNbr, endTime, difference, status = "closed") {
  return {
    id,
    cashier_id: `kasir-${id}`,
    store_nbr: storeNbr,
    start_time: "2026-12-18T01:00:00Z",
    end_time: endTime,
    opening_balance: 500_000,
    expected_closing_balance: status === "closed" ? 1_500_000 : null,
    actual_closing_balance: status === "closed" ? 1_500_000 + (difference ?? 0) : null,
    difference,
    difference_to_explain: difference,
    earlier_differences: [],
    status,
  };
}

/**
 * `GET /finance/cash-sessions`: 12 shift tutup hari ini (WIB) di cabang aktif.
 * Hanya Rawamangun yang selisih (-45.000, tutup 13.05 WIB).
 */
export function cashSessions() {
  return [
    session("s-01", 2, "2026-12-18T06:05:00Z", -45_000), // 13.05 WIB
    session("s-02", 1, "2026-12-18T07:00:00Z", 0),
    session("s-03", 3, "2026-12-18T07:01:00Z", 0),
    session("s-04", 4, "2026-12-18T07:02:00Z", 0),
    session("s-05", 5, "2026-12-18T07:03:00Z", 0),
    session("s-06", 6, "2026-12-18T07:04:00Z", 0.4), // sisa pecahan float, dibulatkan jadi Rp 0
    session("s-07", 7, "2026-12-18T07:05:00Z", 0),
    session("s-08", 8, "2026-12-18T07:06:00Z", 0),
    session("s-09", 9, "2026-12-18T07:07:00Z", 0),
    session("s-10", 10, "2026-12-18T07:08:00Z", 0),
    session("s-11", 1, "2026-12-18T02:00:00Z", 0),
    session("s-12", 2, "2026-12-17T17:30:00Z", 0), // 18 Des 00.30 WIB: sudah hari ini
    session("s-13", 3, null, null, "open"), // masih buka
    session("s-14", 4, "2026-12-17T14:00:00Z", -20_000), // 17 Des 21.00 WIB: kemarin
    session("s-15", 11, "2026-12-18T05:00:00Z", -10_000), // cabang 11 di luar Beranda (nonaktif)
  ];
}

/** `GET /inventory/stock/summary`: 3 habis + 4 kritis = 7 (sama dengan angka menu Inventaris). */
export function stockSummary() {
  return {
    total_products: 120,
    safe: 100,
    low: 13,
    critical: 4,
    overstock: 0,
    out_of_stock: 3,
    total_inventory_value: 48_500_000,
  };
}

/** Data sedikit (papan "Keadaan layar"): satu cabang baru, 3 transaksi hari ini, 1 kemarin. */
export function tinyPayload() {
  const days = DATES.map((date, index) => {
    const isToday = date === TODAY;
    if (index < 5) return day(date, 0, null, 0);
    return day(date, isToday ? 42_000 : 12_000, null, 0, isToday); // baru buka kemarin
  });
  return {
    as_of: AS_OF,
    date: TODAY,
    hourly: {
      current_hour: 14,
      buckets: [
        { hour: 8, revenue: 0, transactions: 0, yesterday_revenue: 0, is_partial: false },
        { hour: 9, revenue: 15_000, transactions: 1, yesterday_revenue: 12_000, is_partial: false },
        { hour: 10, revenue: 0, transactions: 0, yesterday_revenue: 0, is_partial: false },
        { hour: 11, revenue: 0, transactions: 0, yesterday_revenue: 0, is_partial: false },
        { hour: 12, revenue: 27_000, transactions: 2, yesterday_revenue: 0, is_partial: false },
        { hour: 13, revenue: 0, transactions: 0, yesterday_revenue: 0, is_partial: false },
        { hour: 14, revenue: 0, transactions: 0, yesterday_revenue: 0, is_partial: true },
      ],
      today_total: 42_000,
      today_transactions: 3,
      yesterday_same_time_total: 12_000,
      yesterday_same_time_transactions: 1,
      change_vs_yesterday: 42_000 / 12_000 - 1,
    },
    branches_7d: {
      dates: DATES,
      branches: [{ store_nbr: 11, name: "Cibubur", today_revenue: 42_000, last_sale_at: `${TODAY}T12:40:00+07:00`, days }],
      today_total: 42_000,
    },
    top_products_today: [
      { product_id: "p-9", name: "Fotokopi A4 hitam-putih", revenue: 27_000, quantity: 90, share_of_top: 1 },
      { product_id: "p-8", name: "Map plastik", revenue: 15_000, quantity: 5, share_of_top: 15_000 / 27_000 },
    ],
  };
}

/** Toko baru: satu cabang, belum ada transaksi sama sekali. */
export function emptyPayload() {
  return {
    as_of: AS_OF,
    date: TODAY,
    hourly: {
      current_hour: 14,
      buckets: [
        { hour: 8, revenue: 0, transactions: 0, yesterday_revenue: 0, is_partial: false },
        { hour: 9, revenue: 0, transactions: 0, yesterday_revenue: 0, is_partial: false },
        { hour: 10, revenue: 0, transactions: 0, yesterday_revenue: 0, is_partial: false },
        { hour: 11, revenue: 0, transactions: 0, yesterday_revenue: 0, is_partial: false },
        { hour: 12, revenue: 0, transactions: 0, yesterday_revenue: 0, is_partial: false },
        { hour: 13, revenue: 0, transactions: 0, yesterday_revenue: 0, is_partial: false },
        { hour: 14, revenue: 0, transactions: 0, yesterday_revenue: 0, is_partial: true },
      ],
      today_total: 0,
      today_transactions: 0,
      yesterday_same_time_total: 0,
      yesterday_same_time_transactions: 0,
      change_vs_yesterday: null,
    },
    branches_7d: {
      dates: DATES,
      branches: [
        {
          store_nbr: 1,
          name: "Cabang Utama",
          today_revenue: 0,
          last_sale_at: null,
          days: DATES.map((date) => day(date, 0, null, 0, date === TODAY)),
        },
      ],
      today_total: 0,
    },
    top_products_today: [],
  };
}
