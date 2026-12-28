/**
 * Beranda view model (SPEC 4.11 and 7, R6)
 * =========================================
 * Turns the raw API answers into what Beranda shows: KPI cards, the branch ×
 * 7 days heatmap, the hourly chart, top sellers, and "Perlu ditangani". All
 * rules live here as pure functions, so `tests/ui/beranda-view.test.mjs`
 * checks the numbers against hand-computed answers before any pixel is drawn.
 * Components only format (`formatRupiah*`, `formatPercentPoints`) and lay out.
 *
 * Sources (real data only, SPEC 4.10):
 *   - `GET /dashboard/beranda` (R5): today per hour, branches × 7 days, top sellers.
 *   - `GET /branches`: opening hours and phone, for "N dari M cabang buka" and
 *     "Sepi transaksi". Without hours, neither is shown.
 *   - `GET /finance/cash-sessions`: today's closed shifts, for "Selisih kas".
 *   - `GET /inventory/stock/summary`: critical + out of stock, the same number
 *     as the Inventaris badge in the sidebar.
 *
 * Time: every "now" is the API's `as_of` (WIB), never the device clock, so the
 * numbers and the rules describe the same moment.
 *
 * This file has no runtime imports (only types), so `node --test` can load it.
 */
import type { BranchResponse } from "./branch-client";
import type { BerandaBranchDay, DashboardBerandaResponse, StockSummaryResponse } from "./dashboard-client";
import type { CashSessionResponse } from "./finance-client";
import type { QueueOrder } from "./queue-client";

/* -------------------------------------------------------------------------
 * Rules
 * -----------------------------------------------------------------------*/

export const BERANDA_RULES = {
  /** Heatmap: grey from 85 %, amber 70-84 %, red below 70 % (SPEC 4.11). */
  healthyPercent: 85,
  warningPercent: 70,
  /**
   * "Sepi transaksi" (usulan, R6): an open branch without a sale for 60
   * minutes or more during its opening hours.
   */
  quietMinutes: 60,
  /** No percent change when the comparison base is under 5 transactions. */
  minPercentBase: 5,
  /**
   * Money floor (R6 review): a "usual" under Rp 50.000 is too small to judge.
   * The cell stays grey and there is no "Omzet rendah" row: a tiny base never shouts.
   */
  minUsualRupiah: 50_000,
  /** Same as the backend: "usual" needs 4 reference days. */
  referenceDays: 4,
} as const;

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;
const MINUTES_PER_DAY = 24 * 60;

/** Pages the current role may open; a row is only shown with an action it can use. */
export interface BerandaAccess {
  /** Shift & kas (`/manajemen-kas`): cash card and cash rows. */
  cash: boolean;
  /** Inventaris (`/inventaris`): stock card and the "add items" step. */
  stock: boolean;
  /** Riwayat transaksi (`/riwayat-transaksi`): "Lihat" for a quiet branch without phone. */
  transactions: boolean;
  /** Laporan (`/laporan`): "Omzet rendah" rows and "Unduh laporan". */
  reports: boolean;
  /** Kasir (`/kasir`): the "first sale" step. */
  pos: boolean;
  /** Branch settings (`/pengaturan`): the "create branch" step. */
  branches: boolean;
}

export interface BerandaSources {
  beranda: DashboardBerandaResponse;
  /** `null` = not loaded (or failed): hours and phones are unknown. */
  branches: readonly BranchResponse[] | null;
  /** `null` = not loaded or not allowed. */
  cashSessions: readonly CashSessionResponse[] | null;
  /** The shift list hit its page cap: cash numbers may be incomplete. */
  cashTruncated?: boolean;
  /** `null` = not loaded or not allowed. */
  stock: StockSummaryResponse | null;
  /** Queue orders; `null` = not loaded. */
  queue?: readonly Pick<QueueOrder, "code" | "customer_name" | "store_nbr" | "status" | "due_at">[] | null;
  /**
   * Has the store ever had a transaction? From `GET /transactions/?limit=1`
   * (admin and owner), asked only when the 35-day window is empty.
   * `null`/absent = not asked or unknown.
   */
  everSold?: boolean | null;
}

/* -------------------------------------------------------------------------
 * View model
 * -----------------------------------------------------------------------*/

