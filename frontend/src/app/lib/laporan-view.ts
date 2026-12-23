/**
 * Laporan view helpers (R7)
 * =========================
 * Pure functions that turn one `GET /reporting/sales-overview` snapshot into
 * what the Laporan page draws: KPI cards with their deltas, the omzet bars,
 * the per-branch table, the payment mix, the top sellers, the download window,
 * and the loading state. No React, no fetching.
 *
 * Rules (SPEC 4.11, "Aturan angka dan grafik dashboard"):
 *   - The comparison is the previous period of the same type at the same
 *     calendar position: the same day of the week (week), or the same month
 *     offset and day of month at the same time (month, quarter, year); a day
 *     the previous month lacks is clamped to its last day, counted whole.
 *     `periodWindows` mirrors the backend (`service.py::sales_windows`), checked
 *     row by row against tests/ui/fixtures/period-windows.json.
 *   - A change is rounded to its label (one decimal) before its color is
 *     chosen: a label of "±0%" is grey without an arrow, "−10%" is red.
 *   - A base under 5 transactions shows the base in grey ("Nov 1"), never a %.
 *     No base at all is "—", never 0%.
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
  SalesPaymentMethod,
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
const dateOf = (day: string) => Number(day.slice(8, 10));

/** Days in a month (month 1–12). */
const daysInMonth = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();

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
 * Current window (up to `now`), comparison window, and the whole previous
 * period, in WIB. Same rule as the backend's `sales_windows`:
 *   - week: the same weekday and time of last week;
 *   - month, quarter, year: the same month offset within the period and the
 *     same day of month at the same time (18 Dec in Q4 → 1 Jul–18 Sep). A day
 *     the target month lacks (31 Mar → Feb, 29 Feb 2028 → 2027) becomes that
 *     month's last day, counted whole.
 */
export function periodWindows(period: ReportPeriod, now: Date): PeriodWindows {
  const { date: today, time } = wibNow(now);
  const start = periodStart(today, period);
  const previousEnd = addDays(start, -1);
  const previousStart = periodStart(previousEnd, period);

  let compareEnd: string;
  let compareUntil: string | null = time;
  if (period === "week") {
    compareEnd = addDays(previousStart, daysBetween(start, today));
  } else {
    const offset = (yearOf(today) - yearOf(start)) * 12 + (monthOf(today) - monthOf(start));
    const index = yearOf(previousStart) * 12 + (monthOf(previousStart) - 1) + offset;
    const year = Math.floor(index / 12);
    const month = (index % 12) + 1;
    const last = daysInMonth(year, month);
    const day = Math.min(dateOf(today), last);
    if (dateOf(today) > last) compareUntil = null;
    compareEnd = `${year}-${pad(month)}-${pad(day)}`;
  }

  return {
    current: { date_from: start, date_to: today, until: time },
    compare: { date_from: previousStart, date_to: compareEnd, until: compareUntil },
    previous: { date_from: previousStart, date_to: previousEnd, until: null },
  };
}

/* -------------------------------------------------------------------------
 * Deltas and KPI cards
 * -----------------------------------------------------------------------*/

/** A base under this many transactions shows the base, not a percentage. */
export const TINY_BASE = 5;
/** A drop of this much or more (after rounding to the label) is red. */
export const RED_DROP = -0.1;

export type Delta =
  | { kind: "none" }
  | { kind: "tiny"; base: number }
  | { kind: "pct"; change: number; tone: "up" | "flat" | "down" | "drop" };

/**
 * Round a change to what its label shows: one decimal of a percent, half away
 * from zero (as `Intl` rounds). −0.0995 → −0.1 ("−10%"), 0.0004 → 0 ("±0%").
 */
export function roundChange(change: number): number {
  const percent = Math.round(change * 100 * 1e6) / 1e6; // drop float noise first
  const tenths = Math.round(Math.abs(percent) * 10 + 1e-7);
  if (tenths === 0) return 0;
  return (Math.sign(percent) * tenths) / 1000;
}

/**
 * Compare `current` with `compare`, whose period had `compareTransactions`
 * transactions. No transactions (or no value) is "none"; under 5 is "tiny".
 * The tone is chosen from the rounded change, so color and label agree.
 */
