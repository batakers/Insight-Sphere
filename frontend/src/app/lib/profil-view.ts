/**
 * Ritma Profil rules (R9, SPEC 7 Tahap 1R)
 * ========================================
 * Pure helpers for the Profil page: data diri, Ganti PIN, verifikasi 2
 * langkah, and riwayat masuk. No React, no fetch, and no imports, so
 * `node --test` can load this file directly (tests/ui/r9-profil.test.mjs).
 *
 *   - Riwayat masuk: the 5 newest rows of `GET /auth/login-history`, with the
 *     time in WIB, a device read simply from the user agent ("Chrome ·
 *     Windows"), the IP cut to its first two parts, and the result in words.
 *   - PIN: 4–6 ASCII digits, typed twice, and different from the current PIN
 *     (backend `ChangePasswordRequest`, R9).
 *   - 2FA: the key and setup token from `/auth/2fa/setup/init` and the 10
 *     backup codes from `/auth/2fa/setup/verify` live only in the setup
 *     sheet's reducer state. Step 2 sends the setup token, the code, and the
 *     current PIN (never the key). Closing the sheet drops them; the codes
 *     cannot be closed before the user says they saved them.
 *   - Changing the email asks for the current PIN (and a 2FA code when 2FA is
 *     on) before saving (security review R9).
 *   - Errors are mapped from the HTTP status (and backend text where the
 *     status is shared) to a code with its own i18n message, never shown as
 *     raw backend text. A "saved" state comes only from a server answer.
 */

/* -------------------------------------------------------------------------
 * Riwayat masuk
 * -----------------------------------------------------------------------*/

/** Rows shown on the page (board "Riwayat masuk · 5 terakhir"). */
export const LOGIN_HISTORY_LIMIT = 5;

