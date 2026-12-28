/**
 * Rules of the Cabang page (SPEC 4.5, board "Cabang"), without React.
 * The branch number is fixed once the branch exists: stock, sales, shifts,
 * and staff all point at it.
 */
import type {
  BranchCreateRequest,
  BranchHistoryItem,
  BranchListItem,
  BranchUpdateRequest,
} from "@/app/lib/branch-client";

type Lang = "ID" | "EN";

export const CABANG_LIMITS = { code: 50, name: 150, phone: 50 } as const;

/* ---------------------------------------------------------------------------
 * List
 * -------------------------------------------------------------------------*/

export const CABANG_TABS = ["all", "active", "inactive"] as const;
export type CabangTab = (typeof CABANG_TABS)[number];

export interface CabangFilter {
  tab: CabangTab;
  query: string;
}

export const DEFAULT_CABANG_FILTER: CabangFilter = { tab: "all", query: "" };

export function sortBranches(rows: readonly BranchListItem[]): BranchListItem[] {
  return [...rows].sort((a, b) => a.store_nbr - b.store_nbr);
}

const inTab = (row: BranchListItem, tab: CabangTab) => tab === "all" || row.is_active === (tab === "active");

export function tabCounts(rows: readonly BranchListItem[]): Record<CabangTab, number> {
  const active = rows.filter((row) => row.is_active).length;
  return { all: rows.length, active, inactive: rows.length - active };
}

export function filterBranches(rows: readonly BranchListItem[], filter: CabangFilter): BranchListItem[] {
  const query = filter.query.trim().toLowerCase();
  return rows.filter(
    (row) =>
      inTab(row, filter.tab) &&
      (query === "" || [row.name, row.branch_code, row.address].some((text) => text.toLowerCase().includes(query))),
  );
}

export interface CabangSummary {
  active: number;
  inactive: number;
  /** null when the server did not send the counts. */
  staff: number | null;
}

export function summarize(rows: readonly BranchListItem[]): CabangSummary {
  const { active, inactive } = tabCounts(rows);
  const known = rows.every((row) => row.active_user_count != null);
  return { active, inactive, staff: known ? rows.reduce((sum, row) => sum + (row.active_user_count ?? 0), 0) : null };
}

export type CabangEmptyKind = "store" | "filter" | "tab";

export function cabangEmptyKind(
  rows: readonly BranchListItem[],
  filter: CabangFilter,
  shown: number,
): CabangEmptyKind | null {
  if (rows.length === 0) return "store";
  if (shown > 0) return null;
  return filter.query.trim() ? "filter" : "tab";
}

/* ---------------------------------------------------------------------------
 * Text of values
 * -------------------------------------------------------------------------*/

/** "20:30:00" → "20.30" (ID) or "20:30" (EN). */
function clockText(value: string, lang: Lang): string {
  const short = value.slice(0, 5);
  return lang === "ID" ? short.replace(":", ".") : short;
}

export function hoursText(opening: string | null, closing: string | null, lang: Lang): string | null {
  return opening && closing ? `${clockText(opening, lang)}–${clockText(closing, lang)}` : null;
}