export type KpiDelta =
  /** Percent vs yesterday at the same time, one decimal. */
  | { kind: "change"; percent: number; direction: "up" | "down" | "flat" }
  /** Base under 5 transactions: grey "kemarin N", no percent. */
  | { kind: "yesterday"; value: number }
  /** No data at all yet: "belum ada penjualan". */
  | { kind: "empty" };

export interface KpiValue {
  value: number;
  delta: KpiDelta;
}

export type CashKpi =
  /** Not answered yet (loading or failed): show "—", claim nothing. */
  | { kind: "unknown" }
  /** No shift closed today (`complete` false: the shift list was cut off). */
  | { kind: "none"; complete: boolean }
  | {
      kind: "closed";
      /** Headline: sum of the absolute differences, so +45.000 and -45.000 make 90.000, not 0. */
      total: number;
      /** Sum of the shortages (money missing), as a positive amount. */
      shortage: number;
      /** Sum of the overages (money in excess). */
      overage: number;
      shifts: number;
      flagged: number;
      flaggedBranches: string[];
      /** false when the shift list was cut off at the page cap. */
      complete: boolean;
    };

export type StockKpi =
  | { kind: "unknown" }
  /** No items yet (new store). */
  | { kind: "empty" }
  | { kind: "count"; total: number; outOfStock: number; critical: number };

/**
 * ok/warn/bad: judged against usual. muted: shown in grey, not judged (see
 * `HeatNote`). none: no sale and no comparison ("—", dashed, never 0 %).
 */
export type HeatTier = "ok" | "warn" | "bad" | "muted" | "none";

/**
 * Why a cell is muted:
 * - history: sales, but fewer than 4 reference days ("baru");
 * - noUsual: sales, while the usual up to this time is Rp 0;
 * - smallBase: usual under `minUsualRupiah`, so the percent is shown but not judged.
 */
export type HeatNote = "history" | "noUsual" | "smallBase";

export interface HeatDay {
  date: string;
  /** 0 = Sunday ... 6 = Saturday. */
  weekday: number;
  dayOfMonth: number;
  isToday: boolean;
}

export interface HeatCell {
  date: string;
  tier: HeatTier;
  note: HeatNote | null;
  /** Rounded percent of usual; null when there is no comparison. */
  percent: number | null;
  revenue: number;
  usual: number | null;
  isToday: boolean;
}

export interface HeatRow {
  storeNbr: number;
  name: string;
  todayRevenue: number;
  cells: HeatCell[];
}

export interface HourBar {
  hour: number;
  revenue: number;
  yesterdayRevenue: number;
  transactions: number;
  isPartial: boolean;
  isPeak: boolean;
  /** Height in % of `scaleMax`, one decimal. */
  heightPct: number;
  yesterdayPct: number;
}

export interface HourlyView {
  currentHour: number;
  /** `as_of` in minutes after midnight WIB. */
  asOfMinutes: number;
  bars: HourBar[];
  /** Hours after the running one, up to the last opening hour (desktop only). */
  futureHours: number[];
  /** Highest of today's and yesterday's hours, so no bar or line is clipped. */
  scaleMax: number;
  total: number;
  yesterdayTotal: number;
  peak: { hour: number; revenue: number } | null;
}

export interface TopProductRow {
  productId: string;
  name: string;
  revenue: number;
  quantity: number;
  /** Width of the share bar, % of product number 1. */
  sharePct: number;
}

export type AttentionAction = { kind: "link"; href: string } | { kind: "tel"; href: string };

export type AttentionRow =
  | {
      kind: "cash";
      id: string;
      storeNbr: number;
      branch: string;
      /** Of the last count. */
      difference: number;
      /** The largest shortage and overage from before the balance was shown, which a recount took away. */
      before: number[];
      closedAtMinutes: number;
      action: AttentionAction;
    }
  | {
      kind: "quiet";
      id: string;
      storeNbr: number;
      branch: string;
      /** Last sale today in minutes after midnight WIB; null = no sale yet today. */
      lastSaleMinutes: number | null;
      idleMinutes: number;
      action: AttentionAction;
    }
  | {
      /** The order that is latest past its promise, and how many more this branch has. */
      kind: "late";
      id: string;
      storeNbr: number;
      branch: string;
      code: string;
      customer: string;
      minutes: number;
      others: number;
      action: AttentionAction;
    }
  | {
      kind: "low";
      id: string;
      storeNbr: number;
      branch: string;
      revenue: number;
      usual: number;
      percent: number;
      action: AttentionAction;
    };

