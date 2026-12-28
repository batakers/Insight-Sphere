/**
 * Data contoh Beranda (R6). Hanya dimuat kalau `isDemoDataEnabled()`.
 *
 * Satu set angka yang saling cocok dari papan Beranda di canvas: Jumat
 * 18 Des 2026 pukul 14.30 WIB, sepuluh cabang, omzet Rp 18,42 jt. Bentuknya
 * sama dengan jawaban API (`BerandaSources`), jadi Beranda menghitungnya
 * dengan helper yang sama seperti data asli. Kecocokannya dicek
 * `tests/ui/beranda-demo.test.mjs`.
 */
import type { BranchResponse } from "@/app/lib/branch-client";
import type { BerandaBranchDay, BerandaBranchRow, DashboardBerandaResponse } from "@/app/lib/dashboard-client";
import type { BerandaSources } from "@/app/lib/beranda-view";
import type { CashSessionResponse } from "@/app/lib/finance-client";

const TODAY = "2026-12-18";
const DATES = ["2026-12-12", "2026-12-13", "2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", TODAY];

/** Persen 6 hari lalu, omzet hari ini, biasa hari ini, dan jam transaksi terakhir. */
const BRANCHES: { nbr: number; name: string; past: number[]; today: number; usual: number; last: string }[] = [
  { nbr: 1, name: "Cempaka Putih", past: [104, 112, 98, 101, 96, 108], today: 2_640_000, usual: 2_400_000, last: "14:28" },
  { nbr: 2, name: "Rawamangun", past: [97, 103, 95, 99, 92, 100], today: 1_980_000, usual: 2_040_000, last: "14:22" },
  { nbr: 3, name: "Pulogadung", past: [99, 94, 91, 96, 102, 95], today: 1_120_000, usual: 1_330_000, last: "11:52" },
  { nbr: 4, name: "Kelapa Gading", past: [108, 115, 104, 100, 106, 103], today: 2_310_000, usual: 2_200_000, last: "14:29" },
  { nbr: 5, name: "Bekasi Barat", past: [93, 101, 97, 90, 94, 98], today: 1_760_000, usual: 1_830_000, last: "14:15" },
  { nbr: 6, name: "Bekasi Timur", past: [88, 90, 83, 72, 66, 79], today: 820_000, usual: 1_010_000, last: "14:05" },
  { nbr: 7, name: "Jatinegara", past: [102, 99, 105, 97, 101, 104], today: 2_050_000, usual: 1_990_000, last: "14:26" },
  { nbr: 8, name: "Matraman", past: [95, 92, 81, 94, 97, 93], today: 1_540_000, usual: 1_690_000, last: "14:12" },
  { nbr: 9, name: "Pondok Kelapa", past: [100, 97, 93, 102, 99, 101], today: 1_870_000, usual: 1_890_000, last: "14:18" },
  { nbr: 10, name: "Duren Sawit", past: [106, 109, 100, 104, 98, 107], today: 2_330_000, usual: 2_160_000, last: "14:24" },
];

/** Omzet per jam hari ini dan kemarin (sampai 14.30), dan jumlah transaksinya. */
const HOURS = [
  { hour: 8, revenue: 1_180_000, transactions: 83, yesterday: 1_100_000 },
  { hour: 9, revenue: 2_250_000, transactions: 157, yesterday: 2_050_000 },
  { hour: 10, revenue: 2_950_000, transactions: 206, yesterday: 2_700_000 },
  { hour: 11, revenue: 3_410_000, transactions: 238, yesterday: 3_150_000 },
  { hour: 12, revenue: 2_880_000, transactions: 201, yesterday: 2_800_000 },
  { hour: 13, revenue: 3_510_000, transactions: 245, yesterday: 3_100_000 },
  { hour: 14, revenue: 2_240_000, transactions: 154, yesterday: 2_050_000 },
];

function day(date: string, revenue: number, usual: number, isToday = false): BerandaBranchDay {
  return { date, revenue, usual, ratio: revenue / usual, reference_days: 4, is_today: isToday };
}

const branchRows: BerandaBranchRow[] = BRANCHES.map(({ nbr, name, past, today, usual, last }) => ({
  store_nbr: nbr,
  name,
  today_revenue: today,
  last_sale_at: `${TODAY}T${last}:00+07:00`,
  days: [
    ...past.map((percent, index) => day(DATES[index], Math.round((percent / 100) * usual), usual)),
    day(TODAY, today, usual, true),
  ],
}));