export function compareDelta(
  current: number | null,
  compare: number | null,
  compareTransactions: number,
): Delta {
  if (compare === null || current === null || compareTransactions <= 0) return { kind: "none" };
  if (compareTransactions < TINY_BASE) return { kind: "tiny", base: compare };
  if (compare === 0) return { kind: "none" };
  const change = roundChange(current / compare - 1);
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

/** "+6,5%", "−6,3%", "±0%", "10×+" above +999%. Expects a change from `roundChange`. */
export function formatChange(change: number, lang: Lang): string {
  if (change === 0) return "±0%";
  const percent = change * 100;
  if (percent > 999) return "10×+";
  const formatted = new Intl.NumberFormat(locale(lang), {
    minimumFractionDigits: 0,
    maximumFractionDigits: 1,
  }).format(Math.round(Math.abs(percent) * 10) / 10);
  return `${percent > 0 ? "+" : "−"}${formatted}%`;
}

/** English plural form; Indonesian keys use the same text for both. */
export function pluralForm(count: number): "one" | "other" {
  return count === 1 ? "one" : "other";
}

/* -------------------------------------------------------------------------
 * Omzet bars
 * -----------------------------------------------------------------------*/

/** A bar with any sales is at least this tall, so a small day never looks like none. */
export const MIN_BAR_PX = 2;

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
  /** Minimum drawn height: 2 px with sales, 0 without. */
  minHeightPx: number;
}

export interface BarChartModel {
  unit: "day" | "month";
  buckets: Bucket[];
  /** Busiest finished bucket; null when no finished bucket has sales. */
  peak: { key: string; revenue: number } | null;
  /** Quietest finished bucket with sales. */
  lowest: { key: string; revenue: number } | null;
  /** Average of the finished buckets (empty ones count); null until a finished bucket has sales. */
  fullAverage: number | null;
  /** Previous period's average per bucket; null when it had no sales. */
  compareAverage: number | null;
  compareHeightPct: number | null;
}

function monthCount(from: string, to: string): number {
  return (yearOf(to) - yearOf(from)) * 12 + (monthOf(to) - monthOf(from)) + 1;
}

/** Refunds can push a day below zero: no bar then. */
const percentOf = (value: number, scale: number) => (scale > 0 ? (Math.max(0, value) / scale) * 100 : 0);

/**
 * Bars from the server's series (every day, or every month for a year, the
 * last one partial). The comparison line is the whole previous period's
 * average per bucket.
 */
