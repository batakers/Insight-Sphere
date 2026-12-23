/** Aturan tampilan Penjelasan AI (SPEC 4.7). Perkiraan dan pengaruh faktornya dihitung di server. */
import type { Forecast, ForecastDriver } from "./ai-client";

export const TRENDS = ["all", "up", "down", "flat"] as const;
export type TrendTab = (typeof TRENDS)[number];
export type Trend = Exclude<TrendTab, "all">;

const DAY_MS = 86_400_000;
const NOTABLE_CHANGE = 0.05;
/** Selisih faktor yang masih disebut "seperti biasanya". */
const SAME = 0.02;
/** Server memakai 30 untuk "tidak ada libur dalam 30 hari". */
const NO_HOLIDAY = 30;

export const forecastKey = (item: Pick<Forecast, "family" | "store_nbr">) => `${item.family}:${item.store_nbr}`;

/** "LIQUOR,WINE,BEER" → kunci i18n `ai.family.liquor_wine_beer`. */
export const familyKey = (family: string) => `ai.family.${family.toLowerCase().replace(/[^a-z]+/g, "_")}`;

export function trendOf({ change }: Pick<Forecast, "change">): Trend {
  if (change === null || Math.abs(change) < NOTABLE_CHANGE) return "flat";
  return change > 0 ? "up" : "down";
}

export function trendCounts(items: readonly Forecast[]): Record<TrendTab, number> {
  const counts = { all: items.length, up: 0, down: 0, flat: 0 };
  for (const item of items) counts[trendOf(item)] += 1;
  return counts;
}

export function filterForecasts(
  items: readonly Forecast[],
  { tab, query }: { tab: TrendTab; query: string },
  label: (family: string) => string,
): Forecast[] {
  const wanted = query.trim().toLowerCase();
  return items.filter(
    (item) =>
      (tab === "all" || trendOf(item) === tab) &&
      (!wanted || [label(item.family), item.branch_name].some((text) => text.toLowerCase().includes(wanted))),
  );
}

/** Kalimat satu faktor sebagai kunci i18n. `weekday`: 0 = Senin, namanya ditulis komponen. */
export function driverText(driver: ForecastDriver): { key: string; params?: { count: number }; weekday?: number } {
  const now = driver.now ?? 0;
  switch (driver.factor) {
    case "sales":
    case "promo":
    case "oil": {
      const usual = driver.usual ?? now;
      const difference = now - usual;
      const direction = Math.abs(difference) <= Math.abs(usual) * SAME ? "same" : difference > 0 ? "up" : "down";
      return { key: `ai.why.${driver.factor}_${direction}` };
    }
    case "holiday":
      if (now === 0) return { key: "ai.why.holiday_today" };
      if (now === 1) return { key: "ai.why.holiday_one" };
      return now >= NO_HOLIDAY ? { key: "ai.why.holiday_none" } : { key: "ai.why.holiday_days", params: { count: now } };
    case "payday":
      if (now === 0) return { key: "ai.why.payday_today" };
      return now === 1 ? { key: "ai.why.payday_one" } : { key: "ai.why.payday_days", params: { count: now } };
    case "weekday":
      return { key: "ai.why.weekday", weekday: now };
    case "other":
      return { key: "ai.why.other" };
  }
}

/** "Senin" sampai "Minggu". 5 Januari 2026 hari Senin. */
export const weekdayName = (weekday: number, lang: "ID" | "EN") =>
  new Intl.DateTimeFormat(lang === "ID" ? "id-ID" : "en-GB", { weekday: "long", timeZone: "UTC" }).format(
    Date.UTC(2026, 0, 5) + weekday * DAY_MS,
  );

export interface ForecastBar {
  /** Hari pertama jendela itu, "9 Des". */
  label: string;
  amount: number;
  /** Tinggi batang terhadap yang terbesar. */
  percent: number;
  isForecast: boolean;
}

/** Riwayat berakhir kemarin; perkiraan mulai besok, jadi hari ini tidak termasuk keduanya. */
export function forecastBars(
  item: Pick<Forecast, "history" | "total">,
  { date_from, horizon_days }: { date_from: string; horizon_days: number },
  lang: "ID" | "EN",
): ForecastBar[] {
  const start = Date.parse(`${date_from}T00:00:00Z`);
  const today = start - DAY_MS;
  const day = new Intl.DateTimeFormat(lang === "ID" ? "id-ID" : "en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  const amounts = [...item.history, item.total];
  const most = Math.max(...amounts, 0);
  return amounts.map((amount, index) => {
    const isForecast = index === item.history.length;
    const from = isForecast ? start : today - (item.history.length - index) * horizon_days * DAY_MS;
    return { label: day.format(from), amount, percent: most === 0 ? 0 : Math.round((amount / most) * 100), isForecast };
  });
}

const number = (value: number, digits: number) =>
  new Intl.NumberFormat("id-ID", { maximumFractionDigits: digits }).format(value);

/** Sebagian barang Favorita dijual per kilogram, jadi jumlah kecil bisa pecahan. */
export const formatAmount = (value: number) => number(value, Math.abs(value) < 10 ? 1 : 0);

const signed = (value: number, text: string) => (value > 0 ? `+${text}` : `−${text}`);

export function formatEffect(effect: number): string {
  const text = formatAmount(Math.abs(effect));
  return text === "0" ? text : signed(effect, text);
}

/** 0.143 → "14,3%". */
export const formatShare = (share: number) => `${number(share * 100, 1)}%`;

export const formatChange = (change: number) => `${signed(change, number(Math.abs(change) * 100, 1))}%`;
