/**
 * Riwayat transaksi view rules (Ritma, SPEC 7 Tahap 2)
 * ====================================================
 * Pure functions that turn one day of `GET /transactions/` (admin, owner) or
 * `GET /transactions/mine` (cashier) into what the page shows: rows, tab
 * counts, search and filters, the discount mark, and the facts line.
 * Components only format and lay out; tested in `tests/ui/riwayat-view.test.mjs`.
 *
 * `date` and `time` already come in WIB from the server.
 * No value imports (types only), so `node --test` can load this file.
 */
import type { TransactionListItem } from "../types/pos";
import type { BackendUserListItem } from "./auth-client";
import type { BranchResponse } from "./branch-client";

export const RIWAYAT_RULES = {
  /** Largest `limit` the API accepts. */
  fetchLimit: 500,
  /** 10 × 500 = 5.000 sales in one day, about four times the busiest day on the board. */
  maxPages: 10,
  /** Rows per page (board: "1–10 dari 1.284"). */
  pageSize: 10,
} as const;

const COLLATOR = new Intl.Collator("id", { sensitivity: "base" });

export type RiwayatUser = Pick<BackendUserListItem, "id" | "full_name" | "username">;
export type RiwayatBranch = Pick<BranchResponse, "store_nbr" | "name" | "is_active">;
export type RiwayatMethod = "cash" | "qris" | "other";

export interface RiwayatRow {
  id: string;
  /** "F1DC341A", the number on the receipt. */
  code: string;
  day: string;
  /** Minutes after midnight, WIB. */
  minutes: number;
  /** "14:31:05", for the order. */
  time: string;
  cashierId: string | null;
  /** Full name, else the username; null when the account is not in the list. */
  cashier: string | null;
  initial: string;
  storeNbr: number;
  /** null when the branch list has no such branch ("Cabang 7"). */
  branch: string | null;
  method: RiwayatMethod;
  /** The method as stored, shown when it is neither Tunai nor QRIS. */
  methodName: string;
  subtotal: number;
  /** Percent of the order discount; 0 when only items were discounted. */
  discountPct: number;
  /** Every discount: per item and on the order. */
  discount: number;
  total: number;
  approver: string | null;
}

/** Same as `shortTransactionCode` (pos-completed-sale), copied to keep this module free of value imports. */
function transactionCode(id: string): string {
  return id.replace(/-/g, "").slice(0, 8).toUpperCase();
}

/** Whole rupiah: the API stores floats. `|| 0` drops −0. */
const rupiah = (value: number) => Math.round(value) || 0;

function nameOf(user: RiwayatUser | undefined): string | null {
  return user ? user.full_name?.trim() || user.username : null;
}

function methodOf(name: string): RiwayatMethod {
  const code = name.trim().toUpperCase();
  return code === "CASH" ? "cash" : code === "QRIS" ? "qris" : "other";
}

export interface RiwayatRowsInput {
  transactions: readonly TransactionListItem[];
  users: readonly RiwayatUser[];
  branches: readonly RiwayatBranch[];
}