export function buildBars(
  overview: Pick<SalesOverviewResponse, "windows" | "totals" | "series_unit" | "series">,
): BarChartModel {
  const unit = overview.series_unit;
  const { previous } = overview.windows;
  const raw = overview.series.map((point) => ({
    key: point.key,
    revenue: point.revenue,
    transactions: point.transactions,
    isPartial: point.is_partial,
    isEmpty: !point.is_partial && point.transactions === 0 && point.revenue === 0,
  }));

  const previousBuckets =
    unit === "month" ? monthCount(previous.date_from, previous.date_to) : daysBetween(previous.date_from, previous.date_to) + 1;
  const compareAverage =
    overview.totals.previous.transactions > 0 && previousBuckets > 0
      ? overview.totals.previous.revenue / previousBuckets
      : null;

  const scale = Math.max(0, compareAverage ?? 0, ...raw.map((bucket) => bucket.revenue));
  const buckets = raw.map((bucket) => ({
    ...bucket,
    heightPct: percentOf(bucket.revenue, scale),
    minHeightPx: bucket.revenue > 0 ? MIN_BAR_PX : 0,
  }));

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
    fullAverage: withSales.length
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
  /** Full name for the readout and the screen reader ("Sab, 12 Des"). */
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
    const date = dateOf(bucket.key);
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

/**
 * Where the "Hari ini" chip goes. It sits just above today's (last) bar,
 * right-aligned to that column, only if it covers no other bar and fits under
 * the top of the plot; otherwise it moves to the card's subtitle. Unmeasured
 * geometry (column width 0) also goes to the subtitle.
 */
export function partialChipPlacement(input: {
  heightsPct: readonly number[];
  /** Height of the bar area. */
  plotPx: number;
  /** Free space above the bar area (the plot's top padding). */
  topRoomPx: number;
  /** Width of one column including its gap. */
  columnPx: number;
  chipWidthPx: number;
  chipHeightPx: number;
  gapPx: number;
}): "above" | "subtitle" {
  const { heightsPct, plotPx, topRoomPx, columnPx, chipWidthPx, chipHeightPx, gapPx } = input;
  const count = heightsPct.length;
  if (count === 0 || columnPx <= 0 || chipWidthPx <= 0) return "subtitle";
  const toPx = (pct: number) => (pct / 100) * plotPx;
  const chipBottom = toPx(heightsPct[count - 1]) + gapPx;
  if (chipBottom + chipHeightPx > plotPx + topRoomPx) return "subtitle";
  const covered = Math.min(count, Math.ceil(chipWidthPx / columnPx));
  for (let index = count - covered; index < count - 1; index += 1) {
    if (toPx(heightsPct[index]) > chipBottom) return "subtitle";
  }
  return "above";
}

/**
 * Keyboard step for the selected bar (one tab stop for the whole chart).
 * Returns the new index, or `undefined` when the key is not handled.
 */
export function stepSelection(index: number | null, key: string, count: number): number | undefined {
  if (count <= 0) return undefined;
  const last = count - 1;
  if (key === "Home") return 0;
  if (key === "End") return last;
  if (key !== "ArrowLeft" && key !== "ArrowRight") return undefined;
  if (index === null) return last;
  return key === "ArrowLeft" ? Math.max(0, index - 1) : Math.min(last, index + 1);
}

/* -------------------------------------------------------------------------
 * Per-branch table and the header's branch label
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
    shareOfTop: top > 0 ? Math.max(0, branch.current.revenue) / top : 0,
    delta: compareDelta(branch.current.revenue, branch.compare.revenue, branch.compare.transactions),
  }));
}

/** One row repeats the KPI cards, so the table only shows for two or more branches. */
export function showBranchTable(rows: readonly BranchRowView[]): boolean {
  return rows.length > 1;
}

export type BranchSummary = { kind: "one"; name: string } | { kind: "many"; count: number } | { kind: "none" };

/**
 * The header's "· <cabang>" from the loaded payload, not from the filter:
 * active branches are counted; inactive branches that sold stay in the table
 * (labelled "nonaktif") but are not counted. A single branch shows its name.
 */
export function branchSummary(branches: readonly SalesBranchRow[]): BranchSummary {
  const active = branches.filter((branch) => branch.is_active);
  if (active.length === 1) return { kind: "one", name: active[0].name };
  if (active.length > 1) return { kind: "many", count: active.length };
  if (branches.length === 1) return { kind: "one", name: branches[0].name };
  return { kind: "none" };
}

/* -------------------------------------------------------------------------
 * Payment mix and top sellers
 * -----------------------------------------------------------------------*/

export type PaymentKey = "cash" | "qris" | "other";
export type ServiceKey = "services" | "goods";

export interface MixShare<Key extends string> {
  key: Key;
  total: number;
  /** Transactions; absent where the parts share transactions (services and goods). */
  count?: number;
  share: number;
  /** Whole percent; the shares add up to 100 (largest remainder). */
  sharePct: number;
  /** "61%"; "<1%" for a share that rounds to 0; ">99%" for one that rounds to 100 beside another. */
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
export function buildPaymentMix(methods: readonly SalesPaymentMethod[]): MixShare<PaymentKey>[] {
  const groups = new Map<PaymentKey, { total: number; count: number }>();
  for (const item of methods) {
    const key = paymentKey(item.method);
    const group = groups.get(key) ?? { total: 0, count: 0 };
    groups.set(key, { total: group.total + item.revenue, count: group.count + item.transactions });
  }
  return shares(
    PAYMENT_ORDER.flatMap((key) => {
      const group = groups.get(key);
      return group ? [{ key, ...group }] : [];
    }),
  );
}

/** Layanan and Barang (SPEC 4.8). Empty when there is no omzet. */
export function buildServiceMix(revenue: number, services: number): MixShare<ServiceKey>[] {
  return shares([
    { key: "services", total: services },
    { key: "goods", total: revenue - services },
  ]);
}

/** Share per part, without the parts that brought no money. */
function shares<Key extends string>(all: { key: Key; total: number; count?: number }[]): MixShare<Key>[] {
  const parts = all.filter((part) => part.total > 0);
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

  const several = parts.length > 1;
  return parts.map((part, index) => ({
    key: part.key,
    total: part.total,
    count: part.count,
    share: part.total / sum,
    sharePct: floors[index],
    shareLabel: floors[index] === 0 ? "<1%" : floors[index] === 100 && several ? ">99%" : `${floors[index]}%`,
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
  return `${weekday} ${dateOf(date)} ${monthShort(date, lang)} ${formatTime(time, lang)}`;
}

/** "Jum, 18 Des 08.12": a moment (any zone) as WIB weekday, date, and time. */
export function formatStamp(moment: string, lang: Lang): string {
  const { date, time } = wibNow(new Date(moment));
  const weekday = intlDay(date, lang, { weekday: "short" });
  return `${weekday}, ${dateOf(date)} ${monthShort(date, lang)} ${formatTime(time, lang)}`;
}

/**
 * "1–18 Nov", "28 Nov – 4 Des", "29 Des 2025 – 1 Jan 2026". The year is written
 * when the range spans two years or lies outside `refYear`.
 */
export function formatDateRange(from: string, to: string, lang: Lang, refYear?: number): string {
  const showYear = yearOf(from) !== yearOf(to) || (refYear !== undefined && yearOf(from) !== refYear);
  const dayMonth = (day: string) => `${dateOf(day)} ${monthShort(day, lang)}`;
  const withYear = (day: string, text: string) => (showYear ? `${text} ${yearOf(day)}` : text);
  if (from === to) return withYear(from, dayMonth(from));
  if (from.slice(0, 7) === to.slice(0, 7)) {
    return withYear(to, `${dateOf(from)}–${dayMonth(to)}`);
  }
  if (yearOf(from) !== yearOf(to)) return `${withYear(from, dayMonth(from))} – ${withYear(to, dayMonth(to))}`;
  return withYear(to, `${dayMonth(from)} – ${dayMonth(to)}`);
}

/* -------------------------------------------------------------------------
 * Downloads: the window `/reporting/export` really uses
 * -----------------------------------------------------------------------*/

/** "N hari": N dates including today (backend `EXPORT_PERIOD_DAYS`, `_resolve_period`). */
export const EXPORT_DAYS: Record<ExportPeriod, number> = { week: 7, month: 30, quarter: 90, year: 365 };

/** The export window: N days up to and including today (WIB). Not the page's calendar period. */
export function exportWindow(period: ExportPeriod, today: string): { date_from: string; date_to: string } {
  return { date_from: addDays(today, -(EXPORT_DAYS[period] - 1)), date_to: today };
}

/** Window of a past export, from its `created_at` (the WIB day it was made). */
export function historyWindow(period: ExportPeriod, createdAt: string): { date_from: string; date_to: string } {
  return exportWindow(period, wibNow(new Date(createdAt)).date);
}

/* -------------------------------------------------------------------------
 * Loading: reducer, error kind, screen state
 * -----------------------------------------------------------------------*/

export type LaporanErrorKind = "offline" | "server" | "timeout";

export interface LaporanLoad {
  /** Token of the latest request started; answers to older tokens are ignored. */
  latest: number;
  loading: boolean;
  /** Last numbers that loaded, kept while a new period loads or a refresh fails. */
  data: SalesOverviewResponse | null;
  /** Failure of the latest request only; cleared when a request starts or succeeds. */
  error: LaporanErrorKind | null;
}

export type LaporanLoadAction =
  | { type: "start"; token: number }
  | { type: "success"; token: number; data: SalesOverviewResponse }
  | { type: "failure"; token: number; kind: LaporanErrorKind };

export const initialLaporanLoad: LaporanLoad = { latest: 0, loading: true, data: null, error: null };

export function laporanLoadReducer(state: LaporanLoad, action: LaporanLoadAction): LaporanLoad {
  if (action.type === "start") return { ...state, latest: action.token, loading: true, error: null };
  if (action.token !== state.latest) return state; // a superseded request answered late
  if (action.type === "success") return { ...state, loading: false, data: action.data, error: null };
  return { ...state, loading: false, error: action.kind };
}

/** A timeout says the request took too long; an HTTP status is a server answer; the rest is no connection. */
export function errorKind(input: { timedOut: boolean; status: number | undefined }): LaporanErrorKind {
  if (input.timedOut) return "timeout";
  if (input.status !== undefined) return "server";
  return "offline";
}

export type ScreenState = "loading" | "error" | "stale" | "error-with-data" | "empty" | "ready";

const hasNoSales = (figures: SalesFigures) => figures.transactions === 0;

/**
 * loading: nothing yet · error: failed with nothing to show · stale: old
 * numbers dimmed while new ones load · error-with-data: one page note above
 * the last numbers · empty: no sale ever in any window (new store).
 */
export function screenState(load: Pick<LaporanLoad, "data" | "loading" | "error">): ScreenState {
  const { data, loading, error } = load;
  if (!data) return error && !loading ? "error" : "loading";
  if (loading) return "stale";
  if (error) return "error-with-data";
  const { current, compare, previous } = data.totals;
  if (hasNoSales(current) && hasNoSales(compare) && hasNoSales(previous) && data.top_products.length === 0) {
    return "empty";
  }
  return "ready";
}
