/** Aturan tampilan Saran restok (SPEC 4.7). Hitungannya sendiri ada di server. */
import type { BranchWithSpare, RestockItem } from "./restock-client";

export const RESTOK_TABS = ["all", "critical", "reorder"] as const;
export type RestokTab = (typeof RESTOK_TABS)[number];

const DAY_MS = 86_400_000;

/** Satu barang bisa muncul sekali di setiap cabang. */
export const restokKey = (item: Pick<RestockItem, "product_id" | "store_nbr">) => `${item.product_id}:${item.store_nbr}`;

/** Status stok sama dengan di Inventaris (SPEC 4.6). Yang masih aman hanya ada di "Semua". */
const inTab = { critical: ["out", "critical"], reorder: ["reorder"] } as const satisfies Record<string, readonly RestockItem["state"][]>;
const belongs = (item: RestockItem, tab: RestokTab) => tab === "all" || inTab[tab].some((state) => state === item.state);

export function restokCounts(items: readonly RestockItem[]): Record<RestokTab, number> {
  const count = (tab: RestokTab) => items.filter((item) => belongs(item, tab)).length;
  return { all: items.length, critical: count("critical"), reorder: count("reorder") };
}

export function filterRestok(
  items: readonly RestockItem[],
  { tab, query }: { tab: RestokTab; query: string },
): RestockItem[] {
  const wanted = query.trim().toLowerCase();
  return items.filter(
    (item) =>
      belongs(item, tab) &&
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
  if (item.days_left === 1) return { key: "restok.left.one" };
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

/** Jumlah lain dari saran server; biayanya ikut. */
export function withQuantity(item: RestockItem, quantity: number | undefined): RestockItem {
  if (quantity === undefined || quantity === item.quantity) return item;
  return { ...item, quantity, cost: item.cost_price === null ? null : quantity * item.cost_price };
}

/** Tombol − dan +: ke kelipatan dus berikutnya, paling sedikit satu dus. */
export function nextAmount(quantity: number, packSize: number | null, direction: 1 | -1): number {
  const pack = packSize ?? 1;
  if (direction === 1) return (Math.floor(quantity / pack) + 1) * pack;
  const lower = (Math.ceil(quantity / pack) - 1) * pack;
  return lower >= pack ? lower : Math.min(quantity, pack);
}

/** Kirim sebanyak yang dibutuhkan, tanpa membuat cabang pengirim kekurangan. */
export const transferAmount = (item: RestockItem, from: BranchWithSpare) => Math.min(item.needed, from.spare);

export const transferHref = (item: RestockItem, from: BranchWithSpare) =>
  `/pergerakan-stok?transfer=${item.product_id}&dari=${from.store_nbr}&ke=${item.store_nbr}&jumlah=${transferAmount(item, from)}`;

const URGENT_DAYS = 7;

/** Untuk kartu di Beranda: barang teratas, kalau habisnya dalam seminggu. */
export function mostUrgent(items: readonly RestockItem[]): RestockItem | null {
  const first = items[0];
  return first && first.days_left !== null && first.days_left <= URGENT_DAYS ? first : null;
}