const todayTotal = HOURS.reduce((sum, hour) => sum + hour.revenue, 0);
const yesterdayTotal = HOURS.reduce((sum, hour) => sum + hour.yesterday, 0);

const beranda: DashboardBerandaResponse = {
  as_of: `${TODAY}T14:30:00+07:00`,
  date: TODAY,
  hourly: {
    current_hour: 14,
    buckets: HOURS.map(({ hour, revenue, transactions, yesterday }) => ({
      hour,
      revenue,
      transactions,
      yesterday_revenue: yesterday,
      is_partial: hour === 14,
    })),
    today_total: todayTotal,
    today_transactions: HOURS.reduce((sum, hour) => sum + hour.transactions, 0),
    yesterday_same_time_total: yesterdayTotal,
    yesterday_same_time_transactions: 1_201,
    change_vs_yesterday: todayTotal / yesterdayTotal - 1,
  },
  branches_7d: {
    dates: DATES,
    branches: branchRows,
    today_total: branchRows.reduce((sum, row) => sum + row.today_revenue, 0),
  },
  top_products_today: [
    { product_id: "demo-1", name: "Fotokopi A4 hitam-putih", revenue: 2_180_000, quantity: 7_266, share_of_top: 1 },
    { product_id: "demo-2", name: "Print A4 berwarna", revenue: 1_640_000, quantity: 820, share_of_top: 1_640_000 / 2_180_000 },
    { product_id: "demo-3", name: "Kertas HVS A4 70 gsm", revenue: 1_390_000, quantity: 26, share_of_top: 1_390_000 / 2_180_000 },
    { product_id: "demo-4", name: "Jilid spiral", revenue: 960_000, quantity: 64, share_of_top: 960_000 / 2_180_000 },
    { product_id: "demo-5", name: "Pas foto 3×4", revenue: 720_000, quantity: 48, share_of_top: 720_000 / 2_180_000 },
  ],
};

/** Jam buka 08.00-22.00. Tanpa nomor telepon: data contoh tidak boleh menelepon nomor sungguhan. */
const branches: BranchResponse[] = BRANCHES.map(({ nbr, name }) => ({
  id: `demo-branch-${nbr}`,
  store_nbr: nbr,
  ml_store_nbr: null,
  branch_code: `DEMO${nbr}`,
  name,
  address: name,
  phone: null,
  email: null,
  opening_time: "08:00:00",
  closing_time: "22:00:00",
  is_active: true,
  created_at: "2026-01-02T03:00:00Z",
  updated_at: "2026-01-02T03:00:00Z",
  deleted_at: null,
}));

/** 12 shift tutup hari ini; hanya Rawamangun yang selisih -45.000 (tutup 13.05 WIB). */
const cashSessions: CashSessionResponse[] = Array.from({ length: 12 }, (_, index) => {
  const storeNbr = (index % 10) + 1;
  const difference = index === 1 ? -45_000 : 0;
  return {
    id: `demo-shift-${index + 1}`,
    cashier_id: `demo-cashier-${index + 1}`,
    cashier_name: null,
    store_nbr: storeNbr,
    branch_name: null,
    start_time: "2026-12-18T00:30:00Z",
    end_time: index === 1 ? "2026-12-18T06:05:00Z" : `2026-12-18T07:${String(index).padStart(2, "0")}:00Z`,
    opening_balance: 500_000,
    expected_closing_balance: 1_500_000,
    actual_closing_balance: 1_500_000 + difference,
    difference,
    cash_sales: 1_000_000,
    petty_income: 0,
    petty_expense: 0,
    cash_refunds: 0,
    qris_sales: 380_000,
    counted_at: "2026-12-18T06:05:00Z",
    count_attempts: 1,
    first_difference: difference,
    last_blind_difference: difference,
    first_counted_balance: null,
    first_counted_difference: difference,
    difference_to_explain: difference,
    earlier_differences: [],
    difference_note: null,
    checked_by_name: null,
    checked_at: null,
    status: "closed",
  };
});

export const DEMO_DASHBOARD: BerandaSources = {
  beranda,
  branches,
  cashSessions,
  stock: {
    total_products: 120,
    safe: 100,
    low: 13,
    critical: 4,
    out_of_stock: 3,
    overstock: 0,
    total_inventory_value: 48_500_000,
  },
};
