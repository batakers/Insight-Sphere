/**
 * Auth Client — Phase 0.3.
 *
 * Thin wrapper untuk memanggil Next.js API auth proxy routes dari client
 * (AuthContext, PortalTemplate login form, etc). Abstraksi tipis di atas
 * fetch — TIDAK pakai `api` instance dari api.ts karena:
 *   1. baseURL api.ts = /api/backend, sementara auth routes di /api/auth
 *   2. Error handling auth sedikit berbeda (2FA challenge bukan error)
 *   3. Menghindari recursive event emission saat cookie invalid.
 */

import { ApiError } from "./api";
import type { DemoRole } from "./demo-account";
import { errorDetailMessage } from "./error-detail";
import type { UserRole as BackendRole } from "@/app/domain/constants";
export type { UserRole as BackendRole } from "@/app/domain/constants";

// ============================================================
// Types (mirror backend UserResponse + request shapes)
// ============================================================

export interface BackendUser {
  id: string;
  username: string;
  full_name: string | null;
  role: BackendRole;
  store_nbr: number | null;
  email: string | null;
  phone: string | null;
  position: string | null;
  avatar_url: string | null;
  is_active: boolean;
  two_factor_enabled: boolean;
  /** Only in `GET /auth/me`: a demo account, which can't change its own details (SPEC 4.14). */
  is_demo?: boolean;
  /** Only in `GET /auth/me`: what must be fixed first; until then every other endpoint answers 403. */
  secure_steps?: SecureStep[];
  /** Only in `GET /auth/me`: the PIN for approvals at the till; null for a role that cannot approve. */
  approval_pin?: "set" | "missing" | null;
}

/** A PIN that no longer follows the rules, or an admin without 2FA (SPEC 4.12). */
export type SecureStep = "pin" | "2fa";

export interface LoginRequest {
  username: string;
  pin: string;
}

export interface UpdateMeRequest {
  full_name?: string | null;
  email?: string | null;
  phone?: string | null;
  position?: string | null;
  avatar_url?: string | null;
  /** Needed when the email changes (security review R9); never stored. */
  current_pin?: string;
  /** 6-digit or backup code, when 2FA is on and the email changes. */
  code?: string;
}

export interface LoginSuccess {
  /**
   * Null when the session cookie is set but the profile could not be fetched
   * yet; the browser then loads `/api/auth/me` itself (R3).
   */
  user: BackendUser | null;
}

export interface LoginChallenge {
  requires_2fa: true;
  challenge_token: string;
  message?: string;
}

export type LoginResponse = LoginSuccess | LoginChallenge;

// ============================================================
// Helpers
// ============================================================

async function requestJson<T>(
  method: "GET" | "POST" | "PATCH" | "DELETE",
  path: string,
  body?: unknown
): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  const init: RequestInit = {
    method,
    headers,
    credentials: "include",
  };

  // Hanya verb mutasi yang attach body + Content-Type.
  if (method !== "GET" && body !== undefined) {
    headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(body);
  }

  // GET/PATCH/DELETE harus selalu fresh — POST tidak butuh override karena
  // browser memang tidak men-cache POST secara default.
  if (method !== "POST") {
    init.cache = "no-store";
  }

  const resp = await fetch(path, init);
  const data = await resp.json().catch(() => ({}));

  if (!resp.ok) {
    // A 422 `detail` is a list of field errors; show its first message, not "[object Object]".
    throw new ApiError(resp.status, errorDetailMessage(data.detail, `Request failed: ${resp.status}`), data);
  }

  return data as T;
}

async function postJson<T>(path: string, body?: unknown): Promise<T> {
  return requestJson<T>("POST", path, body);
}

async function getJson<T>(path: string): Promise<T> {
  return requestJson<T>("GET", path);
}

async function patchJson<T>(path: string, body: unknown): Promise<T> {
  return requestJson<T>("PATCH", path, body);
}

