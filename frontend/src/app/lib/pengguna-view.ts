/**
 * Pengguna view rules (Ritma, SPEC 7 Tahap 2 "Manajemen Pengguna")
 * ================================================================
 * Pure functions that turn `GET /auth/users`, the waiting invites, and the
 * branch list into what the Pengguna page shows: rows, branch names, tab counts, search and
 * filters, pages, the summary line, the pages a role can open, which actions
 * a row allows, the edit form, and the server errors. Components only format
 * and lay out; the rules live here and are tested in
 * `tests/ui/pengguna-view.test.mjs` against a fixed payload.
 *
 * No value imports (types only), so `node --test` can load this file.
 */
import type { UserRole } from "@/app/domain/constants";
import type {
  BackendUserListItem,
  InviteEmailStatus,
  InviteUserRequest,
  PendingInvite,
  UserUpdateRequest,
} from "./auth-client";
import type { BranchResponse } from "./branch-client";

export const PENGGUNA_RULES = {
  /** Rows per page, as on the board ("1–8 dari 41"). */
  pageSize: 8,
  /**
   * One request for the whole list: a store has tens of accounts, and
   * `GET /auth/users` accepts at most 500. Filters and pages run in the browser.
   */
  fetchLimit: 500,
} as const;

/** Same as `ROLE_SETS.adminOwner` in `domain/constants` (pinned by the test). */
export const ALL_BRANCH_ROLES: readonly UserRole[] = ["admin", "owner"];

/** Same order as `USER_ROLE_VALUES` (pinned by the test): rows and the Peran options. */
export const ROLE_ORDER: readonly UserRole[] = ["admin", "owner", "inventory_manager", "cashier"];

/** Same limits as the Profil form (`profil-view.ts`) and the backend columns. */
export const NAME_MAX_LENGTH = 100;
export const PHONE_MAX_LENGTH = 20;

/** One collator for every name comparison. */
const COLLATOR = new Intl.Collator("id", { sensitivity: "base" });

/** Cashiers and stock managers work in one branch; admin and owner see all. */
export function needsBranch(role: string): boolean {
  return !(ALL_BRANCH_ROLES as readonly string[]).includes(role);
}

/* ---------------------------------------------------------------------------
 * Branch names
 * -------------------------------------------------------------------------*/

export type BranchNames = ReadonlyMap<number, string>;

/** store_nbr → name, inactive branches included (accounts can still point at them). */
export function branchNameMap(branches: readonly Pick<BranchResponse, "store_nbr" | "name">[]): Map<number, string> {
  return new Map(branches.map((branch) => [branch.store_nbr, branch.name]));
}

export type BranchCell =
  /** Admin and owner: "Semua cabang". */
  | { kind: "all" }
  /** name is null when the branch list has no such number (or did not load). */
  | { kind: "branch"; storeNbr: number; name: string | null }
  /** A cashier or stock manager without a branch (older data). */
  | { kind: "unset" };

export function branchCell(user: { role: string; store_nbr: number | null }, names: BranchNames): BranchCell {
  if (!needsBranch(user.role)) return { kind: "all" };
  if (user.store_nbr == null) return { kind: "unset" };
  return { kind: "branch", storeNbr: user.store_nbr, name: names.get(user.store_nbr) ?? null };
}

/* ---------------------------------------------------------------------------
 * Rows
 * -------------------------------------------------------------------------*/

export interface UserRow {
  kind: "user";
  id: string;
  username: string;
  /** Full name, trimmed; the username when there is none. */
  name: string;
  hasFullName: boolean;
  /** First letter for the avatar circle. */
  initial: string;
  role: UserRole;
  storeNbr: number | null;
  branch: BranchCell;
  email: string | null;
  phone: string | null;
  active: boolean;
  twoFactor: boolean;
  /** Last successful sign-in (ISO), null when there was none. */
  lastLoginAt: string | null;
  /** Too many wrong PINs: the server refuses sign-in, or approvals at the till, for now. */
  locked: boolean;
  /** No PIN yet that fits the role, e.g. just made owner. */
  needsPin: boolean;
  /** Lowercased once, so search does not lowercase per keystroke. */
  searchName: string;
  searchUsername: string;
}

/** A waiting invite: no account yet, so no username, 2FA, or sign-in. */
export interface InviteRow {
  kind: "invite";
  id: string;
  /** Full name; the email when the invite has no name. */
  name: string;
  hasFullName: boolean;
  initial: string;
  role: UserRole;
  storeNbr: number | null;
  branch: BranchCell;
  email: string | null;
  emailStatus: InviteEmailStatus;
  /** null for an owner or admin invite: its link is shown once, or after the PIN. */
  link: string | null;
  inviterName: string | null;
  createdAt: string;
  expiresAt: string;
  searchName: string;
  searchUsername: string;
}

