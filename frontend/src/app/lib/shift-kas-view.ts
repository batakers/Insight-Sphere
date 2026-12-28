/**
 * Shift & kas view rules (Ritma, SPEC 4.3)
 * ========================================
 * Pure functions that turn the shifts and the petty cash of one day into what
 * the page shows: rows, order, tab counts, search and branch filter, and the
 * facts lines. Components only format and lay out; tested in
 * `tests/ui/shift-kas-view.test.mjs`.
 *
 * Days and times are always WIB, whatever the device's time zone.
 * No value imports (types only), so `node --test` can load this file.
 */
import type { BranchResponse } from "./branch-client";
import type { CashSessionResponse, PettyCashResponse } from "./finance-client";

export const SHIFT_RULES = {
  /** Earliest day the date field accepts, so a half-typed year is not a day. */
  firstDay: "2020-01-01",
} as const;

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;
const COLLATOR = new Intl.Collator("id", { sensitivity: "base" });

function wibParts(iso: string): { day: string; minutes: number } {
  // The API sends UTC; a value without a zone is UTC too, never device time.
  const hasZone = /(?:[zZ]|[+-]\d{2}:?\d{2})$/.test(iso.trim());
  const wib = new Date(Date.parse(hasZone ? iso : `${iso}Z`) + WIB_OFFSET_MS);
  return { day: wib.toISOString().slice(0, 10), minutes: wib.getUTCHours() * 60 + wib.getUTCMinutes() };
}

/** WIB calendar day (YYYY-MM-DD) of an instant in epoch ms. */
export function todayWib(nowMs: number): string {
  return new Date(nowMs + WIB_OFFSET_MS).toISOString().slice(0, 10);
}

/** The calendar day before this one (YYYY-MM-DD). */
export function dayBefore(day: string): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** The typed or picked day when it is a real day up to today; null otherwise. */
export function parseDay(value: string, today: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < SHIFT_RULES.firstDay || value > today) return null;
  const parsed = new Date(`${value}T00:00:00Z`);
  // "2026-02-31" rolls over to March: not a real day.
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value ? value : null;
}

/* -------------------------------------------------------------------------
 * Rows
 * -----------------------------------------------------------------------*/

export type ShiftBranch = Pick<BranchResponse, "store_nbr" | "name" | "is_active">;

export interface DrawerCount {
  counted: number;
  difference: number;
}

export interface ShiftRow {
  id: string;
  /** Full name, else the username (the server decides); null when the account is gone. */
  cashier: string | null;
  initial: string;
  storeNbr: number;
  /** null when the server has no such branch ("Cabang 7"). */
  branch: string | null;
  open: boolean;
  startDay: string;
  startMinutes: number;
  endDay: string | null;
  endMinutes: number | null;
  opening: number;
  /** What `moneyLines` (shift-cash.ts) breaks the expected amount down into. */
  money: Pick<CashSessionResponse, "opening_balance" | "cash_sales" | "petty_income" | "petty_expense" | "cash_refunds">;
  /** Paid by QRIS during the shift: never in the drawer. */
  qris: number | null;
  /** Also known while open for admin and owner; a cashier sees it after counting. */
  expected: number | null;
  /** null while the shift is open: a count can still be done again. */
  counted: number | null;
  /** Counted − expected, in whole rupiah; null while the shift is open. */
  difference: number | null;
  /** The drawer was counted, but the shift was not closed yet. */
  countPending: boolean;
  /** The largest shortage and overage from before the balance was shown, which the last count no longer has. */
  before: number[];
  /** Set when somebody counted more than once: the first and the last count, to tell a typing slip from missing money. */
  recount: { attempts: number; first: DrawerCount | null; last: DrawerCount } | null;
  /** Why the money did not match, in the cashier's words. */
  note: string | null;
  check: { by: string | null; day: string; minutes: number } | null;
}

/** Whole rupiah: the API stores floats, and a leftover fraction is not a difference. `|| 0` drops −0. */
function rupiah(value: number | null): number | null {
  return value == null ? null : Math.round(value) || 0;
}