async function deleteJson<T>(path: string): Promise<T> {
  return requestJson<T>("DELETE", path);
}

// ============================================================
// Public API
// ============================================================

/**
 * Login step 1 — username + PIN.
 * Return:
 *   - `{ user }` kalau 2FA disabled (sukses penuh)
 *   - `{ requires_2fa, challenge_token }` kalau 2FA enabled (lanjut step 2)
 *   - throw ApiError kalau credential invalid
 */
export function login(credentials: LoginRequest): Promise<LoginResponse> {
  return postJson<LoginResponse>("/api/auth/login", credentials);
}

/** Sign in as a demo account, without a PIN (SPEC 4.14). */
export function loginDemo(role: DemoRole): Promise<LoginSuccess> {
  return postJson<LoginSuccess>("/api/auth/demo-login", { role });
}

/**
 * Login step 2 (R3) — tukar challenge_token + kode 2FA (6 angka authenticator
 * atau 8 karakter kode cadangan) dengan sesi. Sukses = cookie terpasang dan
 * `{ user }`; throw ApiError kalau kode salah (401) atau challenge kedaluwarsa.
 */
export function verifyTwoFactorLogin(payload: {
  challenge_token: string;
  code: string;
}): Promise<LoginSuccess> {
  return postJson<LoginSuccess>("/api/auth/login/verify-2fa", payload);
}

// ---- Lupa PIN dan Atur PIN baru (R3, publik) ----

/**
 * Minta tautan atur PIN baru ke email. Jawabannya selalu sama, terdaftar
 * atau tidak.
 */
export function requestPinReset(payload: { email: string }): Promise<{ message: string }> {
  return postJson<{ message: string }>("/api/auth/forgot-password", payload);
}

/** Simpan PIN baru dari tautan email (token sekali pakai, berlaku 1 jam). */
export function resetPin(token: string, payload: { new_pin: string }): Promise<{ message: string }> {
  return postJson<{ message: string }>(
    `/api/auth/reset-password/${encodeURIComponent(token)}`,
    payload
  );
}

// ---- Terima undangan (R3, publik) ----

export interface InvitePreview {
  role: BackendRole;
  full_name: string | null;
  email: string | null;
  store_nbr: number | null;
  /** Nama cabang dari `branches`; null kalau undangan tanpa cabang. */
  branch_name: string | null;
  expires_at: string;
  inviter_name: string;
}

export function fetchInvitePreview(token: string): Promise<InvitePreview> {
  return getJson<InvitePreview>(`/api/auth/invite-preview/${encodeURIComponent(token)}`);
}

export function acceptInvite(
  token: string,
  payload: { username: string; pin: string }
): Promise<BackendUser> {
  return postJson<BackendUser>(`/api/auth/accept-invite/${encodeURIComponent(token)}`, payload);
}

/**
 * Logout — akhiri sesi di server dan hapus cookie httpOnly-nya.
 */
export function logout(): Promise<{ success: true }> {
  return postJson<{ success: true }>("/api/auth/logout");
}

/**
 * Fetch current user profile. 401 = not authenticated / cookie invalid.
 */
export function fetchMe(): Promise<BackendUser> {
  return getJson<BackendUser>("/api/auth/me");
}

export function updateMe(payload: UpdateMeRequest): Promise<BackendUser> {
  return patchJson<BackendUser>("/api/auth/me", payload);
}

// ---- Types ----

export interface TwoFactorSetupInitResponse {
  secret: string;
  otpauth_uri: string;
  qr_code_base64: string;
  issuer: string;
  account_name: string;
  /** Signed 10-minute token holding this key; /verify only accepts the key from it. */
  setup_token: string;
}

export interface TwoFactorEnableResponse {
  message: string;
  backup_codes: string[];
}

export interface LoginActivityItem {
  id: string;
  username_attempted: string;
  ip_address: string | null;
  user_agent: string | null;
  status: "SUCCESS" | "FAILED";
  failure_reason: string | null;
  timestamp: string;
}