export type SetupStep =
  | { id: "branch"; done: boolean; name: string | null; storeNbr: number | null; href: string | null }
  | { id: "products"; done: boolean; count: number | null; href: string | null }
  | { id: "sale"; done: boolean; href: string | null };

export type AttentionView =
  /** No data at all: setup steps, never an all-clear. */
  | { kind: "setup"; steps: SetupStep[] }
  | { kind: "rows"; rows: AttentionRow[] }
  /** Every source answered and nothing needs attention. */
  | { kind: "clear" }
  /**
   * No sale in the 35-day window, but the store has (or may have) older sales:
   * an honest empty list, never setup steps and never an all-clear.
   */
  | { kind: "noRecentSales" }
  /** Nothing found, but a source is missing or cut off: do not claim all is well. */
  | { kind: "unknown"; missing: AttentionMissing[] };

/** Sources behind an "unknown" list: cash not loaded, cash list cut off, branches or queue not loaded. */
export type AttentionMissing = "cash" | "cashPartial" | "branches" | "queue";

/**
 * recent: sales in the 35-day window. older: none in the window, older sales
 * exist. none: no transaction ever (only then setup steps). unknown: window
 * empty and the store's history could not be asked.
 */
export type BerandaHistory = "recent" | "older" | "none" | "unknown";

export interface BerandaView {
  date: string;
  /** Sales in the 35-day window (today, the comparison days, or yesterday). */
  hasData: boolean;
  /** The cashier's own drawer is not counted yet: the page leaves every sales number out. */
  revenueHidden: boolean;
  history: BerandaHistory;
  openBranches: { open: number; total: number } | null;
  kpis: {
    revenue: KpiValue;
    transactions: KpiValue;
    /** null = the role cannot open Shift & kas. */
    cash: CashKpi | null;
    /** null = the role cannot open Inventaris. */
    stock: StockKpi | null;
  };
  heatmap: { days: HeatDay[]; rows: HeatRow[]; total: number };
  hourly: HourlyView;
  topProducts: TopProductRow[];
  attention: AttentionView;
}

/* -------------------------------------------------------------------------
 * Small pure helpers (exported for components and tests)
 * -----------------------------------------------------------------------*/

const round1 = (value: number) => Math.round(value * 10) / 10;

/** Ratio → rounded percent (0,842 → 84). null stays null. */
export function ratioPercent(ratio: number | null): number | null {
  return ratio == null ? null : Math.round(ratio * 100);
}

/**
 * Heatmap tier from the rounded percent, so a cell reading "85%" is grey like
 * the "≥ 85%" key. Cells that cannot be judged are muted with a reason:
 * no 4 reference days yet ("baru"), a usual of Rp 0 while today sells, or a
 * usual under the money floor. Without sales or comparison: "none" ("—").
 */
export function heatCellState(day: BerandaBranchDay): { tier: HeatTier; note: HeatNote | null } {
  const percent = ratioPercent(day.ratio);
  if (percent == null || day.usual == null) {
    if (day.revenue <= 0) return { tier: "none", note: null };
    if (day.reference_days < BERANDA_RULES.referenceDays) return { tier: "muted", note: "history" };
    if (day.usual === 0) return { tier: "muted", note: "noUsual" };
    return { tier: "none", note: null };
  }
  if (day.usual < BERANDA_RULES.minUsualRupiah) return { tier: "muted", note: "smallBase" };
  if (percent >= BERANDA_RULES.healthyPercent) return { tier: "ok", note: null };
  if (percent >= BERANDA_RULES.warningPercent) return { tier: "warn", note: null };
  return { tier: "bad", note: null };
}

/** Tier only (see `heatCellState`). */
export function heatTier(day: BerandaBranchDay): HeatTier {
  return heatCellState(day).tier;
}

/** Epoch ms of an ISO instant. A time without zone is UTC (backend stores UTC). */
function instantMs(iso: string): number {
  const hasZone = /(?:[zZ]|[+-]\d{2}:?\d{2})$/.test(iso.trim());
  return Date.parse(hasZone ? iso : `${iso}Z`);
}

/** WIB calendar date (YYYY-MM-DD) of an ISO instant. */
export function wibDate(iso: string): string {
  return new Date(instantMs(iso) + WIB_OFFSET_MS).toISOString().slice(0, 10);
}