const BROWSERS: readonly (readonly [RegExp, string])[] = [
  [/\bSamsungBrowser\//, "Samsung Internet"],
  [/\bEdg(?:e|A|iOS)?\//, "Edge"],
  [/\bOPR\/|\bOpera\b/, "Opera"],
  [/\bFxiOS\/|\bFirefox\//, "Firefox"],
  [/\bCriOS\/|\bChrome\//, "Chrome"],
  [/\bVersion\/[\d.]+.*\bSafari\//, "Safari"],
];

/** Order matters: iPhone and iPad say "like Mac OS X", Android says "Linux". */
const SYSTEMS: readonly (readonly [RegExp, string])[] = [
  [/\biPhone\b/, "iPhone"],
  [/\biPad\b/, "iPad"],
  [/\bAndroid\b/, "Android"],
  [/\bCrOS\b/, "ChromeOS"],
  [/\bWindows\b/, "Windows"],
  [/\bMacintosh\b|\bMac OS X\b/, "macOS"],
  [/\bLinux\b/, "Linux"],
];

/**
 * "Chrome · Windows" from a user agent. Only the browser or only the system
 * when the other is unknown; null for anything that is not a browser.
 */
export function describeDevice(userAgent: string | null | undefined): string | null {
  if (typeof userAgent !== "string" || !userAgent.trim()) return null;
  const browser = BROWSERS.find(([pattern]) => pattern.test(userAgent))?.[1] ?? null;
  const system = SYSTEMS.find(([pattern]) => pattern.test(userAgent))?.[1] ?? null;
  const parts = [browser, system].filter((part): part is string => part !== null);
  return parts.length > 0 ? parts.join(" · ") : null;
}

const MASK = "•";

function parseIpv4(ip: string): number[] | null {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
  if (!match) return null;
  const octets = match.slice(1).map(Number);
  return octets.every((octet) => octet <= 255) ? octets : null;
}

/** Eight 16-bit groups, or null when the text is not an IPv6 address. */
function parseIpv6(ip: string): number[] | null {
  const address = ip.split("%", 1)[0];
  const halves = address.split("::");
  if (halves.length > 2) return null;

  const toGroups = (part: string): number[] | null => {
    if (part === "") return [];
    const groups: number[] = [];
    const pieces = part.split(":");
    for (let index = 0; index < pieces.length; index += 1) {
      const piece = pieces[index];
      if (index === pieces.length - 1 && piece.includes(".")) {
        // Dotted IPv4 at the end ("::ffff:103.147.12.9") is two groups.
        const v4 = parseIpv4(piece);
        if (!v4) return null;
        groups.push(v4[0] * 256 + v4[1], v4[2] * 256 + v4[3]);
      } else if (/^[0-9a-f]{1,4}$/i.test(piece)) {
        groups.push(Number.parseInt(piece, 16));
      } else {
        return null;
      }
    }
    return groups;
  };

  const head = toGroups(halves[0]);
  const tail = halves.length === 2 ? toGroups(halves[1]) : [];
  if (!head || !tail) return null;
  if (halves.length === 1) return head.length === 8 ? head : null;
  if (head.length + tail.length > 7) return null;
  return [...head, ...Array<number>(8 - head.length - tail.length).fill(0), ...tail];
}

/**
 * The IP without its last parts: "103.147.•.•" for IPv4 and "2001:db8:•:•"
 * for IPv6 (first two groups). IPv4 written as IPv6 ("::ffff:…") is shown as
 * IPv4. Null for a missing or broken address.
 */
export function maskIp(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  const ip = raw.trim();
  if (!ip) return null;

  const v4 = parseIpv4(ip);
  if (v4) return `${v4[0]}.${v4[1]}.${MASK}.${MASK}`;

  if (!ip.includes(":")) return null;
  const groups = parseIpv6(ip);
  if (!groups) return null;
  const mapped = groups.slice(0, 5).every((group) => group === 0) && groups[5] === 0xffff;
  if (mapped) return `${groups[6] >> 8}.${groups[6] & 0xff}.${MASK}.${MASK}`;
  return `${groups[0].toString(16)}:${groups[1].toString(16)}:${MASK}:${MASK}`;
}

export const HISTORY_RESULTS = [
  "success",
  "wrong_pin",
  "wrong_code",
  "wrong_pin_or_code",
  "awaiting_code",
  "locked",
  "inactive",
  "unknown_user",
  "failed",
] as const;

export type HistoryResult = (typeof HISTORY_RESULTS)[number];

/**
 * Backend `failure_reason` values (identity/router.py) as words. PIN checks
 * inside the app (Ganti PIN, ganti email, 2FA) count toward the sign-in lock
 * and show up here too.
 */
const FAILURE_RESULTS: Readonly<Record<string, HistoryResult>> = {
  invalid_pin: "wrong_pin",
  invalid_2fa_code: "wrong_code",
  awaiting_2fa: "awaiting_code",
  user_inactive: "inactive",
  user_not_found: "unknown_user",
  change_password_invalid_pin: "wrong_pin",
  "2fa_setup_failed": "wrong_pin",
  supervisor_approval_failed: "wrong_pin",
  email_reauth_failed: "wrong_pin_or_code",
  "2fa_disable_failed": "wrong_pin_or_code",
  too_many_attempts: "locked",
};

export function historyResult(status: string, failureReason: string | null | undefined): HistoryResult {
  if (status === "SUCCESS") return "success";
  return (failureReason && FAILURE_RESULTS[failureReason]) || "failed";
}

/**
 * plain: success (normal text). muted: the PIN was right and the code step
 * followed (not a failure). warning: a failed sign-in (amber tag, board).
 */
export function historyResultTone(result: HistoryResult): "plain" | "muted" | "warning" {
  if (result === "success") return "plain";
  if (result === "awaiting_code") return "muted";
  return "warning";
}

/** The backend stores UTC; a time without a zone is read as UTC, not the device zone. */
function parseServerTime(iso: string): Date {
  const hasZone = /(?:[zZ]|[+-]\d{2}:?\d{2})$/.test(iso.trim());
  return new Date(hasZone ? iso : `${iso}Z`);
}

/** "Jum 18 Des 07.52" (ID) or "Fri 18 Dec 07:52" (EN), in WIB. */
export function formatHistoryTime(iso: string, lang: "ID" | "EN"): string {
  const date = parseServerTime(iso);
  if (Number.isNaN(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat(lang === "ID" ? "id-ID" : "en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: "Asia/Jakarta",
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "";
  const separator = lang === "ID" ? "." : ":";
  return `${part("weekday")} ${part("day")} ${part("month")} ${part("hour")}${separator}${part("minute")}`;
}

/** One row of `GET /auth/login-history` (backend `LoginActivityRead`). */
export interface LoginActivityLike {
  id: string;
  ip_address: string | null;
  user_agent: string | null;
  status: string;
  failure_reason: string | null;
  timestamp: string;
}

export interface LoginHistoryRow {
  id: string;
  time: string;
  /** Null: show "Perangkat tidak dikenal". */
  device: string | null;
  /** Null: show "—". */
  ip: string | null;
  result: HistoryResult;
  tone: "plain" | "muted" | "warning";
}

/** The 5 newest entries, newest first, ready to show. */
export function buildLoginHistoryRows(items: readonly LoginActivityLike[], lang: "ID" | "EN"): LoginHistoryRow[] {
  return [...items]
    .sort((a, b) => parseServerTime(b.timestamp).getTime() - parseServerTime(a.timestamp).getTime())
    .slice(0, LOGIN_HISTORY_LIMIT)
    .map((item) => {
      const result = historyResult(item.status, item.failure_reason);
      return {
        id: item.id,
        time: formatHistoryTime(item.timestamp, lang),
        device: describeDevice(item.user_agent),
        ip: maskIp(item.ip_address),
        result,
        tone: historyResultTone(result),
      };
    });
}

/* -------------------------------------------------------------------------
 * PIN
 * -----------------------------------------------------------------------*/

export const PIN_MIN_LENGTH = 4;
export const PIN_MAX_LENGTH = 6;

/** Keep ASCII digits only, at most 6. */
export function sanitizePin(raw: string): string {
  return raw.replace(/[^0-9]/g, "").slice(0, PIN_MAX_LENGTH);
}

export function isValidPin(pin: string): boolean {
  return /^[0-9]{4,6}$/.test(pin);
}

/** The checklist under "Ganti PIN". */
export function changePinChecks(
  current: string,
  next: string,
  confirm: string,
): { current: boolean; length: boolean; match: boolean; differs: boolean } {
  return {
    current: isValidPin(current),
    length: isValidPin(next),
    match: confirm.length > 0 && next === confirm,
    differs: next.length > 0 && next !== current,
  };
}

export function canSubmitChangePin(current: string, next: string, confirm: string): boolean {
  const checks = changePinChecks(current, next, confirm);
  return checks.current && checks.length && checks.match && checks.differs;
}

/* -------------------------------------------------------------------------
 * Verifikasi 2 langkah
 * -----------------------------------------------------------------------*/

export type CodeMode = "totp" | "backup";

export const TOTP_CODE_LENGTH = 6;
/** Backup codes are 8 uppercase hex characters (`secrets.token_hex(4).upper()`). */
export const BACKUP_CODE_LENGTH = 8;

export function sanitizeCode(raw: string, mode: CodeMode): string {
  if (mode === "totp") return raw.replace(/[^0-9]/g, "").slice(0, TOTP_CODE_LENGTH);
  return raw.toUpperCase().replace(/[^0-9A-Z]/g, "").slice(0, BACKUP_CODE_LENGTH);
}

export function isCompleteCode(code: string, mode: CodeMode): boolean {
  return mode === "totp" ? /^[0-9]{6}$/.test(code) : /^[0-9A-Z]{8}$/.test(code);
}

/** "JBSW Y3DP EHPK 3PXP": the key in groups of 4 for typing by hand. */
export function groupSecret(secret: string): string {
  const clean = secret.replace(/\s+/g, "").toUpperCase();
  return clean.match(/.{1,4}/g)?.join(" ") ?? "";
}

/** Turning 2FA off needs the PIN and a full code (app or backup). */
export function canDisableTwoFactor(pin: string, code: string, mode: CodeMode): boolean {
  return isValidPin(pin) && isCompleteCode(code, mode);
}

export type TwoFactorSetupState =
  | { step: "closed" }
  | { step: "loading" }
  | { step: "loadFailed"; error: ProfilErrorCode }
  | { step: "scan"; secret: string; qrCodeBase64: string; setupToken: string }
  | {
      step: "verify";
      secret: string;
      qrCodeBase64: string;
      setupToken: string;
      code: string;
      pin: string;
      submitting: boolean;
      error: ProfilErrorCode | null;
    }
  | { step: "codes"; backupCodes: readonly string[]; saved: boolean };

export type TwoFactorSetupEvent =
  | { type: "opened" }
  | { type: "loaded"; secret: string; qrCodeBase64: string; setupToken: string }
  | { type: "loadFailed"; error: ProfilErrorCode }
  | { type: "next" }
  | { type: "back" }
  | { type: "codeChanged"; code: string }
  | { type: "pinChanged"; pin: string }
  | { type: "submitted" }
  | { type: "rejected"; error: ProfilErrorCode }
  | { type: "enabled"; backupCodes: readonly string[] }
  | { type: "savedToggled" }
  | { type: "closed" };

export const TWO_FACTOR_SETUP_CLOSED: TwoFactorSetupState = Object.freeze({ step: "closed" }) as TwoFactorSetupState;

/**
 * The 3-step activation: 1. scan the QR or type the key, 2. enter the 6-digit
 * code and the current PIN, 3. save the 10 backup codes. Events that do not
 * fit the current step return the same state (a late server answer after
 * closing is ignored). An expired setup token starts over with a new key.
 */
export function twoFactorSetupReducer(state: TwoFactorSetupState, event: TwoFactorSetupEvent): TwoFactorSetupState {
  if (event.type === "closed") {
    // The codes are shown once; they stay until the user says they saved them.
    if (state.step === "codes" && !state.saved) return state;
    return TWO_FACTOR_SETUP_CLOSED;
  }

  switch (state.step) {
    case "closed":
    case "loadFailed":
      return event.type === "opened" ? { step: "loading" } : state;
    case "loading":
      if (event.type === "loaded") {
        return { step: "scan", secret: event.secret, qrCodeBase64: event.qrCodeBase64, setupToken: event.setupToken };
      }
      if (event.type === "loadFailed") return { step: "loadFailed", error: event.error };
      return state;
    case "scan":
      if (event.type !== "next") return state;
      return {
        step: "verify",
        secret: state.secret,
        qrCodeBase64: state.qrCodeBase64,
        setupToken: state.setupToken,
        code: "",
        pin: "",
        submitting: false,
        error: null,
      };
    case "verify":
      switch (event.type) {
        case "back":
          // The PIN is not kept when going back to the QR.
          return state.submitting
            ? state
            : { step: "scan", secret: state.secret, qrCodeBase64: state.qrCodeBase64, setupToken: state.setupToken };
        case "codeChanged":
          return { ...state, code: sanitizeCode(event.code, "totp"), error: null };
        case "pinChanged":
          return { ...state, pin: sanitizePin(event.pin), error: null };
        case "submitted":
          return { ...state, submitting: true, error: null };
        case "rejected":
          // The setup token expired: start over with a new key ("Coba lagi").
          if (event.error === "setup_expired") return { step: "loadFailed", error: event.error };
          return { ...state, submitting: false, error: event.error };
        case "enabled":
          // The key is not needed any more: only the backup codes are kept.
          return { step: "codes", backupCodes: event.backupCodes, saved: false };
        default:
          return state;
      }
    case "codes":
      return event.type === "savedToggled" ? { ...state, saved: !state.saved } : state;
    default:
      return state;
  }
}

/** "Langkah N dari 3". */
export function setupStepNumber(state: TwoFactorSetupState): 1 | 2 | 3 {
  if (state.step === "verify") return 2;
  if (state.step === "codes") return 3;
  return 1;
}

export function canCloseSetup(state: TwoFactorSetupState): boolean {
  return state.step !== "codes" || state.saved;
}

export function canVerifySetup(state: TwoFactorSetupState): boolean {
  return state.step === "verify" && !state.submitting && isCompleteCode(state.code, "totp") && isValidPin(state.pin);
}

/** Text of "Unduh .txt": a title line, then one code per line. */
export function backupCodesText(codes: readonly string[], title: string): string {
  return `${title}\n\n${codes.join("\n")}\n`;
}

export function backupCodesFileName(username: string): string {
  const slug = username
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug ? `ritma-kode-cadangan-${slug}.txt` : "ritma-kode-cadangan.txt";
}

/* -------------------------------------------------------------------------
 * Data diri
 * -----------------------------------------------------------------------*/

/** Same limits as backend `SelfProfileUpdate`. */
export const NAME_MAX_LENGTH = 100;
export const PHONE_MAX_LENGTH = 20;

export interface ProfileForm {
  fullName: string;
  email: string;
  phone: string;
}

export function profileFormFrom(user: {
  full_name: string | null;
  email: string | null;
  phone: string | null;
}): ProfileForm {
  return { fullName: user.full_name ?? "", email: user.email ?? "", phone: user.phone ?? "" };
}

export type ProfileFieldError = "required" | "too_long" | "invalid";

/** Catches obvious mistakes; the backend has the final word (422). */
export function profileFormErrors(
  form: ProfileForm,
  nameLocked = false,
): Partial<Record<keyof ProfileForm, ProfileFieldError>> {
  const errors: Partial<Record<keyof ProfileForm, ProfileFieldError>> = {};
  const name = form.fullName.trim();
  if (nameLocked) {
    // Only an admin or owner fills it in.
  } else if (!name) errors.fullName = "required";
  else if (name.length > NAME_MAX_LENGTH) errors.fullName = "too_long";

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

export interface ProfileChanges {
  full_name?: string;
  email?: string | null;
  phone?: string | null;
}

/** What `PATCH /auth/me` receives: the changes, plus the confirmation when the email changes. */
export interface ProfileSaveRequest extends ProfileChanges {
  current_pin?: string;
  code?: string;
}

/**
 * Changing (or clearing) the email needs the current PIN first: a stolen
 * session could otherwise set its own address and use Lupa PIN (security
 * review R9). Name and phone do not.
 */
export function needsReauth(changes: ProfileChanges): boolean {
  return "email" in changes;
}

/** The email confirmation sheet: the PIN, plus a 6-digit or backup code when 2FA is on. */
export function canConfirmReauth(pin: string, code: string, twoFactorEnabled: boolean): boolean {
  if (!isValidPin(pin)) return false;
  return !twoFactorEnabled || isCompleteCode(code, "totp") || isCompleteCode(code, "backup");
}

/** Only the fields that changed (PATCH). Empty email and phone are sent as null. */
export function profileChanges(original: ProfileForm, form: ProfileForm): ProfileChanges {
  const changes: ProfileChanges = {};
  const name = form.fullName.trim();
  if (name !== original.fullName.trim()) changes.full_name = name;
  const email = form.email.trim() || null;
  if (email !== (original.email.trim() || null)) changes.email = email;
  const phone = form.phone.trim() || null;
  if (phone !== (original.phone.trim() || null)) changes.phone = phone;
  return changes;
}

/* -------------------------------------------------------------------------
 * Saves: "saved" only after the server answers
 * -----------------------------------------------------------------------*/

export type SubmitState = {
  status: "idle" | "submitting" | "saved" | "failed";
  error: ProfilErrorCode | null;
};

export type SubmitEvent =
  | { type: "submitted" }
  | { type: "confirmed" }
  | { type: "rejected"; error: ProfilErrorCode }
  | { type: "edited" };

export const SUBMIT_IDLE: SubmitState = Object.freeze({ status: "idle", error: null }) as SubmitState;

export function submitReducer(state: SubmitState, event: SubmitEvent): SubmitState {
  switch (event.type) {
    case "submitted":
      return { status: "submitting", error: null };
    case "confirmed":
      return state.status === "submitting" ? { status: "saved", error: null } : state;
    case "rejected":
      return { status: "failed", error: event.error };
    case "edited":
      return state.status === "submitting" ? state : SUBMIT_IDLE;
    default:
      return state;
  }
}

/* -------------------------------------------------------------------------
 * Errors. `status` 0 means the request never reached our server.
 * -----------------------------------------------------------------------*/

export const PROFIL_ERROR_CODES = [
  "wrong_current_pin",
  "same_pin",
  "invalid_pin",
  "pin_six",
  "pin_easy",
  "pin_reused",
  "wrong_pin",
  "wrong_code",
  "reauth_failed",
  "setup_expired",
  "already_enabled",
  "not_enabled",
  "email_taken",
  "invalid_email",
  "invalid_phone",
  "invalid_name",
  "invalid_input",
  "read_only",
  "too_many_attempts",
  "session",
  "network",
  "server",
] as const;

export type ProfilErrorCode = (typeof PROFIL_ERROR_CODES)[number];

/** A failed call: HTTP status, backend `detail`, and the top-level `code` (Mode Cermin). */
export interface ServerFailure {
  status: number;
  detail?: unknown;
  code?: unknown;
}

function detailText(detail: unknown): string {
  return typeof detail === "string" ? detail : "";
}

function detailCode(detail: unknown): unknown {
  return detail && typeof detail === "object" ? (detail as { code?: unknown }).code : undefined;
}

/** Fields named in a 422 `detail` list (`loc: ["body", "email"]`). */
function invalidFields(detail: unknown): string[] {
  if (!Array.isArray(detail)) return [];
  return detail.flatMap((item) => {
    const loc = item && typeof item === "object" ? (item as { loc?: unknown }).loc : undefined;
    return Array.isArray(loc) ? loc.map(String) : [];
  });
}

/**
 * A 401 that means the session itself is gone (proxy without a cookie, or a
 * token the backend no longer accepts), not a wrong PIN or code.
 */
function isSessionError(detail: unknown): boolean {
  return /not authenticated|could not validate credentials|invalid auth credentials/i.test(detailText(detail));
}

/** Mode Cermin, too many attempts, offline, and server down: the same for every call. */
function commonError(failure: ServerFailure): ProfilErrorCode | null {
  if (failure.status === 403 && failure.code === "MIRROR_READ_ONLY") return "read_only";
  // Per-username lock (SPEC 4.12) or the per-IP limit.
  if (failure.status === 429) return "too_many_attempts";
  if (failure.status === 0 || failure.status === 503 || failure.status === 504) return "network";
  return null;
}

const NEW_PIN_REFUSALS: Record<string, ProfilErrorCode> = {
  PIN_WAJIB_6_ANGKA: "pin_six",
  PIN_MUDAH_DITEBAK: "pin_easy",
  PIN_SAMA_DENGAN_PIN_LAIN: "pin_reused",
};

/** `POST /auth/approval-pin`: a refused new PIN, or a wrong sign-in PIN or code. */
export function classifyApprovalPinError(failure: ServerFailure): ProfilErrorCode {
  const common = commonError(failure);
  if (common) return common;
  if (failure.status === 401) return isSessionError(failure.detail) ? "session" : "reauth_failed";
  if (failure.status === 400) return NEW_PIN_REFUSALS[String(detailCode(failure.detail))] ?? "invalid_input";
  return failure.status === 422 ? "invalid_pin" : "server";
}

/** `POST /auth/change-password`: 401 is a wrong current PIN (or code, with 2FA) unless the session itself is gone. */
export function classifyChangePinError(failure: ServerFailure, twoFactorEnabled = false): ProfilErrorCode {
  const common = commonError(failure);
  if (common) return common;
  if (failure.status === 401) {
    if (isSessionError(failure.detail)) return "session";
    return twoFactorEnabled ? "reauth_failed" : "wrong_current_pin";
  }
  if (failure.status === 400) return NEW_PIN_REFUSALS[String(detailCode(failure.detail))] ?? "same_pin";
  if (failure.status === 422) return "invalid_pin";
  return "server";
}

/** `POST /auth/2fa/setup/init` and `/verify` (setup token, code, and PIN). */
export function classifySetupError(failure: ServerFailure): ProfilErrorCode {
  const common = commonError(failure);
  if (common) return common;
  const text = detailText(failure.detail);
  if (failure.status === 400) {
    if (/already/i.test(text)) return "already_enabled";
    if (/setup/i.test(text)) return "setup_expired";
    return "wrong_code";
  }
  if (failure.status === 422) return "wrong_code";
  if (failure.status === 401) return isSessionError(failure.detail) ? "session" : "wrong_pin";
  return "server";
}

/** `POST /auth/2fa/disable`: a wrong PIN and a wrong code get the same 401, so neither is named (SPEC 4.12). */
export function classifyDisableError(failure: ServerFailure): ProfilErrorCode {
  const common = commonError(failure);
  if (common) return common;
  const text = detailText(failure.detail);
  if (failure.status === 401) return isSessionError(failure.detail) ? "session" : "reauth_failed";
  if (failure.status === 400) return /not enabled/i.test(text) ? "not_enabled" : "invalid_input";
  if (failure.status === 422) return "invalid_input";
  return "server";
}

/** `PATCH /auth/me`. */
export function classifyProfileSaveError(failure: ServerFailure): ProfilErrorCode {
  const common = commonError(failure);
  if (common) return common;
  if (failure.status === 409) return "email_taken";
  if (failure.status === 422) {
    const fields = invalidFields(failure.detail);
    if (fields.includes("email")) return "invalid_email";
    if (fields.includes("phone")) return "invalid_phone";
    if (fields.includes("full_name")) return "invalid_name";
    return "invalid_input";
  }
  if (failure.status === 401) return isSessionError(failure.detail) ? "session" : "reauth_failed";
  return "server";
}
