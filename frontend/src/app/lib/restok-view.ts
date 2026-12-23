/** Aturan tampilan Saran restok (SPEC 4.7). Hitungannya sendiri ada di server. */
import type { RestockItem } from "./restock-client";

export const RESTOK_TABS = ["all", "critical", "reorder"] as const;
export type RestokTab = (typeof RESTOK_TABS)[number];

const DAY_MS = 86_400_000;

/** Satu barang bisa muncul sekali di setiap cabang. */
export const restokKey = (item: Pick<RestockItem, "product_id" | "store_nbr">) => `${item.product_id}:${item.store_nbr}`;

const isCritical = (item: RestockItem) => item.state !== "reorder";

export function restokCounts(items: readonly RestockItem[]): Record<RestokTab, number> {
  const critical = items.filter(isCritical).length;
  return { all: items.length, critical, reorder: items.length - critical };
}

export function filterRestok(
  items: readonly RestockItem[],
  { tab, query }: { tab: RestokTab; query: string },
): RestockItem[] {
  const wanted = query.trim().toLowerCase();
  return items.filter(
    (item) =>
      (tab === "all" || (tab === "critical") === isCritical(item)) &&
      (!wanted ||
        [item.name, item.sku, item.supplier ?? "", item.branch_name].some((text) => text.toLowerCase().includes(wanted))),
  );
}

/** Barang tanpa harga modal dihitung terpisah, bukan sebagai Rp 0. */
export function shoppingTotal(items: readonly RestockItem[]): { amount: number; withoutCost: number } {
  return items.reduce(
    (total, item) =>
      item.cost === null
        ? { ...total, withoutCost: total.withoutCost + 1 }
        : { ...total, amount: total.amount + item.cost },
    { amount: 0, withoutCost: 0 },
  );
}

/** Teks "Habis dalam" sebagai kunci i18n. */
export function runsOut(item: RestockItem): { key: string; params?: { count: number } } {
  if (item.current_stock <= 0) return { key: "restok.left.now" };
  if (item.days_left === null) return { key: "restok.left.unknown" };
  if (item.days_left < 1) return { key: "restok.left.today" };
  return { key: "restok.left.days", params: { count: item.days_left } };
}

export interface WeekBar {
  /** Hari pertama minggu itu, "17 Nov". */
  label: string;
  sold: number;
  /** Tinggi batang terhadap minggu terlaris. */
  percent: number;
}

export function weekBars(weeks: readonly number[], dateFrom: string, lang: "ID" | "EN"): WeekBar[] {
  const start = Date.parse(`${dateFrom}T00:00:00Z`);
  const day = new Intl.DateTimeFormat(lang === "ID" ? "id-ID" : "en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  const most = Math.max(...weeks, 0);
  return weeks.map((sold, index) => ({
    label: day.format(new Date(start + index * 7 * DAY_MS)),
    sold,
    percent: most === 0 ? 0 : Math.round((sold / most) * 100),
  }));
}