export interface BackendUserListItem extends BackendUser {
  created_at?: string;
  /** Only in `GET /auth/users`: last successful sign-in, null when there was none. */
  last_login_at?: string | null;
  /** Only in `GET /auth/users`: too many wrong PINs, at sign-in or for approvals at the till. */
  login_locked?: boolean;
  /** Only in `GET /auth/users`: no PIN yet that fits the role. */
  must_change_pin?: boolean;
  /** Only in the answer that made a cashier or stock manager owner or admin: the old PIN stopped working. */
  pin_link?: PinResetLink | null;
}

// ---- 2FA ----

export function twoFaSetupInit(): Promise<TwoFactorSetupInitResponse> {
  return postJson<TwoFactorSetupInitResponse>("/api/auth/2fa/setup/init");
}

export function twoFaSetupVerify(payload: {
  setup_token: string;
  code: string;
  pin: string;
}): Promise<TwoFactorEnableResponse> {
  return postJson<TwoFactorEnableResponse>("/api/auth/2fa/setup/verify", payload);
}

export function twoFaDisable(payload: {
  pin: string;
  code: string;
}): Promise<{ message: string }> {
  return postJson<{ message: string }>("/api/auth/2fa/disable", payload);
}

// ---- PIN / Password ----

/** The PIN a supervisor types at the till (SPEC 4.1), confirmed with the sign-in PIN. */
export function setApprovalPin(payload: {
  new_pin: string;
  current_pin: string;
  code?: string;
}): Promise<{ message: string }> {
  return postJson<{ message: string }>("/api/auth/approval-pin", payload);
}

export function changePin(payload: {
  current_pin: string;
  /** With 2FA on: the code from the app, or a backup code. */
  code?: string;
  new_pin: string;
}): Promise<{ message: string }> {
  return postJson<{ message: string }>("/api/auth/change-password", payload);
}

// ---- Login History ----

/** `failed: false` lists sign-ins and right PINs without a code; `true` lists the rest. */
export function fetchLoginHistory(limit: number, failed: boolean): Promise<LoginActivityItem[]> {
  return getJson<LoginActivityItem[]>(`/api/auth/login-history?limit=${limit}&failed=${failed}`);
}

// ---- User CRUD (admin/owner) ----

export interface UserUpdateRequest {
  full_name?: string | null;
  role?: string | null;
  store_nbr?: number | null;
  email?: string | null;
  phone?: string | null;
  position?: string | null;
  avatar_url?: string | null;
  is_active?: boolean;
  /** Your own PIN (and 2FA code), when someone becomes owner or admin. */
  current_pin?: string;
  code?: string;
}

export interface InviteUserRequest {
  /** null: the invite is only its link. */
  email: string | null;
  role: string;
  store_nbr?: number | null;
  full_name?: string | null;
  /** Your own PIN (and 2FA code), for an owner or admin invite. */
  current_pin?: string;
  code?: string;
}

export function updateUser(
  userId: string,
  payload: UserUpdateRequest
): Promise<BackendUserListItem> {
  return patchJson<BackendUserListItem>(`/api/auth/users/${userId}`, payload);
}

export function deleteUser(userId: string): Promise<BackendUserListItem> {
  return deleteJson<BackendUserListItem>(`/api/auth/users/${userId}`);
}

/**
 * Clear the failed sign-in count of one account (admin/owner), e.g. after
 * someone locked it for 15 minutes with 10 wrong PINs. Audited as
 * `LOGIN_UNLOCK` on the server.
 */
export function unlockUserLogin(userId: string): Promise<{ message: string }> {
  return postJson<{ message: string }>(`/api/auth/users/${encodeURIComponent(userId)}/unlock-login`);
}

/** `queued` means handed to the mail server, not that it arrived. */
export type InviteEmailStatus = "none" | "not_configured" | "queued";

