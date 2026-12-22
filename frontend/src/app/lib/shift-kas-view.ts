/**
 * Shift & kas view rules (Ritma, SPEC 7 Tahap 2 "Manajemen Kas")
 * ==============================================================
 * Pure functions that turn `GET /finance/cash-sessions`, the account list, and
 * the branch list into what the page shows for one day: rows, order, tab
 * counts, search and branch filter, and the facts line. Components only
 * format and lay out; tested in `tests/ui/shift-kas-view.test.mjs`.
 *
 * Days and times are always WIB, whatever the device's time zone.
 * No value imports (types only), so `node --test` can load this file.
 */
import type { BackendUserListItem } from "./auth-client";
import type { BranchResponse } from "./branch-client";
import type { CashSessionResponse } from "./finance-client";

export const SHIFT_RULES = {
  /**
   * The API pages from the newest `start_time` and has no date or status
   * filter, so the page reads this far back before the chosen day: far enough
   * to catch a shift somebody forgot to close.
   */
  lookbackDays: 30,
  /** 10 × 200 shifts: about 100 days of a store with 10 branches and 2 shifts a day. */
  maxPages: 10,
  /** Earliest day the date field accepts, so a half-typed year is not a day. */
  firstDay: "2020-01-01",
} as const;

const DAY_MS = 24 * 60 * 60 * 1000;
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

/** Oldest `start_time` (epoch ms) the page asks for when it shows `day`. */
export function windowStartMs(day: string): number {
  return Date.parse(`${day}T00:00:00Z`) - WIB_OFFSET_MS - SHIFT_RULES.lookbackDays * DAY_MS;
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

export type ShiftUser = Pick<BackendUserListItem, "id" | "full_name" | "username">;
export type ShiftBranch = Pick<BranchResponse, "store_nbr" | "name" | "is_active">;

export interface ShiftRow {
  id: string;
  /** Full name, else the username; null when the account is not in the list. */
  cashier: string | null;
  username: string | null;
  initial: string;
  storeNbr: number;
  /** null when the branch list has no such branch ("Cabang 7"). */
  branch: string | null;
  open: boolean;
  startDay: string;
  startMinutes: number;
  endDay: string | null;
  endMinutes: number | null;
  opening: number;
  /** Expected − opening: what cash sales and petty cash did to the drawer. */
  movement: number | null;
  expected: number | null;
  counted: number | null;
  /** Counted − expected, in whole rupiah. */
  difference: number | null;
}

/** Whole rupiah: the API stores floats, and a leftover fraction is not a difference. `|| 0` drops −0. */
function rupiah(value: number | null): number | null {
  return value == null ? null : Math.round(value) || 0;
}

function toRow(
  session: CashSessionResponse,
  users: ReadonlyMap<string, ShiftUser>,
  branches: ReadonlyMap<number, string>,
): ShiftRow {
  const user = users.get(session.cashier_id);
  const cashier = user ? user.full_name?.trim() || user.username : null;
  const start = wibParts(session.start_time);
  const end = session.end_time ? wibParts(session.end_time) : null;
  const opening = rupiah(session.opening_balance) ?? 0;
  const expected = rupiah(session.expected_closing_balance);
  return {
    id: session.id,
    cashier,
    username: user?.username ?? null,
    initial: cashier ? cashier.charAt(0).toUpperCase() : "?",
    storeNbr: session.store_nbr,
    branch: branches.get(session.store_nbr) ?? null,
    open: session.status === "open",
    startDay: start.day,
    startMinutes: start.minutes,
    endDay: end?.day ?? null,
    endMinutes: end?.minutes ?? null,
    opening,
    movement: expected == null ? null : expected - opening,
    expected,
    counted: rupiah(session.actual_closing_balance),
    difference: rupiah(session.difference),
  };
}

export function hasDifference(row: Pick<ShiftRow, "difference">): boolean {
  return row.difference != null && row.difference !== 0;
}

/** Differences first (largest on top), then closed (latest first), then open (longest first). */
function compareRows(a: ShiftRow, b: ShiftRow): number {
  const rank = (row: ShiftRow) => (hasDifference(row) ? 0 : row.open ? 2 : 1);
  const at = (day: string | null, minutes: number | null) => `${day ?? ""} ${String(minutes ?? 0).padStart(4, "0")}`;
  if (rank(a) !== rank(b)) return rank(a) - rank(b);
  if (rank(a) === 0) {
    const size = Math.abs(b.difference ?? 0) - Math.abs(a.difference ?? 0);
    if (size !== 0) return size;
  }
  if (rank(a) === 2) return at(a.startDay, a.startMinutes).localeCompare(at(b.startDay, b.startMinutes));
  return at(b.endDay, b.endMinutes).localeCompare(at(a.endDay, a.endMinutes));
}

export interface ShiftRowsInput {
  sessions: readonly CashSessionResponse[];
  users: readonly ShiftUser[];
  branches: readonly ShiftBranch[];
  /** The day on screen and the real today, both WIB (YYYY-MM-DD). */
  day: string;
  today: string;
}

/**
 * The shifts that ran on `day`: a night shift shows on both of its days, and
 * a shift nobody closed shows on every day until today.
 */
export function buildShiftRows({ sessions, users, branches, day, today }: ShiftRowsInput): ShiftRow[] {
  const usersById = new Map(users.map((user) => [user.id, user]));
  const branchNames = new Map(branches.map((branch) => [branch.store_nbr, branch.name]));
  // A shift opened between two page requests moves the list down by one, so
  // the same shift can arrive twice.
  const unique = new Map(sessions.map((session) => [session.id, session]));
  return [...unique.values()]
    .map((session) => toRow(session, usersById, branchNames))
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
      (query === "" || [row.cashier, row.username].some((name) => name?.toLowerCase().includes(query))),
  );
}

/** Search or branch narrows the list; the tab is not a filter, it has its own count. */
export function isFiltered(filter: ShiftFilter): boolean {
  return filter.query.trim() !== "" || filter.storeNbr != null;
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
  rows: readonly Pick<ShiftRow, "storeNbr">[],
  chosen: number | null,
): BranchChoice[] {
  const names = new Map(branches.map((branch) => [branch.store_nbr, branch.name]));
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
 * Screen states
 * -----------------------------------------------------------------------*/

/** No shift that day, nothing left after search or branch, or an empty tab. */
export type ShiftEmptyKind = "day" | "filter" | "tab";

export function shiftEmptyKind(rows: readonly ShiftRow[], filter: ShiftFilter, shown: number): ShiftEmptyKind | null {
  if (shown > 0) return null;
  if (rows.length === 0) return "day";
  return isFiltered(filter) ? "filter" : "tab";
}

export type ShiftScreen = "loading" | "error" | "data";

/** Old rows stay on screen when a refresh fails; the page adds the error note. */
export function shiftScreen(input: { hasData: boolean; isLoading: boolean; isError: boolean }): ShiftScreen {
  if (input.hasData) return "data";
  return input.isError && !input.isLoading ? "error" : "loading";
}
