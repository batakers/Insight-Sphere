/**
 * Laporan view helpers (R7)
 * =========================
 * Pure functions that turn `GET /reporting/sales-overview` and
 * `GET /transactions/summary` into what the Laporan page draws: KPI cards with
 * their deltas, the omzet bars, the per-branch table, the payment mix, the top
 * sellers, the download window, and the screen state. No React, no fetching.
 *
 * Rules (SPEC 4.11, "Aturan angka dan grafik dashboard"):
 *   - The comparison is the previous period of the same type over the same
 *     elapsed time (1–18 Dec 14.30 vs 1–18 Nov 14.30). `periodWindows` mirrors
 *     the backend (`domains/reporting/service.py::sales_windows`).
 *   - A base under 5 transactions shows the base in grey ("Nov 1"), never a %.
 *     No base at all is "—", never 0%.
 *   - A drop of 10% or more is red; a smaller drop stays grey.
 *   - The unfinished bucket (today, this month) is partial and drawn dashed;
 *     a finished bucket without sales is marked empty, not drawn as nothing.
 *   - Weekday and month names come from the real calendar through `Intl`.
 *
 * Type-only imports are erased, so `node --test` can load this file directly
 * (tests/ui/laporan-view.test.mjs).
 */
import type {
  ExportPeriod,
  ReportPeriod,
  SalesBranchRow,
  SalesFigures,
  SalesOverviewResponse,
  SalesTopProduct,
  SalesWindow,
} from "./reporting-client";

export type Lang = "ID" | "EN";

/* -------------------------------------------------------------------------
 * Calendar helpers (dates are "YYYY-MM-DD" strings in WIB)
 * -----------------------------------------------------------------------*/

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const pad = (value: number) => String(value).padStart(2, "0");

function parseDay(day: string): Date {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, date));
}

function formatDay(value: Date): string {
  return `${value.getUTCFullYear()}-${pad(value.getUTCMonth() + 1)}-${pad(value.getUTCDate())}`;
}

function addDays(day: string, days: number): string {
  return formatDay(new Date(parseDay(day).getTime() + days * DAY_MS));
}

function daysBetween(from: string, to: string): number {
  return Math.round((parseDay(to).getTime() - parseDay(from).getTime()) / DAY_MS);
}

const yearOf = (day: string) => Number(day.slice(0, 4));
const monthOf = (day: string) => Number(day.slice(5, 7));

/** "Now" in WIB: date, time, and an ISO string with the +07:00 offset. */
export function wibNow(now: Date): { date: string; time: string; iso: string } {
  const shifted = new Date(now.getTime() + WIB_OFFSET_MS);
  const date = formatDay(shifted);
  const time = `${pad(shifted.getUTCHours())}:${pad(shifted.getUTCMinutes())}:${pad(shifted.getUTCSeconds())}`;
  return { date, time, iso: `${date}T${time}+07:00` };
}

export function quarterOf(day: string): number {
  return Math.floor((monthOf(day) - 1) / 3) + 1;
}

/** First day of the WIB calendar period holding `day`. Weeks start on Monday. */
export function periodStart(day: string, period: ReportPeriod): string {
  if (period === "week") {
    const weekday = (parseDay(day).getUTCDay() + 6) % 7; // Monday = 0
    return addDays(day, -weekday);
  }
  if (period === "month") return `${day.slice(0, 7)}-01`;
  if (period === "quarter") return `${day.slice(0, 4)}-${pad((quarterOf(day) - 1) * 3 + 1)}-01`;
  return `${day.slice(0, 4)}-01-01`;
}

export interface PeriodWindows {
  current: SalesWindow;
  compare: SalesWindow;
  previous: SalesWindow;
}

/**
 * Current window (up to `now`), comparison window (same elapsed time of the
 * previous period; the whole previous period when it is shorter), and the whole
 * previous period. Same rule as the backend.
 */
export function periodWindows(period: ReportPeriod, now: Date): PeriodWindows {
  const { date: today, time } = wibNow(now);
  const start = periodStart(today, period);
  const previousEnd = addDays(start, -1);
  const previousStart = periodStart(previousEnd, period);

  let compareEnd = addDays(previousStart, daysBetween(start, today));
  let compareUntil: string | null = time;
  if (compareEnd > previousEnd) {
    compareEnd = previousEnd;
    compareUntil = null;
  }

  return {
    current: { date_from: start, date_to: today, until: time },
    compare: { date_from: previousStart, date_to: compareEnd, until: compareUntil },
    previous: { date_from: previousStart, date_to: previousEnd, until: null },
  };
}

