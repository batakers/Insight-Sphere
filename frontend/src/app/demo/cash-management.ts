/**
 * Data contoh Shift & kas, hanya untuk mode demo (`isDemoDataEnabled()`).
 *
 * Bentuknya sama dengan jawaban `GET /finance/cash-sessions`, jadi halaman
 * memakai aturan yang sama dengan data asli. Kasir dan cabang diambil dari
 * contoh Pengguna, dan harinya mengikuti hari ini (WIB).
 */
import type { CashSessionResponse } from "@/app/lib/finance-client";
import { todayWib } from "@/app/lib/shift-kas-view";
import { DEMO_USER_BRANCHES, DEMO_USERS } from "./users";

export const DEMO_CASH_USERS = DEMO_USERS;
export const DEMO_CASH_BRANCHES = DEMO_USER_BRANCHES;

const DAY_MS = 24 * 60 * 60 * 1000;

interface DemoShift {
  username: string;
  daysAgo: number;
  start: string;
  opening: number;
  /** Not set while the shift is open. */
  closed?: { at: string; expected: number; counted: number };
}

function demoSession(shift: DemoShift, index: number): CashSessionResponse {
  const cashier = DEMO_USERS.find((user) => user.username === shift.username);
  const day = todayWib(Date.now() - shift.daysAgo * DAY_MS);
  const at = (clock: string) => new Date(`${day}T${clock}:00+07:00`).toISOString();
  return {
    id: `demo-shift-${index + 1}`,
    cashier_id: cashier?.id ?? "",
    store_nbr: cashier?.store_nbr ?? 1,
    store_id: null,
    start_time: at(shift.start),
    end_time: shift.closed ? at(shift.closed.at) : null,
    opening_balance: shift.opening,
    expected_closing_balance: shift.closed?.expected ?? null,
    actual_closing_balance: shift.closed?.counted ?? null,
    difference: shift.closed ? shift.closed.counted - shift.closed.expected : null,
    status: shift.closed ? "closed" : "open",
  };
}

const SHIFTS: DemoShift[] = [
  { username: "dimas", daysAgo: 0, start: "07:58", opening: 300_000, closed: { at: "14:02", expected: 1_300_000, counted: 1_255_000 } },
  { username: "nanda", daysAgo: 0, start: "07:50", opening: 200_000, closed: { at: "13:30", expected: 1_084_000, counted: 1_084_000 } },
  { username: "ayu", daysAgo: 0, start: "08:02", opening: 300_000 },
  { username: "bayu", daysAgo: 0, start: "08:05", opening: 300_000 },
  { username: "fajar", daysAgo: 0, start: "08:10", opening: 250_000 },
  { username: "lia", daysAgo: 1, start: "14:00", opening: 300_000, closed: { at: "21:04", expected: 1_742_000, counted: 1_752_000 } },
  { username: "ayu", daysAgo: 1, start: "08:00", opening: 300_000, closed: { at: "15:01", expected: 1_518_500, counted: 1_518_500 } },
];

export const DEMO_CASH_SESSIONS: CashSessionResponse[] = SHIFTS.map(demoSession);
