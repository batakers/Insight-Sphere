/**
 * Riwayat transaksi view rules (Ritma, SPEC 7 Tahap 2)
 * ====================================================
 * Pure functions that turn one page of `GET /transactions/history` and one
 * `GET /transactions/{id}` into what the page shows. The server filters,
 * counts, and sums. Components only format and lay out; tested in
 * `tests/ui/riwayat-view.test.mjs`.
 *
 * `date` and `time` already come in WIB from the server.
 * No value imports (types only), so `node --test` can load this file.
 */
import type { TransactionDetail, TransactionHistoryPage, TransactionHistoryRow } from "../types/pos";

export const RIWAYAT_RULES = {
  /** Rows per page (board: "1–10 dari 1.284"). */
  pageSize: 10,
  /** Typing pause before the server searches. */
  searchDelayMs: 300,
} as const;

const COLLATOR = new Intl.Collator("id", { sensitivity: "base" });
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export type RiwayatMethod = "cash" | "qris" | "other";

export interface RiwayatRow {
  id: string;
  /** "F1DC341A", the number on the receipt. */
  code: string;
  day: string;
  /** Minutes after midnight, WIB. */
  minutes: number;
  /** Full name, else the username; null when the sale has no account. */
  cashier: string | null;
  initial: string;
  storeNbr: number;
  branch: string | null;
  method: RiwayatMethod;
  /** The method as stored, shown when it is neither Tunai nor QRIS. */
  methodName: string;
  /** Before promo and discount. */
  subtotal: number;
  promo: number;
  /** Percent of the order discount; 0 when only items were discounted. */
  discountPct: number;
  /** Every discount: per item and on the order. */
  discount: number;
  /** null while the drawer is not counted yet; the other amounts are 0 then. */
  total: number | null;
  /** null for QRIS, and when the cash was not recorded. */
  received: number | null;
  /** Negative when the customer paid too little. */
  change: number | null;
  approver: string | null;
  /** Every refund of this sale, on whatever day. */
  refunded: number;
  /** "A-033" when something in the sale had to be waited for. */
  queue: string | null;
}

/** Same as `shortTransactionCode` (pos-completed-sale), copied to keep this module free of value imports. */
function transactionCode(id: string): string {
  return id.replace(/-/g, "").slice(0, 8).toUpperCase();
}

/** Whole rupiah: the API stores floats. `|| 0` drops −0. */
const rupiah = (value: number | null) => Math.round(value ?? 0) || 0;

function methodOf(name: string): RiwayatMethod {
  const code = name.trim().toUpperCase();
  return code === "CASH" ? "cash" : code === "QRIS" ? "qris" : "other";
}

export function buildTransactionRows(items: readonly TransactionHistoryRow[]): RiwayatRow[] {
  return items.map((item): RiwayatRow => {
    const [hours, minutes] = item.time.split(":").map(Number);
    return {
      id: item.id,
      code: transactionCode(item.id),
      day: item.date,
      minutes: hours * 60 + minutes,
      cashier: item.cashier_name,
      initial: item.cashier_name ? item.cashier_name.charAt(0).toUpperCase() : "?",
      storeNbr: item.store_nbr,
      branch: item.branch_name,
      method: methodOf(item.payment_method),
      methodName: item.payment_method.trim(),
      subtotal: rupiah(item.subtotal_amount),
      promo: rupiah(item.promo_amount),
      discountPct: item.discount_pct,
      discount: rupiah(item.discount_amount),
      total: item.total_amount == null ? null : rupiah(item.total_amount),
      received: item.cash_received == null ? null : rupiah(item.cash_received),
      change: item.change_amount == null ? null : rupiah(item.change_amount),
      approver: item.discount_approved_by_name?.trim() || null,
      refunded: rupiah(item.refunded_amount),
      queue: item.queue_code ?? null,
    };
  });
}

/* -------------------------------------------------------------------------
 * Panel: items and cash
 * -----------------------------------------------------------------------*/

export interface DetailLine {
  id: string;
  name: string;
  quantity: number;
  price: number;
  /** Quantity × price before promo and discount, so the lines add up to "Subtotal". */
  amount: number;
  /** Discount on this item only; the order discount is in the sums. */
  discount: { pct: number; amount: number } | null;
}