export type SummaryGroup = "day" | "month";

/** Query for `/transactions/summary`: the current window, by month for a year. */
export function summaryRequest(
  period: ReportPeriod,
  windows: Pick<PeriodWindows, "current">,
): { date_from: string; date_to: string; group_by: SummaryGroup } {
  return {
    date_from: windows.current.date_from,
    date_to: windows.current.date_to,
    group_by: period === "year" ? "month" : "day",
  };
}

/* -------------------------------------------------------------------------
 * Deltas and KPI cards
 * -----------------------------------------------------------------------*/

/** A base under this many transactions shows the base, not a percentage. */
export const TINY_BASE = 5;
/** A drop of this much or more is red. */
export const RED_DROP = -0.1;

export type Delta =
  | { kind: "none" }
  | { kind: "tiny"; base: number }
  | { kind: "pct"; change: number; tone: "up" | "flat" | "down" | "drop" };

/**
 * Compare `current` with `compare`, whose period had `compareTransactions`
 * transactions. No transactions (or no value) is "none"; under 5 is "tiny".
 */
export function compareDelta(
  current: number | null,
  compare: number | null,
  compareTransactions: number,
): Delta {
  if (compare === null || current === null || compareTransactions <= 0) return { kind: "none" };
  if (compareTransactions < TINY_BASE) return { kind: "tiny", base: compare };
  if (compare === 0) return { kind: "none" };
  // Rounded so that 180.000 vs 200.000 is exactly -10%, not -9,9999%.
  const change = Math.round((current / compare - 1) * 1e6) / 1e6 || 0;
  const tone = change === 0 ? "flat" : change > 0 ? "up" : change <= RED_DROP ? "drop" : "down";
  return { kind: "pct", change, tone };
}

export type KpiId = "revenue" | "transactions" | "average_ticket";

export interface KpiCard {
  id: KpiId;
  /** null = no value yet (average ticket without transactions): shown as "—". */
  value: number | null;
  compare: number | null;
  delta: Delta;
}

/** Omzet, Transaksi, Per transaksi. Laba kotor is hidden: cost at sale time is not recorded. */
export function buildKpis(overview: Pick<SalesOverviewResponse, "totals">): KpiCard[] {
  const { current, compare } = overview.totals;
  const base = compare.transactions;
  return [
    {
      id: "revenue",
      value: current.revenue,
      compare: compare.revenue,
      delta: compareDelta(current.revenue, compare.revenue, base),
    },
    {
      id: "transactions",
      value: current.transactions,
      compare: compare.transactions,
      delta: compareDelta(current.transactions, compare.transactions, base),
    },
    {
      id: "average_ticket",
      value: current.average_ticket,
      compare: compare.average_ticket,
      delta: compareDelta(current.average_ticket, compare.average_ticket, base),
    },
  ];
}

const locale = (lang: Lang) => (lang === "EN" ? "en-GB" : "id-ID");

/** "+6,5%", "−6,3%", "±0%", "10×+" above +999%. One decimal, real minus sign. */
export function formatChange(change: number, lang: Lang): string {
  if (change === 0) return "±0%";
  const percent = change * 100;
  if (percent > 999) return "10×+";
  const formatted = new Intl.NumberFormat(locale(lang), {
    minimumFractionDigits: 0,
    maximumFractionDigits: 1,
  }).format(Math.abs(percent));
  return `${percent > 0 ? "+" : "−"}${formatted}%`;
}

/* -------------------------------------------------------------------------
 * Omzet bars
 * -----------------------------------------------------------------------*/

export interface SeriesPoint {
  date: string;
  revenue: number;
  transactions: number;
}

export interface Bucket {
  /** "YYYY-MM-DD" for days, "YYYY-MM" for months. */
  key: string;
  revenue: number;
  transactions: number;
  /** Unfinished bucket (today or this month): drawn dashed. */
  isPartial: boolean;
  /** Finished bucket without any transaction: drawn as a dashed stub. */
  isEmpty: boolean;
  /** Height in % of the chart's scale. */
  heightPct: number;
}

export interface BarChartModel {
  unit: "day" | "month";
  buckets: Bucket[];
  /** Busiest finished bucket; null when no finished bucket has sales. */
  peak: { key: string; revenue: number } | null;
  /** Quietest finished bucket with sales. */
  lowest: { key: string; revenue: number } | null;
  /** Average of the finished buckets (empty ones count); null before the first finished bucket. */
  fullAverage: number | null;
  /** Previous period's average per bucket; null when it had no sales. */
  compareAverage: number | null;
  compareHeightPct: number | null;
}

