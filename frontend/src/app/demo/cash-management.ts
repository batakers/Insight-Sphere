/**
 * Data contoh Shift & kas, hanya untuk mode demo (`isDemoDataEnabled()`).
 *
 * Bentuknya sama dengan jawaban `/finance/cash-sessions` dan `/petty-cash`, jadi halaman
 * memakai aturan yang sama dengan data asli. Kasir dan cabang diambil dari
 * contoh Pengguna, dan harinya mengikuti hari ini (WIB).
 */
import type { CashSessionResponse, PettyCashResponse } from "@/app/lib/finance-client";
import { todayWib } from "@/app/lib/shift-kas-view";
import { DEMO_USER_BRANCHES, DEMO_USERS } from "./users";

export const DEMO_CASH_BRANCHES = DEMO_USER_BRANCHES;

const DAY_MS = 24 * 60 * 60 * 1000;

interface DemoShift {
  username: string;
  daysAgo: number;
  start: string;
  opening: number;
  /** Not set while the shift is open. */
  closed?: { at: string; expected: number; counted: number; note?: string };
  petty?: { at: string; amount: number; description: string }[];
}

const at = (daysAgo: number, clock: string) =>
  new Date(`${todayWib(Date.now() - daysAgo * DAY_MS)}T${clock}:00+07:00`).toISOString();

function demoSession(shift: DemoShift, index: number): CashSessionResponse {
  const cashier = DEMO_USERS.find((user) => user.username === shift.username);
  const storeNbr = cashier?.store_nbr ?? 1;
  const expense = (shift.petty ?? []).reduce((sum, entry) => sum + entry.amount, 0);
  const sales = shift.closed ? shift.closed.expected - shift.opening + expense : 640_000;
  const difference = shift.closed ? shift.closed.counted - shift.closed.expected : null;
  return {
    id: `demo-shift-${index + 1}`,
    cashier_id: cashier?.id ?? "",
    cashier_name: cashier?.full_name ?? null,
    store_nbr: storeNbr,
    branch_name: DEMO_USER_BRANCHES.find((branch) => branch.store_nbr === storeNbr)?.name ?? null,
    start_time: at(shift.daysAgo, shift.start),
    end_time: shift.closed ? at(shift.daysAgo, shift.closed.at) : null,
    opening_balance: shift.opening,
    cash_sales: sales,
    petty_income: 0,
    petty_expense: expense,
    cash_refunds: 0,
    qris_sales: 380_000,
    expected_closing_balance: shift.closed?.expected ?? shift.opening + sales - expense,
    actual_closing_balance: shift.closed?.counted ?? null,
    difference,
    counted_at: shift.closed ? at(shift.daysAgo, shift.closed.at) : null,
    count_attempts: shift.closed ? 1 : 0,
    first_difference: difference,
    last_blind_difference: difference,
    first_counted_balance: shift.closed?.counted ?? null,
    first_counted_difference: difference,
    difference_to_explain: difference,
    earlier_differences: [],
    difference_note: shift.closed?.note ?? null,
    checked_by_name: null,
    checked_at: null,
    status: shift.closed ? "closed" : "open",
  };
}

const SHIFTS: DemoShift[] = [
  {
    username: "dimas",
    daysAgo: 0,
    start: "07:58",
    opening: 300_000,
    closed: { at: "14:02", expected: 1_300_000, counted: 1_255_000, note: "Kembalian pelanggan jam 11.40 lebih" },
    petty: [{ at: "10:15", amount: 50_000, description: "Galon dan gas" }],
  },
  { username: "nanda", daysAgo: 0, start: "07:50", opening: 200_000, closed: { at: "13:30", expected: 1_084_000, counted: 1_084_000 } },
  {
    username: "ayu",
    daysAgo: 0,
    start: "08:02",
    opening: 300_000,
    petty: [{ at: "09:40", amount: 35_000, description: "Plastik kresek" }],
  },
  { username: "bayu", daysAgo: 0, start: "08:05", opening: 300_000 },
  { username: "fajar", daysAgo: 0, start: "08:10", opening: 250_000 },
  { username: "lia", daysAgo: 1, start: "14:00", opening: 300_000, closed: { at: "21:04", expected: 1_742_000, counted: 1_752_000, note: "Uang parkir ikut masuk laci" } },
  { username: "ayu", daysAgo: 1, start: "08:00", opening: 300_000, closed: { at: "15:01", expected: 1_518_500, counted: 1_518_500 } },
];

export const DEMO_CASH_SESSIONS: CashSessionResponse[] = SHIFTS.map(demoSession);

/** Kas kecil hari ini. */
export const DEMO_PETTY_CASH: PettyCashResponse[] = SHIFTS.flatMap((shift, index) => {
  const session = DEMO_CASH_SESSIONS[index];
  return (shift.daysAgo === 0 ? (shift.petty ?? []) : []).map((entry, order) => ({
    id: `${session.id}-petty-${order + 1}`,
    cash_session_id: session.id,
    amount: entry.amount,
    description: entry.description,
    type: "expense" as const,
    created_at: at(shift.daysAgo, entry.at),
    recorded_by_name: session.cashier_name,
    store_nbr: session.store_nbr,
    branch_name: session.branch_name,
  }));
});