function toRow(session: CashSessionResponse): ShiftRow {
  const cashier = session.cashier_name?.trim() || null;
  const open = session.status === "open";
  const start = wibParts(session.start_time);
  const end = session.end_time ? wibParts(session.end_time) : null;
  const difference = open ? null : rupiah(session.difference);
  const counted = open ? null : rupiah(session.actual_closing_balance);
  const firstCounted = rupiah(session.first_counted_balance);
  const firstDifference = rupiah(session.first_counted_difference);
  return {
    id: session.id,
    cashier,
    initial: cashier ? cashier.charAt(0).toUpperCase() : "?",
    storeNbr: session.store_nbr,
    branch: session.branch_name,
    open,
    startDay: start.day,
    startMinutes: start.minutes,
    endDay: end?.day ?? null,
    endMinutes: end?.minutes ?? null,
    opening: rupiah(session.opening_balance) ?? 0,
    money: {
      opening_balance: session.opening_balance,
      cash_sales: session.cash_sales,
      petty_income: session.petty_income,
      petty_expense: session.petty_expense,
      cash_refunds: session.cash_refunds,
    },
    qris: rupiah(session.qris_sales),
    expected: rupiah(session.expected_closing_balance),
    counted,
    difference,
    before: open ? [] : session.earlier_differences.map(Math.round).filter((amount) => amount !== 0 && amount !== difference),
    countPending: open && session.counted_at != null,
    recount:
      session.count_attempts > 1 && counted != null && difference != null
        ? {
            attempts: session.count_attempts,
            first:
              firstCounted != null && firstDifference != null
                ? { counted: firstCounted, difference: firstDifference }
                : null,
            last: { counted, difference },
          }
        : null,
    note: session.difference_note?.trim() || null,
    check: session.checked_at ? { by: session.checked_by_name, ...wibParts(session.checked_at) } : null,
  };
}

/** The largest amount that has to be explained: the final difference, or one that a recount took away. */
export function openDifference(row: Pick<ShiftRow, "difference" | "before">): number {
  return [row.difference ?? 0, ...row.before].reduce((most, amount) => (Math.abs(amount) > Math.abs(most) ? amount : most));
}

export function hasDifference(row: Pick<ShiftRow, "difference" | "before">): boolean {
  return openDifference(row) !== 0;
}

/** Differences first (largest on top), then closed (latest first), then open (longest first). */
function compareRows(a: ShiftRow, b: ShiftRow): number {
  const rank = (row: ShiftRow) => (hasDifference(row) ? 0 : row.open ? 2 : 1);
  const at = (day: string | null, minutes: number | null) => `${day ?? ""} ${String(minutes ?? 0).padStart(4, "0")}`;
  if (rank(a) !== rank(b)) return rank(a) - rank(b);
  if (rank(a) === 0) {
    const size = Math.abs(openDifference(b)) - Math.abs(openDifference(a));
    if (size !== 0) return size;
  }
  if (rank(a) === 2) return at(a.startDay, a.startMinutes).localeCompare(at(b.startDay, b.startMinutes));
  return at(b.endDay, b.endMinutes).localeCompare(at(a.endDay, a.endMinutes));
}

export interface ShiftRowsInput {
  sessions: readonly CashSessionResponse[];
  /** The day on screen and the real today, both WIB (YYYY-MM-DD). */
  day: string;
  today: string;
}

/**
 * The shifts that ran on `day`: a night shift shows on both of its days, and
 * a shift nobody closed shows on every day until today.
 */
export function buildShiftRows({ sessions, day, today }: ShiftRowsInput): ShiftRow[] {
  // A shift opened between two page requests moves the list down by one, so
  // the same shift can arrive twice.
  const unique = new Map(sessions.map((session) => [session.id, session]));
  return [...unique.values()]
    .map(toRow)
    .filter((row) => row.startDay <= day && day <= (row.endDay ?? today))
    .sort(compareRows);
}

/* -------------------------------------------------------------------------
 * Tabs, filters, facts
 * -----------------------------------------------------------------------*/

export type ShiftTab = "all" | "open" | "closed" | "difference";
export const SHIFT_TABS: readonly ShiftTab[] = ["all", "open", "closed", "difference"];

export interface ShiftFilter {
  tab: ShiftTab;
  query: string;
  storeNbr: number | null;
}

export const DEFAULT_SHIFT_FILTER: ShiftFilter = { tab: "all", query: "", storeNbr: null };

function inTab(row: ShiftRow, tab: ShiftTab): boolean {
  if (tab === "open") return row.open;
  if (tab === "closed") return !row.open;
  if (tab === "difference") return hasDifference(row);
  return true;
}

export function tabCounts(rows: readonly ShiftRow[]): Record<ShiftTab, number> {
  const count = (tab: ShiftTab) => rows.filter((row) => inTab(row, tab)).length;
  return { all: rows.length, open: count("open"), closed: count("closed"), difference: count("difference") };
}

export function filterShifts(rows: readonly ShiftRow[], filter: ShiftFilter): ShiftRow[] {
  const query = filter.query.trim().toLowerCase();
  return rows.filter(
    (row) =>
      inTab(row, filter.tab) &&
      (filter.storeNbr == null || row.storeNbr === filter.storeNbr) &&
      (query === "" || (row.cashier?.toLowerCase().includes(query) ?? false)),
  );
}