function monthKeys(from: string, to: string): string[] {
  const keys: string[] = [];
  let year = yearOf(from);
  let month = monthOf(from);
  while (year < yearOf(to) || (year === yearOf(to) && month <= monthOf(to))) {
    keys.push(`${year}-${pad(month)}`);
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return keys;
}

function dayKeys(from: string, to: string): string[] {
  const count = daysBetween(from, to);
  return Array.from({ length: count + 1 }, (_, index) => addDays(from, index));
}

const percentOf = (value: number, scale: number) => (scale > 0 ? (value / scale) * 100 : 0);

/**
 * Bars for every day (or month, for a year) of the current window, filled with
 * zeros where `/transactions/summary` has no row. The last bucket is partial.
 */
export function buildBars(
  series: readonly SeriesPoint[],
  overview: Pick<SalesOverviewResponse, "period" | "windows" | "totals">,
): BarChartModel {
  const unit = overview.period === "year" ? "month" : "day";
  const { current, previous } = overview.windows;
  const keys = unit === "month" ? monthKeys(current.date_from, current.date_to) : dayKeys(current.date_from, current.date_to);
  const byKey = new Map(series.map((point) => [point.date, point]));

  const raw = keys.map((key, index) => {
    const point = byKey.get(key);
    const revenue = point?.revenue ?? 0;
    const transactions = point?.transactions ?? 0;
    const isPartial = index === keys.length - 1;
    return { key, revenue, transactions, isPartial, isEmpty: !isPartial && transactions === 0 && revenue === 0 };
  });

  const previousBuckets =
    unit === "month"
      ? monthKeys(previous.date_from, previous.date_to).length
      : daysBetween(previous.date_from, previous.date_to) + 1;
  const compareAverage =
    overview.totals.previous.transactions > 0 && previousBuckets > 0
      ? overview.totals.previous.revenue / previousBuckets
      : null;

  const scale = Math.max(0, compareAverage ?? 0, ...raw.map((bucket) => bucket.revenue));
  const buckets = raw.map((bucket) => ({ ...bucket, heightPct: percentOf(bucket.revenue, scale) }));

  const finished = buckets.filter((bucket) => !bucket.isPartial);
  const withSales = finished.filter((bucket) => !bucket.isEmpty && bucket.revenue > 0);
  const peakBucket = withSales.reduce<Bucket | null>(
    (best, bucket) => (best === null || bucket.revenue > best.revenue ? bucket : best),
    null,
  );
  const lowestBucket = withSales.reduce<Bucket | null>(
    (best, bucket) => (best === null || bucket.revenue < best.revenue ? bucket : best),
    null,
  );

  return {
    unit,
    buckets,
    peak: peakBucket ? { key: peakBucket.key, revenue: peakBucket.revenue } : null,
    lowest: lowestBucket ? { key: lowestBucket.key, revenue: lowestBucket.revenue } : null,
    fullAverage: finished.length
      ? finished.reduce((sum, bucket) => sum + bucket.revenue, 0) / finished.length
      : null,
    compareAverage,
    compareHeightPct: compareAverage === null ? null : percentOf(compareAverage, scale),
  };
}

export interface BarLabel {
  key: string;
  /** Text under the bar. */
  text: string;
  /** Full name for the tooltip and the screen reader ("Sab, 12 Des"). */
  long: string;
  /** Shown from the tablet width up. */
  wide: boolean;
  /** Shown on phones too. */
  narrow: boolean;
}

function intlDay(day: string, lang: Lang, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(locale(lang), { ...options, timeZone: "UTC" }).format(parseDay(day));
}

/** Axis labels: weekday + date for a week, the date for a month, month starts for a quarter, months for a year. */
export function barLabels(chart: Pick<BarChartModel, "unit" | "buckets">, period: ReportPeriod, lang: Lang): BarLabel[] {
  const count = chart.buckets.length;
  return chart.buckets.map((bucket, index) => {
    const isLast = index === count - 1;
    if (chart.unit === "month") {
      const day = `${bucket.key}-01`;
      const text = intlDay(day, lang, { month: "short" });
      return { key: bucket.key, text, long: monthName(day, lang), wide: true, narrow: true };
    }
    const date = Number(bucket.key.slice(8, 10));
    const weekdayShort = intlDay(bucket.key, lang, { weekday: "short" });
    const long = `${weekdayShort}, ${date} ${monthShort(bucket.key, lang)}`;
    if (period === "week") {
      return { key: bucket.key, text: `${weekdayShort} ${date}`, long, wide: true, narrow: true };
    }
    if (period === "quarter") {
      const show = date === 1;
      return { key: bucket.key, text: `${date} ${monthShort(bucket.key, lang)}`, long, wide: show, narrow: show };
    }
    const narrow = count <= 16 || date === 1 || date % 5 === 0 || isLast;
    return { key: bucket.key, text: String(date), long, wide: count <= 31, narrow };
  });
}

/* -------------------------------------------------------------------------
 * Per-branch table
 * -----------------------------------------------------------------------*/

export interface BranchRowView {
  storeNbr: number;
  name: string;
  isActive: boolean;
  revenue: number;
  transactions: number;
  averageTicket: number | null;
  /** Revenue / the top branch's revenue, for the 3 px bar. */
  shareOfTop: number;
  delta: Delta;
}

/** Sorted by omzet (ties by branch number), each with its own delta vs the comparison window. */
export function buildBranchRows(branches: readonly SalesBranchRow[]): BranchRowView[] {
  const sorted = [...branches].sort(
    (a, b) => b.current.revenue - a.current.revenue || a.store_nbr - b.store_nbr,
  );
  const top = sorted[0]?.current.revenue ?? 0;
  return sorted.map((branch) => ({
    storeNbr: branch.store_nbr,
    name: branch.name,
    isActive: branch.is_active,
    revenue: branch.current.revenue,
    transactions: branch.current.transactions,
    averageTicket: branch.current.average_ticket,
    shareOfTop: top > 0 ? branch.current.revenue / top : 0,
    delta: compareDelta(branch.current.revenue, branch.compare.revenue, branch.compare.transactions),
  }));
}

/** One row repeats the KPI cards, so the table only shows for two or more branches. */
export function showBranchTable(rows: readonly BranchRowView[]): boolean {
  return rows.length > 1;
}

/* -------------------------------------------------------------------------
 * Payment mix and top sellers
 * -----------------------------------------------------------------------*/

export type PaymentKey = "cash" | "qris" | "other";

export interface PaymentShare {
  key: PaymentKey;
  total: number;
  count: number;
  share: number;
  /** Whole percent; the shares add up to 100 (largest remainder). */
  sharePct: number;
  /** "61%", or "<1%" for a share that rounds to 0. */
  shareLabel: string;
}

const PAYMENT_ORDER: PaymentKey[] = ["cash", "qris", "other"];

function paymentKey(method: string): PaymentKey {
  const code = method.trim().toUpperCase();
  if (code === "CASH") return "cash";
  if (code === "QRIS") return "qris";
  return "other";
}

/** Tunai, QRIS, then every other method together as Lainnya. Empty when there is no omzet. */
export function buildPaymentMix(
  methods: readonly { method: string; count: number; total: number }[],
): PaymentShare[] {
  const groups = new Map<PaymentKey, { total: number; count: number }>();
  for (const item of methods) {
    const key = paymentKey(item.method);
    const group = groups.get(key) ?? { total: 0, count: 0 };
    groups.set(key, { total: group.total + item.total, count: group.count + item.count });
  }
  const parts = PAYMENT_ORDER.flatMap((key) => {
    const group = groups.get(key);
    return group && group.total > 0 ? [{ key, ...group }] : [];
  });
  const sum = parts.reduce((total, part) => total + part.total, 0);
  if (sum <= 0) return [];

  const exact = parts.map((part) => (part.total / sum) * 100);
  const floors = exact.map(Math.floor);
  let left = 100 - floors.reduce((total, value) => total + value, 0);
  const order = exact
    .map((value, index) => ({ index, remainder: value - floors[index] }))
    .sort((a, b) => b.remainder - a.remainder || a.index - b.index);
  for (const { index } of order) {
    if (left <= 0) break;
    floors[index] += 1;
    left -= 1;
  }

  return parts.map((part, index) => ({
    key: part.key,
    total: part.total,
    count: part.count,
    share: part.total / sum,
    sharePct: floors[index],
    shareLabel: floors[index] === 0 ? "<1%" : `${floors[index]}%`,
  }));
}

export interface TopProductView {
  rank: number;
  productId: string;
  name: string;
  revenue: number;
  quantity: number;
  widthPct: number;
}

export function buildTopProducts(products: readonly SalesTopProduct[]): TopProductView[] {
  return products.map((product, index) => ({
    rank: index + 1,
    productId: product.product_id,
    name: product.name,
    revenue: product.revenue,
    quantity: product.quantity,
    widthPct: product.share_of_top * 100,
  }));
}

/* -------------------------------------------------------------------------
 * Labels
 * -----------------------------------------------------------------------*/

export function monthShort(day: string, lang: Lang): string {
  return intlDay(day, lang, { month: "short" }).replace(".", "");
}

/** "Desember 2026". */
export function monthName(day: string, lang: Lang): string {
  return intlDay(day, lang, { month: "long", year: "numeric" });
}

/** "14.30" in Indonesian, "14:30" in English. */
export function formatTime(time: string, lang: Lang): string {
  return time.slice(0, 5).replace(":", lang === "EN" ? ":" : ".");
}

/** "Jumat 18 Des 14.30": the moment the numbers are counted up to. */
export function formatAsOf(asOf: string, lang: Lang): string {
  const { date, time } = wibNow(new Date(asOf));
  const weekday = intlDay(date, lang, { weekday: "long" });
  return `${weekday} ${Number(date.slice(8, 10))} ${monthShort(date, lang)} ${formatTime(time, lang)}`;
}

/** "Jum, 18 Des 08.12": a moment (any zone) as WIB weekday, date, and time. */
export function formatStamp(moment: string, lang: Lang): string {
  const { date, time } = wibNow(new Date(moment));
  const weekday = intlDay(date, lang, { weekday: "short" });
  return `${weekday}, ${Number(date.slice(8, 10))} ${monthShort(date, lang)} ${formatTime(time, lang)}`;
}

/**
 * "1–18 Nov", "28 Nov – 4 Des", "29 Des 2025 – 1 Jan 2026". The year is written
 * when the range spans two years or lies outside `refYear`.
 */
export function formatDateRange(from: string, to: string, lang: Lang, refYear?: number): string {
  const showYear = yearOf(from) !== yearOf(to) || (refYear !== undefined && yearOf(from) !== refYear);
  const dayMonth = (day: string) => `${Number(day.slice(8, 10))} ${monthShort(day, lang)}`;
  const withYear = (day: string, text: string) => (showYear ? `${text} ${yearOf(day)}` : text);
  if (from === to) return withYear(from, dayMonth(from));
  if (from.slice(0, 7) === to.slice(0, 7)) {
    return withYear(to, `${Number(from.slice(8, 10))}–${dayMonth(to)}`);
  }
  if (yearOf(from) !== yearOf(to)) return `${withYear(from, dayMonth(from))} – ${withYear(to, dayMonth(to))}`;
  return withYear(to, `${dayMonth(from)} – ${dayMonth(to)}`);
}

/* -------------------------------------------------------------------------
 * Downloads: the window `/reporting/export` really uses
 * -----------------------------------------------------------------------*/

const EXPORT_DAYS: Record<ExportPeriod, number> = { week: 7, month: 30, quarter: 90, year: 365 };

/**
 * The export endpoint counts back from today (WIB): week = today − 7 days up to
 * today, month = − 30 days, quarter = − 90, year = − 365 (backend
 * `_resolve_period`). It does not follow the page's calendar period.
 */
export function exportWindow(period: ExportPeriod, today: string): { date_from: string; date_to: string } {
  return { date_from: addDays(today, -EXPORT_DAYS[period]), date_to: today };
}

/** Window of a past export, from its `created_at` (the WIB day it was made). */
export function historyWindow(period: ExportPeriod, createdAt: string): { date_from: string; date_to: string } {
  return exportWindow(period, wibNow(new Date(createdAt)).date);
}

/* -------------------------------------------------------------------------
 * Screen state
 * -----------------------------------------------------------------------*/

export type ScreenState = "loading" | "error" | "stale" | "error-with-data" | "empty" | "ready";

const hasNoSales = (figures: SalesFigures) => figures.transactions === 0;

/**
 * loading: nothing yet · error: failed with nothing to show · stale: old
 * numbers dimmed while new ones load · error-with-data: one page note above
 * the last numbers · empty: no sale ever in any window (new store).
 */
export function screenState(input: {
  data: Pick<SalesOverviewResponse, "totals" | "top_products"> | null;
  loading: boolean;
  error: boolean;
}): ScreenState {
  const { data, loading, error } = input;
  if (!data) return loading ? "loading" : error ? "error" : "loading";
  if (loading) return "stale";
  if (error) return "error-with-data";
  const { current, compare, previous } = data.totals;
  if (hasNoSales(current) && hasNoSales(compare) && hasNoSales(previous) && data.top_products.length === 0) {
    return "empty";
  }
  return "ready";
}

/** Request counter: an older response that arrives late is ignored. */
export function createLatestGate(): { next: () => number; isLatest: (token: number) => boolean } {
  let latest = 0;
  return {
    next: () => {
      latest += 1;
      return latest;
    },
    isLatest: (token: number) => token === latest,
  };
}