export type PenggunaRow = UserRow | InviteRow;

function blankToNull(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

const ROLE_RANK = new Map<string, number>(ROLE_ORDER.map((role, index) => [role, index]));

/** Active first, then admin, owner, stock manager, cashier, then the name (as on the board). */
function byStatusRoleName(a: UserRow, b: UserRow): number {
  return (
    Number(b.active) - Number(a.active) ||
    (ROLE_RANK.get(a.role) ?? ROLE_ORDER.length) - (ROLE_RANK.get(b.role) ?? ROLE_ORDER.length) ||
    COLLATOR.compare(a.name, b.name)
  );
}

export function buildUserRows(users: readonly BackendUserListItem[], names: BranchNames): UserRow[] {
  return users
    .map<UserRow>((user) => {
      const fullName = blankToNull(user.full_name);
      const name = fullName ?? user.username;
      return {
        kind: "user",
        id: user.id,
        username: user.username,
        name,
        hasFullName: fullName != null,
        initial: name.charAt(0).toLocaleUpperCase("id"),
        role: user.role,
        storeNbr: user.store_nbr,
        branch: branchCell(user, names),
        email: blankToNull(user.email),
        phone: blankToNull(user.phone),
        active: user.is_active,
        twoFactor: user.two_factor_enabled,
        lastLoginAt: user.last_login_at ?? null,
        locked: user.login_locked ?? false,
        needsPin: user.must_change_pin ?? false,
        searchName: name.toLocaleLowerCase("id"),
        searchUsername: user.username.toLocaleLowerCase("id"),
      };
    })
    .sort(byStatusRoleName);
}

/** Waiting invites in the order of the server: newest first. */
export function buildInviteRows(invites: readonly PendingInvite[], names: BranchNames): InviteRow[] {
  return invites.map<InviteRow>((invite) => {
    const fullName = blankToNull(invite.full_name);
    const email = blankToNull(invite.email);
    const name = fullName ?? email ?? "";
    return {
      kind: "invite",
      id: invite.id,
      name,
      hasFullName: fullName != null,
      initial: name.charAt(0).toLocaleUpperCase("id"),
      role: invite.role,
      storeNbr: invite.store_nbr,
      branch: branchCell(invite, names),
      email,
      emailStatus: invite.email_status,
      link: invite.link,
      inviterName: blankToNull(invite.inviter_name),
      createdAt: invite.created_at,
      expiresAt: invite.expires_at,
      searchName: name.toLocaleLowerCase("id"),
      searchUsername: email?.toLocaleLowerCase("id") ?? "",
    };
  });
}

/** "Semua": active accounts, then waiting invites, then inactive accounts. */
export function mergeRows(users: readonly UserRow[], invites: readonly InviteRow[]): PenggunaRow[] {
  return [...users.filter((row) => row.active), ...invites, ...users.filter((row) => !row.active)];
}

/* ---------------------------------------------------------------------------
 * Tabs, filters, pages
 * -------------------------------------------------------------------------*/

export type PenggunaTab = "all" | "active" | "invited" | "inactive";
export const PENGGUNA_TABS: readonly PenggunaTab[] = ["all", "active", "invited", "inactive"];

export interface PenggunaFilter {
  tab: PenggunaTab;
  query: string;
  /** null = every role. */
  role: UserRole | null;
  /** null = every branch. */
  storeNbr: number | null;
}

export const DEFAULT_PENGGUNA_FILTER: PenggunaFilter = { tab: "all", query: "", role: null, storeNbr: null };

function tabOf(row: PenggunaRow): Exclude<PenggunaTab, "all"> {
  if (row.kind === "invite") return "invited";
  return row.active ? "active" : "inactive";
}

export function tabCounts(rows: readonly PenggunaRow[]): Record<PenggunaTab, number> {
  const counts: Record<PenggunaTab, number> = { all: rows.length, active: 0, invited: 0, inactive: 0 };
  for (const row of rows) counts[tabOf(row)] += 1;
  return counts;
}

function inTab(row: PenggunaRow, tab: PenggunaTab): boolean {
  return tab === "all" || tabOf(row) === tab;
}

/** Trimmed, lowercased, and without a leading "@" (people type "@raka"). */
function needleOf(query: string): string {
  return query.trim().replace(/^@/, "").toLocaleLowerCase("id");
}

export function filterUsers(rows: readonly PenggunaRow[], filter: PenggunaFilter): PenggunaRow[] {
  const needle = needleOf(filter.query);
  return rows.filter(
    (row) =>
      inTab(row, filter.tab) &&
      (filter.role == null || row.role === filter.role) &&
      (filter.storeNbr == null || row.storeNbr === filter.storeNbr) &&
      (!needle || row.searchName.includes(needle) || row.searchUsername.includes(needle)),
  );
}

/** Search, Peran, or Cabang narrows the list (the tab alone is not a filter to clear). */
export function isFiltered(filter: PenggunaFilter): boolean {
  return needleOf(filter.query) !== "" || filter.role != null || filter.storeNbr != null;
}

export interface BranchOption {
  storeNbr: number;
  name: string | null;
}

/** The Cabang filter: every branch an account is assigned to, by number (each option has rows). */
export function branchOptions(rows: readonly PenggunaRow[]): BranchOption[] {
  const seen = new Map<number, BranchOption>();
  for (const row of rows) {
    if (row.branch.kind === "branch" && !seen.has(row.branch.storeNbr)) {
      seen.set(row.branch.storeNbr, { storeNbr: row.branch.storeNbr, name: row.branch.name });
    }
  }
  return [...seen.values()].sort((a, b) => a.storeNbr - b.storeNbr);
}

export interface PageSlice<T> {
  items: T[];
  /** 1-based, clamped to the available pages. */
  page: number;
  pageCount: number;
  /** 1-based position of the first and last row shown; 0 when empty. */
  from: number;
  to: number;
  total: number;
}

export function pageOf<T>(rows: readonly T[], page: number, pageSize: number = PENGGUNA_RULES.pageSize): PageSlice<T> {
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const current = Math.min(Math.max(1, Math.floor(page) || 1), pageCount);
  const start = (current - 1) * pageSize;
  const items = rows.slice(start, start + pageSize);
  return {
    items,
    page: current,
    pageCount,
    from: items.length ? start + 1 : 0,
    to: start + items.length,
    total: rows.length,
  };
}

/** A full answer may have stopped at the limit: the page says so instead of hiding it. */
export function isListTruncated(count: number): boolean {
  return count >= PENGGUNA_RULES.fetchLimit;
}

/* ---------------------------------------------------------------------------
 * Summary line and screen states
 * -------------------------------------------------------------------------*/

export interface PenggunaSummary {
  active: number;
  /** Active stock managers and cashiers; a role without active accounts is left out. */
  roles: { role: UserRole; count: number }[];
  /** Waiting invites; 0 is left out of the line. */
  invites: number;
}

/** "36 akun aktif · 6 manajer stok, 28 kasir · 3 undangan menunggu" (board). */
export function summarize(rows: readonly PenggunaRow[]): PenggunaSummary {
  const active = rows.filter((row) => row.kind === "user" && row.active);
  const roles = ROLE_ORDER.filter(needsBranch)
    .map((role) => ({ role, count: active.filter((row) => row.role === role).length }))
    .filter((part) => part.count > 0);
  return { active: active.length, roles, invites: rows.filter((row) => row.kind === "invite").length };
}

export type PenggunaEmptyKind = "store" | "filter" | "tab";

/** Which empty state to show, or null when there are rows. */
export function penggunaEmptyKind(
  rows: readonly PenggunaRow[],
  filter: PenggunaFilter,
  resultCount: number,
): PenggunaEmptyKind | null {
  if (rows.length === 0) return "store";
  if (resultCount > 0) return null;
  return isFiltered(filter) ? "filter" : "tab";
}

export type PenggunaScreen = "loading" | "error" | "data";

/** With data on screen a failed refresh keeps the old rows (the page adds one note on top). */
export function penggunaScreen(input: { hasData: boolean; isLoading: boolean; isError: boolean }): PenggunaScreen {
  if (input.hasData) return "data";
  if (input.isError) return "error";
  return "loading";
}

/* ---------------------------------------------------------------------------
 * Pages a role can open: the menu built from routes.tsx (nav-menu.ts)
 * -------------------------------------------------------------------------*/

export interface PageRef {
  readonly id: string;
  readonly labelKey: string;
}

/**
 * The menu items of `buildNavMenu(routes, role)`, plus Profil (open to every
 * role, reached outside the groups). The access rule stays in `routes.tsx`.
 */
export function openablePages(
  groups: readonly { readonly items: readonly PageRef[] }[],
  profile: PageRef,
): PageRef[] {
  const pages = groups.flatMap((group) => group.items.map((item) => ({ id: item.id, labelKey: item.labelKey })));
  return pages.some((page) => page.id === profile.id) ? pages : [...pages, { id: profile.id, labelKey: profile.labelKey }];
}

/* ---------------------------------------------------------------------------
 * Actions. The server refuses the same things for the admin's own account.
 * -------------------------------------------------------------------------*/

export interface UserActions {
  isSelf: boolean;
  canEdit: boolean;
  canChangeRole: boolean;
  canDeactivate: boolean;
  canReactivate: boolean;
  /** Only while the account is locked after too many wrong PINs; never your own. */
  canUnlock: boolean;
  /** Same rule as the server: active, no email, and store staff or an account that still needs its first PIN. */
  canResetPin: boolean;
  /** Those with an email use "Lupa PIN" themselves. */
  pinByEmail: boolean;
}

/** `selfId` null (own account not loaded yet): role change and deactivation stay closed. */
export function userActions(
  row: Pick<UserRow, "id" | "active" | "locked" | "role" | "email" | "needsPin">,
  selfId: string | null,
): UserActions {
  const known = selfId != null;
  const isSelf = known && row.id === selfId;
  const getsPinHere = row.active && (needsBranch(row.role) || (row.needsPin && known && !isSelf));
  return {
    isSelf,
    canEdit: true,
    canChangeRole: known && !isSelf,
    canDeactivate: known && !isSelf && row.active,
    canReactivate: !row.active,
    canUnlock: row.active && row.locked && known && !isSelf,
    canResetPin: getsPinHere && row.email == null,
    pinByEmail: getsPinHere && row.email != null,
  };
}

/** Same rule as the server: the role or email of an owner or admin, or making someone one, asks for the PIN. */
export function needsPinToSave(currentRole: string, changes: { role?: string | null; email?: string | null }): boolean {
  return givesFullAccess(changes.role) || (givesFullAccess(currentRole) && ("role" in changes || "email" in changes));
}

/* ---------------------------------------------------------------------------
 * Edit form (PATCH /auth/users/{id})
 * -------------------------------------------------------------------------*/

export interface EditForm {
  fullName: string;
  role: UserRole;
  /** null for admin and owner. */
  storeNbr: number | null;
  email: string;
  phone: string;
}

export function editFormFrom(row: UserRow): EditForm {
  return {
    fullName: row.hasFullName ? row.name : "",
    role: row.role,
    storeNbr: needsBranch(row.role) ? row.storeNbr : null,
    email: row.email ?? "",
    phone: row.phone ?? "",
  };
}

export type EditFieldError = "required" | "too_long" | "invalid";

/** Catches obvious mistakes before sending; the backend has the final word. */
export function editFormErrors(form: EditForm): Partial<Record<keyof EditForm, EditFieldError>> {
  const errors: Partial<Record<keyof EditForm, EditFieldError>> = {};
  const name = form.fullName.trim();
  if (!name) errors.fullName = "required";
  else if (name.length > NAME_MAX_LENGTH) errors.fullName = "too_long";

  if (needsBranch(form.role) && form.storeNbr == null) errors.storeNbr = "required";

  const email = form.email.trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = "invalid";

  const phone = form.phone.trim();
  if (phone) {
    const digits = phone.replace(/[^0-9]/g, "").length;
    const valid = phone.length <= PHONE_MAX_LENGTH && /^[0-9+\-\s]+$/.test(phone) && digits >= 8 && digits <= 15;
    if (!valid) errors.phone = "invalid";
  }
  return errors;
}

/**
 * Only the fields that changed. Becoming admin or owner clears the branch
 * (`store_nbr: null`); a cashier or stock manager sends the chosen branch. The admin's own
 * role is never sent (the server refuses it too). Empty email and phone are
 * sent as null; an email that differs only in capitals is not a change (the
 * server stores it lowercased).
 */
export function editChanges(row: UserRow, form: EditForm, isSelf: boolean): UserUpdateRequest {
  const changes: UserUpdateRequest = {};
  const name = form.fullName.trim();
  if (name !== (row.hasFullName ? row.name : "")) changes.full_name = name;

  const role = isSelf ? row.role : form.role;
  if (role !== row.role) changes.role = role;
  if (needsBranch(role)) {
    if (form.storeNbr !== row.storeNbr) changes.store_nbr = form.storeNbr;
  } else if (role !== row.role && row.storeNbr != null) {
    // Becoming admin or owner: no branch. An unchanged admin keeps whatever is stored.
    changes.store_nbr = null;
  }

  // Your own email changes in Profil, which asks for the PIN.
  const email = isSelf ? row.email : form.email.trim() || null;
  if ((email?.toLowerCase() ?? null) !== (row.email?.toLowerCase() ?? null)) changes.email = email;
  const phone = form.phone.trim() || null;
  if (phone !== row.phone) changes.phone = phone;
  return changes;
}

/** The server asks for your own PIN before someone becomes owner or admin. */
export function givesFullAccess(role: string | null | undefined): boolean {
  return role != null && !needsBranch(role);
}

/* ---------------------------------------------------------------------------
 * Invite form (POST /auth/invite-user)
 * -------------------------------------------------------------------------*/

export type InviteForm = Omit<EditForm, "phone">;

export const EMPTY_INVITE_FORM: InviteForm = { fullName: "", role: "cashier", storeNbr: null, email: "" };

/** Same checks as the edit form; the email may stay empty. */
export function inviteFormErrors(form: InviteForm): Partial<Record<keyof InviteForm, EditFieldError>> {
  return editFormErrors({ ...form, phone: "" });
}

export function inviteRequest(form: InviteForm): InviteUserRequest {
  return {
    full_name: form.fullName.trim(),
    role: form.role,
    store_nbr: needsBranch(form.role) ? form.storeNbr : null,
    email: form.email.trim() || null,
  };
}

export interface EditBranchOption {
  storeNbr: number;
  name: string | null;
  /** The account's own branch that is no longer active (kept so saving does not move it). */
  inactive: boolean;
}

/** Active branches by number, plus the account's current branch when it is inactive or unknown. */
export function editBranchOptions(
  branches: readonly Pick<BranchResponse, "store_nbr" | "name" | "is_active">[],
  current: number | null,
): EditBranchOption[] {
  const options = branches
    .filter((branch) => branch.is_active)
    .map<EditBranchOption>((branch) => ({ storeNbr: branch.store_nbr, name: branch.name, inactive: false }))
    .sort((a, b) => a.storeNbr - b.storeNbr);
  if (current != null && !options.some((option) => option.storeNbr === current)) {
    const known = branches.find((branch) => branch.store_nbr === current);
    options.push({ storeNbr: current, name: known?.name ?? null, inactive: true });
  }
  return options;
}

/* ---------------------------------------------------------------------------
 * Server errors (`describeAuthError`): our own sentences, not backend text.
 * `status` 0 means the request never reached our server.
 * -------------------------------------------------------------------------*/

export const PENGGUNA_ERROR_CODES = [
  "self_role",
  "self_deactivate",
  "branch_required",
  "branch_invalid",
  "email_taken",
  "invite_gone",
  "has_email",
  "inactive",
  "not_staff",
  "wrong_pin",
  "too_many",
  "own_email",
  "invalid_input",
  "not_found",
  "forbidden",
  "session",
  "network",
  "server",
] as const;

export type PenggunaErrorCode = (typeof PENGGUNA_ERROR_CODES)[number];

/** Codes the server sends as `detail.code`. */
const CODE_BY_DETAIL: ReadonlyMap<string, PenggunaErrorCode> = new Map([
  ["CABANG_TIDAK_VALID", "branch_invalid"],
  ["USER_HAS_EMAIL", "has_email"],
  ["USER_INACTIVE", "inactive"],
  ["NOT_STORE_STAFF", "not_staff"],
  ["KONFIRMASI_GAGAL", "wrong_pin"],
  ["GANTI_LEWAT_PROFIL", "own_email"],
]);

export function classifyUserError(failure: { status: number; detail: unknown }): PenggunaErrorCode {
  const { status, detail } = failure;
  const text = typeof detail === "string" ? detail : "";
  const code = detail && typeof detail === "object" ? (detail as { code?: unknown }).code : null;
  const known = typeof code === "string" ? CODE_BY_DETAIL.get(code) : undefined;
  if (known) return known;
  if (/^invite not found|accepted invite/i.test(text)) return "invite_gone";
  if (status === 0 || status === 503 || status === 504) return "network";
  if (status === 401) return "session";
  if (status === 403) return "forbidden";
  if (status === 404) return "not_found";
  if (status === 409) return "email_taken";
  if (status === 422) return "invalid_input";
  if (status === 429) return "too_many";
  if (status === 400) {
    if (/own role/i.test(text)) return "self_role";
    if (/(?:deactivate|delete) your own/i.test(text)) return "self_deactivate";
    if (/requires store_nbr/i.test(text)) return "branch_required";
  }
  return "server";
}