/** WIB wall-clock time of an ISO instant, in minutes after midnight. */
export function wibMinutes(iso: string): number {
  const wib = new Date(instantMs(iso) + WIB_OFFSET_MS);
  return wib.getUTCHours() * 60 + wib.getUTCMinutes();
}

/** "08:00:00" → 480. */
function clockMinutes(value: string | null | undefined): number | null {
  if (!value) return null;
  const match = /^(\d{1,2}):(\d{2})/.exec(value);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

/** Minutes after midnight → "14.30" (ID) or "14:30" (EN). */
export function formatClock(minutes: number, lang: "ID" | "EN"): string {
  const normalized = ((Math.round(minutes) % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const hh = String(Math.floor(normalized / 60)).padStart(2, "0");
  const mm = String(normalized % 60).padStart(2, "0");
  return `${hh}${lang === "ID" ? "." : ":"}${mm}`;
}

/** 158 → { hours: 2, minutes: 38 }. */
export function splitMinutes(total: number): { hours: number; minutes: number } {
  const safe = Math.max(0, Math.round(total));
  return { hours: Math.floor(safe / 60), minutes: safe % 60 };
}

/** "Jumat, 18 Des" / "Friday, Dec 18", always the WIB calendar. */
export function formatFactsDate(iso: string, lang: "ID" | "EN"): string {
  return new Intl.DateTimeFormat(lang === "ID" ? "id-ID" : "en-US", {
    weekday: "long",
    day: "numeric",
    month: "short",
    timeZone: "Asia/Jakarta",
  }).format(new Date(instantMs(iso)));
}

const weekdayFormats: Partial<Record<"ID" | "EN", Intl.DateTimeFormat>> = {};

/** Heatmap column header from the real calendar: "Sab 12" / "Sat 12". */
export function formatDayLabel(date: string, lang: "ID" | "EN"): string {
  const [year, month, day] = date.split("-").map(Number);
  // Kept: making a formatter is slow, and the heatmap asks for every column.
  weekdayFormats[lang] ??= new Intl.DateTimeFormat(lang === "ID" ? "id-ID" : "en-US", { weekday: "short", timeZone: "UTC" });
  const weekday = weekdayFormats[lang].format(new Date(Date.UTC(year, month - 1, day)));
  return `${weekday} ${day}`;
}

/** Indonesian part of the day for the greeting. */
export function greetingPeriod(hour: number): "pagi" | "siang" | "sore" | "malam" {
  if (hour >= 4 && hour < 11) return "pagi";
  if (hour >= 11 && hour < 15) return "siang";
  if (hour >= 15 && hour < 18) return "sore";
  return "malam";
}

/** "(021) 489-0123" → "tel:0214890123". Empty → null. */
export function telHref(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const trimmed = phone.trim();
  const digits = trimmed.replace(/\D/g, "");
  if (!digits) return null;
  return `tel:${trimmed.startsWith("+") ? "+" : ""}${digits}`;
}

/** Weekday (0 = Sunday) and day of month of a YYYY-MM-DD date. */
function calendarDay(date: string): { weekday: number; dayOfMonth: number } {
  const [year, month, day] = date.split("-").map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day));
  return { weekday: utc.getUTCDay(), dayOfMonth: utc.getUTCDate() };
}

/** Is a branch open at `now` (minutes)? Handles hours past midnight. */
function isOpenAt(opening: number, closing: number, now: number): boolean {
  if (opening === closing) return false;
  if (opening < closing) return now >= opening && now < closing;
  return now >= opening || now < closing;
}

/* -------------------------------------------------------------------------
 * Builders
 * -----------------------------------------------------------------------*/

/**
 * Any sale in the window the API looks at (today, yesterday, and 34 closed days
 * for the comparison). An empty window does not mean the store never sold.
 */
export function hasWindowData(beranda: DashboardBerandaResponse): boolean {
  const { hourly, branches_7d: branches } = beranda;
  if (hourly.today_transactions > 0 || hourly.yesterday_same_time_transactions > 0) return true;
  if (hourly.today_total > 0 || hourly.yesterday_same_time_total > 0) return true;
  return branches.branches.some((row) => row.days.some((day) => day.revenue > 0 || day.reference_days > 0));
}

function changeDelta(change: number | null): KpiDelta | null {
  if (change == null || !Number.isFinite(change)) return null;
  const percent = round1(change * 100);
  const direction = percent > 0 ? "up" : percent < 0 ? "down" : "flat";
  return { kind: "change", percent: percent === 0 ? 0 : percent, direction };
}

function buildKpis(beranda: DashboardBerandaResponse, hasData: boolean) {
  const { hourly } = beranda;
  if (!hasData) {
    return {
      revenue: { value: hourly.today_total, delta: { kind: "empty" } as KpiDelta },
      transactions: { value: hourly.today_transactions, delta: { kind: "empty" } as KpiDelta },
    };
  }
  const base = hourly.yesterday_same_time_transactions;
  const tinyBase = base < BERANDA_RULES.minPercentBase;
  const revenueDelta = tinyBase ? null : changeDelta(hourly.change_vs_yesterday);
  const transactionDelta = tinyBase ? null : changeDelta(hourly.today_transactions / base - 1);
  return {
    revenue: {
      value: hourly.today_total,
      delta: revenueDelta ?? { kind: "yesterday", value: hourly.yesterday_same_time_total },
    },
    transactions: {
      value: hourly.today_transactions,
      delta: transactionDelta ?? { kind: "yesterday", value: base },
    },
  };
}

/** Today's closed shifts (WIB) at branches shown on Beranda. */
function closedShiftsToday(beranda: DashboardBerandaResponse, sessions: readonly CashSessionResponse[]) {
  const inScope = new Set(beranda.branches_7d.branches.map((row) => row.store_nbr));
  return sessions.filter(
    (session) =>
      session.status === "closed" &&
      session.end_time != null &&
      wibDate(session.end_time) === beranda.date &&
      inScope.has(session.store_nbr),
  );
}

/** Whole rupiah, the last count first; earlier ones are what a recount took away (SPEC 4.3). */
function differences(session: CashSessionResponse): { last: number; before: number[]; most: number } {
  const last = Math.round(session.difference ?? 0) || 0;
  const before = session.earlier_differences.map(Math.round).filter((amount) => amount !== 0 && amount !== last);
  return { last, before, most: Math.max(...[last, ...before].map(Math.abs)) };
}

function buildCashKpi(
  beranda: DashboardBerandaResponse,
  sessions: readonly CashSessionResponse[],
  names: Map<number, string>,
  complete: boolean,
): CashKpi {
  const closed = closedShiftsToday(beranda, sessions);
  if (closed.length === 0) return { kind: "none", complete };
  const differences = closed.map((session) => Math.round(session.difference ?? 0));
  const flagged = closed.filter((_, index) => differences[index] !== 0);
  const flaggedStores = [...new Set(flagged.map((session) => session.store_nbr))].sort((a, b) => a - b);
  const shortage = differences.filter((value) => value < 0).reduce((sum, value) => sum - value, 0);
  const overage = differences.filter((value) => value > 0).reduce((sum, value) => sum + value, 0);
  return {
    kind: "closed",
    total: shortage + overage,
    shortage,
    overage,
    shifts: closed.length,
    flagged: flagged.length,
    flaggedBranches: flaggedStores.map((store) => names.get(store) ?? String(store)),
    complete,
  };
}

function buildStockKpi(stock: StockSummaryResponse): StockKpi {
  if (stock.total_products <= 0) return { kind: "empty" };
  return {
    kind: "count",
    total: stock.critical + stock.out_of_stock,
    outOfStock: stock.out_of_stock,
    critical: stock.critical,
  };
}

function buildHeatmap(beranda: DashboardBerandaResponse) {
  const { branches_7d: branches } = beranda;
  const days: HeatDay[] = branches.dates.map((date) => ({
    date,
    ...calendarDay(date),
    isToday: date === beranda.date,
  }));
  const rows: HeatRow[] = branches.branches.map((row) => ({
    storeNbr: row.store_nbr,
    name: row.name,
    todayRevenue: row.today_revenue,
    cells: row.days.map((day) => ({
      date: day.date,
      ...heatCellState(day),
      percent: ratioPercent(day.ratio),
      revenue: day.revenue,
      usual: day.usual,
      isToday: day.is_today,
    })),
  }));
  return { days, rows, total: branches.today_total };
}

function lastOpeningHour(branches: readonly BranchResponse[] | null, inScope: Set<number>): number | null {
  if (!branches) return null;
  let last: number | null = null;
  for (const branch of branches) {
    if (!inScope.has(branch.store_nbr)) continue;
    const opening = clockMinutes(branch.opening_time);
    const closing = clockMinutes(branch.closing_time);
    if (opening == null || closing == null || closing <= opening) continue;
    const hour = Math.ceil(closing / 60) - 1;
    last = last == null ? hour : Math.max(last, hour);
  }
  return last;
}

function buildHourly(beranda: DashboardBerandaResponse, branches: readonly BranchResponse[] | null): HourlyView {
  const { hourly } = beranda;
  const scaleMax = Math.max(0, ...hourly.buckets.map((b) => b.revenue), ...hourly.buckets.map((b) => b.yesterday_revenue));
  // Refunds can push an hour below zero: no bar then.
  const pct = (value: number) => (scaleMax > 0 ? round1((Math.max(0, value) / scaleMax) * 100) : 0);

  let peak: HourlyView["peak"] = null;
  for (const bucket of hourly.buckets) {
    if (bucket.revenue > 0 && (peak == null || bucket.revenue > peak.revenue)) {
      peak = { hour: bucket.hour, revenue: bucket.revenue };
    }
  }

  const bars: HourBar[] = hourly.buckets.map((bucket) => ({
    hour: bucket.hour,
    revenue: bucket.revenue,
    yesterdayRevenue: bucket.yesterday_revenue,
    transactions: bucket.transactions,
    isPartial: bucket.is_partial,
    isPeak: peak != null && bucket.hour === peak.hour,
    heightPct: pct(bucket.revenue),
    yesterdayPct: pct(bucket.yesterday_revenue),
  }));

  const inScope = new Set(beranda.branches_7d.branches.map((row) => row.store_nbr));
  const lastHour = lastOpeningHour(branches, inScope);
  const futureHours: number[] = [];
  if (lastHour != null) {
    for (let hour = hourly.current_hour + 1; hour <= lastHour; hour += 1) futureHours.push(hour);
  }

  return {
    currentHour: hourly.current_hour,
    asOfMinutes: wibMinutes(beranda.as_of),
    bars,
    futureHours,
    scaleMax,
    total: bars.reduce((sum, bar) => sum + bar.revenue, 0),
    yesterdayTotal: bars.reduce((sum, bar) => sum + bar.yesterdayRevenue, 0),
    peak,
  };
}

function buildTopProducts(beranda: DashboardBerandaResponse): TopProductRow[] {
  return [...beranda.top_products_today]
    .sort((a, b) => b.revenue - a.revenue || a.name.localeCompare(b.name))
    .map((row) => ({
      productId: row.product_id,
      name: row.name,
      revenue: row.revenue,
      quantity: row.quantity,
      sharePct: Math.round(Math.min(1, Math.max(0, row.share_of_top)) * 100),
    }));
}

interface BranchHours {
  opening: number;
  closing: number;
  phone: string | null;
}

function hoursByStore(branches: readonly BranchResponse[] | null): Map<number, BranchHours> | null {
  if (!branches) return null;
  const map = new Map<number, BranchHours>();
  for (const branch of branches) {
    const opening = clockMinutes(branch.opening_time);
    const closing = clockMinutes(branch.closing_time);
    if (opening == null || closing == null) continue;
    map.set(branch.store_nbr, { opening, closing, phone: branch.phone });
  }
  return map;
}

function buildOpenBranches(beranda: DashboardBerandaResponse, hours: Map<number, BranchHours> | null, now: number) {
  const rows = beranda.branches_7d.branches;
  if (!hours || rows.length === 0 || rows.some((row) => !hours.has(row.store_nbr))) return null;
  const open = rows.filter((row) => {
    const branch = hours.get(row.store_nbr);
    return branch != null && isOpenAt(branch.opening, branch.closing, now);
  }).length;
  return { open, total: rows.length };
}

function buildAttention(
  sources: BerandaSources,
  access: BerandaAccess,
  history: BerandaHistory,
  names: Map<number, string>,
  hours: Map<number, BranchHours> | null,
  now: number,
): AttentionView {
  const { beranda } = sources;
  const branchRows = beranda.branches_7d.branches;

  // Setup steps only when the data confirms no transaction ever happened.
  if (history === "none") {
    const first = branchRows[0] ?? null;
    const products = sources.stock ? sources.stock.total_products : null;
    return {
      kind: "setup",
      steps: [
        {
          id: "branch",
          done: first != null,
          name: first?.name ?? null,
          storeNbr: first?.store_nbr ?? null,
          href: first == null && access.branches ? "/cabang" : null,
        },
        {
          id: "products",
          done: products != null && products > 0,
          count: products,
          href: (products == null || products === 0) && access.stock ? "/inventaris" : null,
        },
        { id: "sale", done: false, href: access.pos ? "/kasir" : null },
      ],
    };
  }

  const rows: AttentionRow[] = [];

  // (a) Selisih kas: every closed shift today with a difference, largest first.
  if (access.cash && sources.cashSessions) {
    const flagged = closedShiftsToday(beranda, sources.cashSessions)
      .filter((session) => differences(session).most !== 0)
      .sort(
        (a, b) =>
          differences(b).most - differences(a).most ||
          instantMs(a.end_time ?? "") - instantMs(b.end_time ?? ""),
      );
    for (const session of flagged) {
      const { last, before } = differences(session);
      rows.push({
        kind: "cash",
        id: `cash-${session.id}`,
        storeNbr: session.store_nbr,
        branch: names.get(session.store_nbr) ?? String(session.store_nbr),
        difference: last,
        before,
        closedAtMinutes: wibMinutes(session.end_time ?? beranda.as_of),
        action: { kind: "link", href: "/manajemen-kas" },
      });
    }
  }

  // (b) Sepi transaksi: open now, no sale for 60+ minutes since opening or the last sale.
  const quietStores = new Set<number>();
  if (hours) {
    const quiet: Extract<AttentionRow, { kind: "quiet" }>[] = [];
    for (const row of branchRows) {
      const branch = hours.get(row.store_nbr);
      if (!branch || !isOpenAt(branch.opening, branch.closing, now)) continue;
      // Open past midnight: between 00.00 and closing, today's data has no
      // earlier sale to measure from (the evening was yesterday), so skip.
      if (branch.closing < branch.opening && now < branch.closing) continue;
      const lastSale =
        row.last_sale_at && wibDate(row.last_sale_at) === beranda.date ? wibMinutes(row.last_sale_at) : null;
      // Idle since the later of opening time (never before midnight) and the last sale.
      const since = Math.max(branch.opening, lastSale ?? branch.opening);
      const idle = now - since;
      if (idle < BERANDA_RULES.quietMinutes) continue;
      const tel = telHref(branch.phone);
      const action: AttentionAction | null = tel
        ? { kind: "tel", href: tel }
        : access.transactions
          ? { kind: "link", href: "/riwayat-transaksi" }
          : null;
      if (!action) continue;
      // Only a row that is shown hides the branch's "Omzet rendah" row; a dropped
      // row must not make the branch vanish from the list.
      quietStores.add(row.store_nbr);
      quiet.push({
        kind: "quiet",
        id: `quiet-${row.store_nbr}`,
        storeNbr: row.store_nbr,
        branch: row.name,
        lastSaleMinutes: lastSale,
        idleMinutes: idle,
        action,
      });
    }
    quiet.sort((a, b) => b.idleMinutes - a.idleMinutes || a.storeNbr - b.storeNbr);
    rows.push(...quiet);
  }

  // (c) Lewat janji: work that is not done after the promised time (SPEC 4.8).
  const late = new Map<number, Extract<AttentionRow, { kind: "late" }>>();
  for (const order of sources.queue ?? []) {
    if (order.status !== "waiting" && order.status !== "working") continue;
    const minutes = Math.floor((instantMs(beranda.as_of) - instantMs(order.due_at)) / 60_000);
    if (minutes <= 0) continue;
    const known = late.get(order.store_nbr);
    const others = known ? known.others + 1 : 0;
    if (known && known.minutes >= minutes) {
      known.others = others;
      continue;
    }
    late.set(order.store_nbr, {
      kind: "late",
      id: `late-${order.store_nbr}`,
      storeNbr: order.store_nbr,
      branch: names.get(order.store_nbr) ?? String(order.store_nbr),
      code: order.code,
      customer: order.customer_name,
      minutes,
      others,
      action: { kind: "link", href: "/antrian" },
    });
  }
  rows.push(...[...late.values()].sort((a, b) => b.minutes - a.minutes || a.storeNbr - b.storeNbr));

  // (d) Omzet rendah: today below 85 % of usual. A quiet branch already has its row.
  if (access.reports) {
    const low: Extract<AttentionRow, { kind: "low" }>[] = [];
    for (const row of branchRows) {
      if (quietStores.has(row.store_nbr)) continue;
      const today = row.days.find((day) => day.is_today);
      const percent = today ? ratioPercent(today.ratio) : null;
      if (!today || today.usual == null || percent == null || percent >= BERANDA_RULES.healthyPercent) continue;
      if (today.usual < BERANDA_RULES.minUsualRupiah) continue; // a tiny base never shouts
      low.push({
        kind: "low",
        id: `low-${row.store_nbr}`,
        storeNbr: row.store_nbr,
        branch: row.name,
        revenue: today.revenue,
        usual: today.usual,
        percent,
        action: { kind: "link", href: "/laporan" },
      });
    }
    low.sort((a, b) => a.percent - b.percent || a.storeNbr - b.storeNbr);
    rows.push(...low);
  }

  if (rows.length > 0) return { kind: "rows", rows };
  if (history !== "recent") return { kind: "noRecentSales" };
  const missing: AttentionMissing[] = [];
  if (access.cash && sources.cashSessions == null) missing.push("cash");
  else if (access.cash && sources.cashTruncated) missing.push("cashPartial");
  if (sources.branches == null) missing.push("branches");
  if (sources.queue === null) missing.push("queue");
  return missing.length > 0 ? { kind: "unknown", missing } : { kind: "clear" };
}

/** Everything Beranda shows, from the API answers and the role's pages. */
export function buildBerandaView(sources: BerandaSources, access: BerandaAccess): BerandaView {
  const { beranda } = sources;
  const hasData = hasWindowData(beranda);
  const revenueHidden = beranda.revenue_hidden === true;
  // Left-out numbers are not a store that never sold.
  const history: BerandaHistory = hasData || revenueHidden
    ? "recent"
    : sources.everSold === true
      ? "older"
      : sources.everSold === false
        ? "none"
        : "unknown";
  const now = wibMinutes(beranda.as_of);
  const named = [...(sources.branches ?? []), ...beranda.branches_7d.branches];
  const names = new Map(named.map((row) => [row.store_nbr, row.name]));
  const hours = hoursByStore(sources.branches);

  return {
    date: beranda.date,
    hasData,
    revenueHidden,
    history,
    openBranches: buildOpenBranches(beranda, hours, now),
    kpis: {
      ...buildKpis(beranda, hasData),
      cash: !access.cash
        ? null
        : sources.cashSessions
          ? buildCashKpi(beranda, sources.cashSessions, names, !sources.cashTruncated)
          : { kind: "unknown" },
      stock: !access.stock ? null : sources.stock ? buildStockKpi(sources.stock) : { kind: "unknown" },
    },
    heatmap: buildHeatmap(beranda),
    hourly: buildHourly(beranda, sources.branches),
    topProducts: buildTopProducts(beranda),
    attention: buildAttention(sources, access, history, names, hours, now),
  };
}

/* -------------------------------------------------------------------------
 * Stale marks: which panels show old numbers after a failed refresh
 * -----------------------------------------------------------------------*/

export interface SourceStatus {
  /** The latest request of this source failed. */
  failed: boolean;
  /** When this source last answered (epoch ms); null = never. */
  updatedAt: number | null;
}

export interface StaleMarks {
  /** "per 14.30" on Omzet and Transaksi; null = fresh, keep the comparison. */
  sales: string | null;
  stock: string | null;
  cash: string | null;
  /** Page note: the dashboard data is old, or only part of the page failed. */
  note: "dashboard" | "partial" | null;
}

/**
 * Only the panels fed by a failed source are marked; fresh data keeps its
 * comparison. Sales use the dashboard's own `as_of`; stock and cash use the
 * time of their last answer. A source that never answered gets no time: its
 * card shows "—" instead.
 */
export function buildStaleMarks(
  status: { beranda: SourceStatus; stock: SourceStatus; cash: SourceStatus; other: SourceStatus },
  asOf: string | null,
  lang: "ID" | "EN",
): StaleMarks {
  const clock = (ms: number | null) => (ms == null ? null : formatClock(wibMinutes(new Date(ms).toISOString()), lang));
  const anyFailed = status.beranda.failed || status.stock.failed || status.cash.failed || status.other.failed;
  return {
    sales: status.beranda.failed && asOf ? formatClock(wibMinutes(asOf), lang) : null,
    stock: status.stock.failed ? clock(status.stock.updatedAt) : null,
    cash: status.cash.failed ? clock(status.cash.updatedAt) : null,
    note: status.beranda.failed ? "dashboard" : anyFailed ? "partial" : null,
  };
}