/** By name: the database keeps no order of scanning. */
export function detailLines(detail: Pick<TransactionDetail, "items">): DetailLine[] {
  return detail.items
    .map((item, index): DetailLine => ({
      id: `${item.product_id}-${index}`,
      name: item.product_name,
      quantity: item.quantity,
      price: rupiah(item.unit_price_at_time),
      amount: rupiah(
        item.subtotal + item.promo_amount + item.discount_amount + item.transaction_discount_amount,
      ),
      discount: item.discount_amount > 0 ? { pct: item.discount_pct, amount: rupiah(item.discount_amount) } : null,
    }))
    .sort((a, b) => COLLATOR.compare(a.name, b.name));
}

export type CashLine =
  | { kind: "change"; received: number; amount: number }
  /** The customer paid less than the total. */
  | { kind: "due"; received: number; amount: number }
  /** Sold before the cash was stored, or by an older app. */
  | { kind: "unknown" };

/** "Tunai · kembalian" of a cash sale; null for other methods. */
export function cashLine(row: Pick<RiwayatRow, "method" | "received" | "change">): CashLine | null {
  if (row.method !== "cash") return null;
  if (row.received == null || row.change == null) return { kind: "unknown" };
  return row.change < 0
    ? { kind: "due", received: row.received, amount: -row.change }
    : { kind: "change", received: row.received, amount: row.change };
}

/* -------------------------------------------------------------------------
 * Discount mark
 * -----------------------------------------------------------------------*/

export interface DiscountTag {
  kind: "percent" | "amount";
  value: number;
  approver: string | null;
}

/**
 * "Diskon 10%" only when that percent explains the whole discount. With item
 * discounts in it, the amount is written instead.
 */
export function discountTag(
  row: Pick<RiwayatRow, "subtotal" | "discount" | "discountPct" | "approver">,
): DiscountTag | null {
  if (row.discount <= 0) return null;
  // The server rounds the discount to whole rupiah.
  const explained = row.discountPct > 0 && Math.abs((row.subtotal * row.discountPct) / 100 - row.discount) <= 1;
  return explained
    ? { kind: "percent", value: row.discountPct, approver: row.approver }
    : { kind: "amount", value: row.discount, approver: row.approver };
}

/* -------------------------------------------------------------------------
 * Tabs, filters, facts
 * -----------------------------------------------------------------------*/

/** "refund" lists what was refunded that day, so the sale itself may be from another day. */
export type RiwayatTab = "all" | "cash" | "qris" | "discount" | "refund";
export const RIWAYAT_TABS: readonly RiwayatTab[] = ["all", "cash", "qris", "discount", "refund"];

export interface RiwayatFilter {
  tab: RiwayatTab;
  query: string;
  storeNbr: number | null;
  cashierId: string | null;
}

export const DEFAULT_RIWAYAT_FILTER: RiwayatFilter = { tab: "all", query: "", storeNbr: null, cashierId: null };

/** Search, branch, or cashier narrows the list; the tab has its own count. */
export function isNarrowed(filter: RiwayatFilter): boolean {
  return filter.query.trim() !== "" || filter.cashierId != null;
}

export type RiwayatSummary = TransactionHistoryPage["summary"];
export type CashierChoice = TransactionHistoryPage["cashiers"][number];

/** No sale that day, nothing left after search or filters, or an empty tab. */
export type RiwayatEmptyKind = "day" | "filter" | "tab";

/** `inDay`: sales of the day in the chosen branch; `matching`: what is left after every filter. */
export function riwayatEmptyKind(
  sales: { inDay: number; matching: number },
  filter: RiwayatFilter,
): RiwayatEmptyKind | null {
  if (sales.matching > 0) return null;
  // Another branch may have sold: "filter" offers the way back to all branches.
  if (sales.inDay === 0) return filter.storeNbr != null ? "filter" : "day";
  return isNarrowed(filter) ? "filter" : "tab";
}

export interface PageWindow {
  page: number;
  pageCount: number;
  /** 1-based numbers of the first and last row; 0 without rows. */
  from: number;
  to: number;
}

/** Row numbers of a page. A page that no longer exists becomes the last one. */
export function pageWindow(total: number, page: number): PageWindow {
  const pageCount = Math.max(1, Math.ceil(total / RIWAYAT_RULES.pageSize));
  const shown = Math.min(page, pageCount);
  const start = (shown - 1) * RIWAYAT_RULES.pageSize;
  return {
    page: shown,
    pageCount,
    from: total === 0 ? 0 : start + 1,
    to: Math.min(start + RIWAYAT_RULES.pageSize, total),
  };
}

/** `?shift=` of the address ("Transaksi shift ini"); anything that is not an id is ignored. */
export function shiftIdFrom(value: string | null): string | null {
  return value != null && UUID.test(value) ? value : null;
}