/** "2 Des 2026", WIB. */
export function dayText(iso: string, lang: Lang): string {
  // A server time without a zone is UTC.
  const date = new Date(/(?:Z|[+-]\d{2}:?\d{2})$/.test(iso) ? iso : `${iso}Z`);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(lang === "ID" ? "id-ID" : "en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  }).format(date);
}

/* ---------------------------------------------------------------------------
 * Form
 * -------------------------------------------------------------------------*/

export interface CabangForm {
  storeNbr: string;
  code: string;
  name: string;
  address: string;
  phone: string;
  email: string;
  /** "08:00", or empty. */
  opening: string;
  closing: string;
  /** Number of the AI reference store; empty = none. */
  mlStore: string;
}

export function emptyForm(rows: readonly BranchListItem[]): CabangForm {
  const highest = rows.reduce((max, row) => Math.max(max, row.store_nbr), 0);
  return {
    storeNbr: String(highest + 1),
    code: "",
    name: "",
    address: "",
    phone: "",
    email: "",
    opening: "",
    closing: "",
    mlStore: "",
  };
}

export function formOf(branch: BranchListItem): CabangForm {
  return {
    storeNbr: String(branch.store_nbr),
    code: branch.branch_code,
    name: branch.name,
    address: branch.address,
    phone: branch.phone ?? "",
    email: branch.email ?? "",
    opening: branch.opening_time?.slice(0, 5) ?? "",
    closing: branch.closing_time?.slice(0, 5) ?? "",
    mlStore: branch.ml_store_nbr == null ? "" : String(branch.ml_store_nbr),
  };
}

export type CabangFormError = "required" | "invalid" | "pair" | "same";
export type CabangFormErrors = Partial<
  Record<"storeNbr" | "code" | "name" | "address" | "phone" | "hours" | "email", CabangFormError>
>;

export function formErrors(form: CabangForm): CabangFormErrors {
  const errors: CabangFormErrors = {};
  if (!/^[1-9]\d{0,8}$/.test(form.storeNbr.trim())) errors.storeNbr = "invalid";
  for (const field of ["code", "name", "address"] as const) {
    if (!form[field].trim()) errors[field] = "required";
  }
  const phone = form.phone.trim();
  const digits = phone.replace(/\D/g, "").length;
  if (phone && (!/^[0-9 ()+-]+$/.test(phone) || digits < 8 || digits > 15)) errors.phone = "invalid";
  if (Boolean(form.opening) !== Boolean(form.closing)) errors.hours = "pair";
  else if (form.opening && form.opening === form.closing) errors.hours = "same";
  if (form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) errors.email = "invalid";
  return errors;
}

const orNull = (text: string) => text.trim() || null;

function fieldsOf(form: CabangForm) {
  return {
    ml_store_nbr: form.mlStore ? Number(form.mlStore) : null,
    branch_code: form.code.trim(),
    name: form.name.trim(),
    address: form.address.trim(),
    phone: orNull(form.phone),
    email: orNull(form.email),
    opening_time: orNull(form.opening),
    closing_time: orNull(form.closing),
  };
}

export function createRequest(form: CabangForm): BranchCreateRequest {
  return { store_nbr: Number(form.storeNbr), ...fieldsOf(form) };
}

/** Only the changed fields; the branch number is never sent. */
export function updateRequest(form: CabangForm, branch: BranchListItem): BranchUpdateRequest {
  const before = fieldsOf(formOf(branch));
  const after = fieldsOf(form);
  const changed = Object.entries(after).filter(([key, value]) => value !== before[key as keyof typeof before]);
  return Object.fromEntries(changed) as BranchUpdateRequest;
}

/* ---------------------------------------------------------------------------
 * Change history
 * -------------------------------------------------------------------------*/

export const HISTORY_FIELDS = [
  "branch_code",
  "name",
  "address",
  "phone",
  "email",
  "opening_time",
  "closing_time",
  "ml_store_nbr",
] as const;
export type HistoryField = (typeof HISTORY_FIELDS)[number];

export interface HistoryLine {
  key: string;
  kind: "created" | "deactivated" | "reactivated" | "change";
  field: HistoryField | null;
  /** null = the value was empty. */
  from: string | null;
  to: string | null;
  actor: string | null;
  timestamp: string;
}

const KIND_BY_EVENT: Record<string, HistoryLine["kind"]> = {
  BRANCH_CREATED: "created",
  BRANCH_DEACTIVATED: "deactivated",
  BRANCH_REACTIVATED: "reactivated",
};

function valueText(field: HistoryField, value: unknown, lang: Lang): string | null {
  if (value == null || value === "") return null;
  if (field === "opening_time" || field === "closing_time") return clockText(String(value), lang);
  if (field === "ml_store_nbr") return `#${value}`;
  return String(value);
}

/** Newest first, as the server sends it; one line per changed field. */
export function historyLines(items: readonly BranchHistoryItem[], lang: Lang): HistoryLine[] {
  return items.flatMap((item): HistoryLine[] => {
    const base = { actor: item.actor_name, timestamp: item.timestamp };
    const kind = KIND_BY_EVENT[item.event_type];
    if (kind) return [{ key: item.id, kind, field: null, from: null, to: null, ...base }];
    return HISTORY_FIELDS.flatMap((field) => {
      const change = item.changes.find((entry) => entry.field === field);
      if (!change) return [];
      return [
        {
          key: `${item.id}-${field}`,
          kind: "change" as const,
          field,
          from: valueText(field, change.old, lang),
          to: valueText(field, change.new, lang),
          ...base,
        },
      ];
    });
  });
}

/* ---------------------------------------------------------------------------
 * Refusals of the server
 * -------------------------------------------------------------------------*/

export type CabangErrorCode =
  | "number_taken"
  | "code_taken"
  | "too_many"
  | "too_much_stock"
  | "has_staff"
  | "ml_store_gone"
  | "not_found"
  | "forbidden"
  | "session"
  | "invalid_input"
  | "network"
  | "server";

const CODE_BY_DETAIL: Record<string, CabangErrorCode> = {
  BRANCH_STORE_NBR_EXISTS: "number_taken",
  BRANCH_CODE_EXISTS: "code_taken",
  TOO_MANY_BRANCHES: "too_many",
  TOO_MANY_STOCK_ROWS: "too_much_stock",
  BRANCH_HAS_ACTIVE_USERS: "has_staff",
  ML_STORE_NOT_FOUND: "ml_store_gone",
};

export function classifyBranchError({ status, detail }: { status: number; detail: unknown }): CabangErrorCode {
  const code = detail && typeof detail === "object" ? (detail as { code?: unknown }).code : null;
  const known = typeof code === "string" ? CODE_BY_DETAIL[code] : undefined;
  if (known) return known;
  if (status === 0 || status === 503 || status === 504) return "network";
  if (status === 401) return "session";
  if (status === 403) return "forbidden";
  if (status === 404) return "not_found";
  if (status === 422 || status === 400) return "invalid_input";
  return "server";
}