/** The chosen branch is what the page counts, not a filter of its list (SPEC 4.5). */
export function rowsOfBranch<R extends { storeNbr: number }>(rows: readonly R[], storeNbr: number | null): readonly R[] {
  return storeNbr == null ? rows : rows.filter((row) => row.storeNbr === storeNbr);
}

/** Search narrows the list; the tab is not a filter, it has its own count. */
export function isFiltered(filter: ShiftFilter): boolean {
  return filter.query.trim() !== "";
}

export interface BranchChoice {
  storeNbr: number;
  name: string | null;
}

/**
 * Branch options: active branches, branches on screen, and the chosen one, so
 * changing the day never drops the choice. Unknown names go last.
 */
export function branchChoices(
  branches: readonly ShiftBranch[],
  rows: readonly { storeNbr: number; branch?: string | null }[],
  chosen: number | null,
): BranchChoice[] {
  const names = new Map<number, string | null>([
    ...rows.map((row) => [row.storeNbr, row.branch ?? null] as const),
    ...branches.map((branch) => [branch.store_nbr, branch.name] as const),
  ]);
  const wanted = new Set([
    ...branches.filter((branch) => branch.is_active).map((branch) => branch.store_nbr),
    ...rows.map((row) => row.storeNbr),
    ...(chosen == null ? [] : [chosen]),
  ]);
  return [...wanted]
    .map((storeNbr) => ({ storeNbr, name: names.get(storeNbr) ?? null }))
    .sort((a, b) => {
      if (a.name != null && b.name != null) return COLLATOR.compare(a.name, b.name);
      if (a.name == null && b.name == null) return a.storeNbr - b.storeNbr;
      return a.name == null ? 1 : -1;
    });
}

export interface ShiftSummary {
  shifts: number;
  branches: number;
  open: number;
  closed: number;
}

export function summarizeShifts(rows: readonly ShiftRow[]): ShiftSummary {
  const { all, open, closed } = tabCounts(rows);
  return { shifts: all, branches: new Set(rows.map((row) => row.storeNbr)).size, open, closed };
}

/* -------------------------------------------------------------------------
 * Petty cash
 * -----------------------------------------------------------------------*/

export interface PettyRow {
  id: string;
  sessionId: string;
  day: string;
  minutes: number;
  description: string;
  storeNbr: number;
  branch: string | null;
  by: string | null;
  /** What it did to the drawer: money out is negative. */
  amount: number;
}

/** Newest first; follows the page's branch filter, not its tab or search. */
export function buildPettyRows(items: readonly PettyCashResponse[], storeNbr: number | null): PettyRow[] {
  return items
    .filter((item) => storeNbr == null || item.store_nbr === storeNbr)
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
    .map((item) => ({
      id: item.id,
      sessionId: item.cash_session_id,
      ...wibParts(item.created_at),
      description: item.description,
      storeNbr: item.store_nbr,
      branch: item.branch_name,
      by: item.recorded_by_name,
      amount: Math.round(item.type === "expense" ? -item.amount : item.amount) || 0,
    }));
}

export interface PettySummary {
  count: number;
  expense: number;
  income: number;
}

export function summarizePetty(rows: readonly PettyRow[]): PettySummary {
  const total = (sign: 1 | -1) =>
    rows.reduce((sum, row) => (Math.sign(row.amount) === sign ? sum + Math.abs(row.amount) : sum), 0);
  return { count: rows.length, expense: total(-1), income: total(1) };
}

/* -------------------------------------------------------------------------
 * Screen states
 * -----------------------------------------------------------------------*/

/** No shift that day, nothing left after search or branch, or an empty tab. */
export type ShiftEmptyKind = "day" | "filter" | "tab";

export function shiftEmptyKind(rows: readonly ShiftRow[], filter: ShiftFilter, shown: number): ShiftEmptyKind | null {
  if (shown > 0) return null;
  // Another branch may have a shift: "filter" offers the way back to all branches.
  if (rows.length === 0) return filter.storeNbr != null ? "filter" : "day";
  return isFiltered(filter) ? "filter" : "tab";
}

export type ShiftScreen = "loading" | "error" | "data";

/** Old rows stay on screen when a refresh fails; the page adds the error note. */
export function shiftScreen(input: { hasData: boolean; isLoading: boolean; isError: boolean }): ShiftScreen {
  if (input.hasData) return "data";
  return input.isError && !input.isLoading ? "error" : "loading";
}