/** Rows with the newest sale on top. */
export function buildTransactionRows({ transactions, users, branches }: RiwayatRowsInput): RiwayatRow[] {
  const usersById = new Map(users.map((user) => [user.id, user]));
  const branchNames = new Map(branches.map((branch) => [branch.store_nbr, branch.name]));
  // A sale made between two page requests moves the list down by one, so the
  // same transaction can arrive twice.
  const unique = new Map(transactions.map((transaction) => [transaction.id, transaction]));
  return [...unique.values()]
    .map((transaction): RiwayatRow => {
      const cashier = transaction.cashier_id == null ? null : nameOf(usersById.get(transaction.cashier_id));
      const [hours, minutes] = transaction.time.split(":").map(Number);
      return {
        id: transaction.id,
        code: transactionCode(transaction.id),
        day: transaction.date,
        minutes: hours * 60 + minutes,
        time: transaction.time,
        cashierId: transaction.cashier_id,
        cashier,
        initial: cashier ? cashier.charAt(0).toUpperCase() : "?",
        storeNbr: transaction.store_nbr,
        branch: branchNames.get(transaction.store_nbr) ?? null,
        method: methodOf(transaction.payment_method),
        methodName: transaction.payment_method.trim(),
        subtotal: rupiah(transaction.subtotal_amount),
        discountPct: transaction.discount_pct,
        discount: rupiah(transaction.discount_amount),
        total: rupiah(transaction.total_amount),
        approver: transaction.discount_approved_by_name?.trim() || null,
      };
    })
    .sort((a, b) => b.time.localeCompare(a.time));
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

/** The board's "Refund" tab joins in Tahap 3, with the refund API. */
export type RiwayatTab = "all" | "cash" | "qris" | "discount";
export const RIWAYAT_TABS: readonly RiwayatTab[] = ["all", "cash", "qris", "discount"];

export interface RiwayatFilter {
  tab: RiwayatTab;
  query: string;
  storeNbr: number | null;
  cashierId: string | null;
}

export const DEFAULT_RIWAYAT_FILTER: RiwayatFilter = { tab: "all", query: "", storeNbr: null, cashierId: null };

function inTab(row: RiwayatRow, tab: RiwayatTab): boolean {
  if (tab === "all") return true;
  return tab === "discount" ? row.discount > 0 : row.method === tab;
}

export function transactionCounts(rows: readonly RiwayatRow[]): Record<RiwayatTab, number> {
  const count = (tab: RiwayatTab) => rows.filter((row) => inTab(row, tab)).length;
  return { all: rows.length, cash: count("cash"), qris: count("qris"), discount: count("discount") };
}

/** The number on the receipt, any part of it; a pasted full id matches too. */
function matchesNumber(row: RiwayatRow, query: string): boolean {
  if (query === "" || row.code.includes(query)) return true;
  return query.length > row.code.length && row.id.replace(/-/g, "").toUpperCase().startsWith(query);
}

export function filterTransactions(rows: readonly RiwayatRow[], filter: RiwayatFilter): RiwayatRow[] {
  const query = filter.query.replace(/[\s#-]/g, "").toUpperCase();
  return rows.filter(
    (row) =>
      inTab(row, filter.tab) &&
      (filter.storeNbr == null || row.storeNbr === filter.storeNbr) &&
      (filter.cashierId == null || row.cashierId === filter.cashierId) &&
      matchesNumber(row, query),
  );
}

/** Search, branch, or cashier narrows the list; the tab has its own count. */
export function isNarrowed(filter: RiwayatFilter): boolean {
  return filter.query.trim() !== "" || filter.storeNbr != null || filter.cashierId != null;
}

export interface CashierChoice {
  id: string;
  name: string | null;
}

/** Cashiers of this day, and the chosen one, so changing the day keeps the choice. Unknown names last. */
export function cashierChoices(
  rows: readonly RiwayatRow[],
  users: readonly RiwayatUser[],
  chosen: string | null,
): CashierChoice[] {
  const names = new Map(users.map((user) => [user.id, nameOf(user)]));
  const ids = new Set(rows.flatMap((row) => row.cashierId ?? []));
  if (chosen != null) ids.add(chosen);
  return [...ids]
    .map((id) => ({ id, name: names.get(id) ?? null }))
    .sort((a, b) => {
      if (a.name != null && b.name != null) return COLLATOR.compare(a.name, b.name);
      return Number(a.name == null) - Number(b.name == null);
    });
}

export interface RiwayatSummary {
  count: number;
  branches: number;
  /** What customers paid, after discounts. */
  revenue: number;
  discount: number;
}

export function summarizeTransactions(rows: readonly RiwayatRow[]): RiwayatSummary {
  return {
    count: rows.length,
    branches: new Set(rows.map((row) => row.storeNbr)).size,
    revenue: rows.reduce((sum, row) => sum + row.total, 0),
    discount: rows.reduce((sum, row) => sum + row.discount, 0),
  };
}

/** No sale that day, nothing left after search or filters, or an empty tab. */
export type RiwayatEmptyKind = "day" | "filter" | "tab";

export function riwayatEmptyKind(
  rows: readonly RiwayatRow[],
  filter: RiwayatFilter,
  shown: number,
): RiwayatEmptyKind | null {
  if (shown > 0) return null;
  if (rows.length === 0) return "day";
  return isNarrowed(filter) ? "filter" : "tab";
}