/** One waiting invite (backend `InviteRead`), with the link to send. */
export interface PendingInvite {
  id: string;
  email: string | null;
  email_status: InviteEmailStatus;
  /** null in the list for an owner or admin invite: `fetchInviteLink` asks for the PIN. */
  link: string | null;
  role: BackendUser["role"];
  store_nbr: number | null;
  full_name: string | null;
  inviter_name: string | null;
  accepted: boolean;
  expires_at: string;
  created_at: string;
}

export function inviteUser(payload: InviteUserRequest): Promise<PendingInvite> {
  return postJson<PendingInvite>("/api/auth/invite-user", payload);
}

/** Invites that are neither accepted nor expired, newest first. */
export function fetchInvitations(limit: number): Promise<PendingInvite[]> {
  return getJson<PendingInvite[]>(`/api/auth/invitations?limit=${limit}`);
}

/** The PIN, plus a code when 2FA is on, before anything about an owner or admin account. */
export interface PinConfirmation {
  current_pin: string;
  code?: string;
}

export function fetchInviteLink(inviteId: string, confirmation: PinConfirmation): Promise<{ link: string }> {
  return postJson<{ link: string }>(`/api/auth/invitations/${encodeURIComponent(inviteId)}/link`, confirmation);
}

export async function revokeInvitation(inviteId: string): Promise<void> {
  await deleteJson<unknown>(`/api/auth/invitations/${encodeURIComponent(inviteId)}`);
}

export interface PinResetLink {
  link: string;
  expires_at: string;
}

/**
 * A one-time link where a store employee without email sets a new PIN
 * (admin/owner). Audited as `PIN_RESET_LINK` on the server.
 */
export function createPinResetLink(userId: string, confirmation?: PinConfirmation): Promise<PinResetLink> {
  return postJson<PinResetLink>(`/api/auth/users/${encodeURIComponent(userId)}/reset-pin-link`, confirmation);
}

// ---- User List (admin/owner) ----

export interface UserListParams {
  is_active?: boolean;
  role?: string;
  search?: string;
  skip?: number;
  limit?: number;
}

export function fetchUsers(params: UserListParams = {}): Promise<BackendUserListItem[]> {
  const qs = new URLSearchParams();
  if (params.is_active !== undefined) qs.set("is_active", String(params.is_active));
  if (params.role) qs.set("role", params.role);
  if (params.search) qs.set("search", params.search);
  if (params.skip !== undefined) qs.set("skip", String(params.skip));
  if (params.limit !== undefined) qs.set("limit", String(params.limit));
  const url = `/api/auth/users${qs.toString() ? `?${qs}` : ""}`;
  return getJson<BackendUserListItem[]>(url);
}

/**
 * Helper: cek apakah LoginResponse adalah 2FA challenge.
 */
export function isChallenge(resp: LoginResponse): resp is LoginChallenge {
  return "requires_2fa" in resp && resp.requires_2fa === true;
}

// ---- Mirror Mode ----

export interface MirrorSession {
  id: string;
  actor_user_id: string;
  actor_role: BackendRole;
  target_role: BackendRole;
  started_at: string;
  expires_at: string;
}

export function fetchMirrorSession(): Promise<MirrorSession | null> {
  return getJson<MirrorSession | null>("/api/auth/mirror");
}

export function startMirrorSession(target_role: BackendRole): Promise<MirrorSession> {
  return postJson<MirrorSession>("/api/auth/mirror", { target_role });
}

export function stopMirrorSession(): Promise<void> {
  return deleteJson<void>("/api/auth/mirror");
}

/**
 * Status and backend `detail` of a failed auth call, for the R3 error maps in
 * `sign-in.ts`. A request that never reached our server (offline, DNS) is
 * status 0.
 */
export function describeAuthError(err: unknown): { status: number; detail: unknown } {
  if (err instanceof ApiError) {
    return { status: err.status, detail: err.raw?.detail };
  }
  return { status: 0, detail: undefined };
}
