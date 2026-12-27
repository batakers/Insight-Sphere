/**
 * Ritma sign-in rules (R3, SPEC 7 Tahap 1R)
 * =========================================
 * Pure helpers for the public screens: Masuk, kode 2FA, Lupa PIN, Atur PIN
 * baru, and Terima undangan. No React, no fetch, and no imports, so
 * `node --test` can load this file directly (tests/ui/r3-sign-in.test.mjs).
 *
 *   - PIN: 4–6 digits (backend `schemas.py`, min 4 max 6). A new PIN of an
 *     admin or owner has 6, and easy ones are refused (`pin_policy.py`).
 *   - 2FA code: 6 digits from the authenticator app, or one 8-character
 *     backup code (backend `TwoFactorLoginRequest.code`, 6–8 characters).
 *   - The 2FA challenge token lasts 5 minutes (backend
 *     `CHALLENGE_TOKEN_EXPIRE_MINUTES`); the countdown starts when the
 *     browser receives it, so a wrong device clock does not matter.
 *   - Errors are mapped from the HTTP status to an i18n key, never shown as
 *     raw backend text. Forgot-PIN errors never say whether an email exists.
 */

/* -------------------------------------------------------------------------
 * PIN, username, email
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

/** Popular PINs that the patterns in `isEasyPin` miss. Same list as backend `pin_policy.py`. */
const COMMON_PINS = [
  "1122", "2580", "102030", "111222", "112233", "123321", "123654", "147258", "159357", "159753",
];

/** A year (1998), a day and month (1708), or both with the year (170898). */
function isDate(pin: string): boolean {
  if (pin.length === 4 && /^(19|20)/.test(pin)) return true;
  const [day, month] = [Number(pin.slice(0, 2)), Number(pin.slice(2, 4))];
  return (pin.length === 4 || pin.length === 6) && day >= 1 && day <= 31 && month >= 1 && month <= 12;
}

/** One digit repeated (1111), a run (1234, 4321), a repeated block (1212, 123123), or a date. */
export function isEasyPin(pin: string): boolean {
  const digits = Array.from(pin, Number);
  const steps = new Set(digits.slice(1).map((digit, index) => (digit - digits[index] + 10) % 10));
  if (steps.size === 1 && [0, 1, 9].some((step) => steps.has(step))) return true;
  for (let size = 2; size <= pin.length / 2; size += 1) {
    if (pin === pin.slice(0, size).repeat(Math.floor(pin.length / size))) return true;
  }
  return COMMON_PINS.includes(pin) || isDate(pin);
}

/** The checks under every new PIN. `fullAccess`: an admin or owner, who needs 6 digits. */
export function newPinChecks(
  pin: string,
  confirm: string,
  fullAccess = false,
): { length: boolean; strong: boolean; match: boolean } {
  return {
    length: isValidPin(pin) && (!fullAccess || pin.length === PIN_MAX_LENGTH),
    strong: isValidPin(pin) && !isEasyPin(pin),
    match: confirm.length > 0 && pin === confirm,
  };
}

export function canSaveNewPin(pin: string, confirm: string, fullAccess = false): boolean {
  const checks = newPinChecks(pin, confirm, fullAccess);
  return checks.length && checks.strong && checks.match;
}

export type PinRefusal = "pin_six" | "pin_easy";

/** Backend 400 with `detail.code` from `pin_policy.py`. */
export function pinRefusal(detail: unknown): PinRefusal | null {
  const code = detail && typeof detail === "object" ? (detail as { code?: unknown }).code : undefined;
  if (code === "PIN_WAJIB_6_ANGKA") return "pin_six";
  return code === "PIN_MUDAH_DITEBAK" ? "pin_easy" : null;
}

/** Backend `InviteAccept.username`: 3–50 characters, no spaces, capitals ignored. */
export const USERNAME_MIN_LENGTH = 3;
export const USERNAME_MAX_LENGTH = 50;

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isValidUsername(raw: string): boolean {
  const username = normalizeUsername(raw);
  return username.length >= USERNAME_MIN_LENGTH && username.length <= USERNAME_MAX_LENGTH && !/\s/.test(username);
}

/** Catches obvious typos only; the backend validates the address. */
export function isLikelyEmail(raw: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw.trim());
}

/* -------------------------------------------------------------------------
 * 2FA code
 * -----------------------------------------------------------------------*/

export type TwoFactorCodeMode = "totp" | "backup";

export const TOTP_CODE_LENGTH = 6;
/** Backup codes are 8 uppercase hex characters (`secrets.token_hex(4).upper()`). */
export const BACKUP_CODE_LENGTH = 8;

export function sanitizeTwoFactorCode(raw: string, mode: TwoFactorCodeMode): string {
  if (mode === "totp") {
    return raw.replace(/[^0-9]/g, "").slice(0, TOTP_CODE_LENGTH);
  }
  return raw.toUpperCase().replace(/[^0-9A-Z]/g, "").slice(0, BACKUP_CODE_LENGTH);
}

export function isCompleteTwoFactorCode(code: string, mode: TwoFactorCodeMode): boolean {
  return mode === "totp" ? /^[0-9]{6}$/.test(code) : /^[0-9A-Z]{8}$/.test(code);
}

/* -------------------------------------------------------------------------
 * Countdown and dates
 * -----------------------------------------------------------------------*/

/** Same as backend `CHALLENGE_TOKEN_EXPIRE_MINUTES = 5`. */
export const TWO_FACTOR_CHALLENGE_TTL_MS = 5 * 60 * 1000;

/** Wait before "Kirim ulang" on Lupa PIN (backend `PIN_RESET_INTERVAL`; sooner sends nothing). */
export const RESEND_COOLDOWN_SECONDS = 120;

/** Whole seconds left until `deadline` (ms), rounded up, never below 0. */
export function secondsLeft(deadline: number, now: number): number {
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}

/** `252` → `"4.12"` (ID) or `"4:12"` (EN). */
export function formatCountdown(seconds: number, separator: "." | ":"): string {
  const safe = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(safe / 60);
  const rest = String(safe % 60).padStart(2, "0");
  return `${minutes}${separator}${rest}`;
}

/** Invite deadline in WIB, like the board: "Jum, 25 Des 14.40". */
export function formatInviteDeadline(iso: string, lang: "ID" | "EN"): string {
  const date = new Date(iso);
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
  return `${part("weekday")}, ${part("day")} ${part("month")} ${part("hour")}${separator}${part("minute")}`;
}

/* -------------------------------------------------------------------------
 * Sign-in flow: username + PIN, then (only for 2FA accounts) the code
 * -----------------------------------------------------------------------*/

export type SignInErrorCode =
  | "invalid_credentials"
  | "wrong_code"
  | "expired"
  | "rate_limited"
  | "network"
  | "server";

export type SignInState =
  | { step: "credentials"; submitting: boolean; error: SignInErrorCode | null }
  | {
      step: "code";
      submitting: boolean;
      error: SignInErrorCode | null;
      username: string;
      challengeToken: string;
      /** Epoch ms in the browser clock. */
      expiresAt: number;
      mode: TwoFactorCodeMode;
    }
  | { step: "signedIn" };

export type SignInEvent =
  | { type: "credentialsSubmitted" }
  | { type: "credentialsRejected"; error: SignInErrorCode }
  | { type: "challengeIssued"; username: string; challengeToken: string; now: number }
  | { type: "codeSubmitted" }
  | { type: "codeRejected"; error: SignInErrorCode }
  | { type: "challengeExpired" }
  | { type: "codeModeToggled" }
  | { type: "switchAccount" }
  | { type: "signedIn" };

export const INITIAL_SIGN_IN_STATE: SignInState = Object.freeze({
  step: "credentials",
  submitting: false,
  error: null,
}) as SignInState;

const EXPIRED_STATE: SignInState = { step: "credentials", submitting: false, error: "expired" };

/**
 * The whole sign-in flow. Events that do not fit the current step return the
 * same state object (no re-render). Success comes only from `signedIn`,
 * which the page sends after the server set the session cookie.
 */
export function signInReducer(state: SignInState, event: SignInEvent): SignInState {
  if (event.type === "switchAccount") return INITIAL_SIGN_IN_STATE;
  if (state.step === "signedIn") return state;
  if (event.type === "signedIn") return { step: "signedIn" };

  if (state.step === "credentials") {
    switch (event.type) {
      case "credentialsSubmitted":
        return { step: "credentials", submitting: true, error: null };
      case "credentialsRejected":
        return { step: "credentials", submitting: false, error: event.error };
      case "challengeIssued":
        return {
          step: "code",
          submitting: false,
          error: null,
          username: event.username,
          challengeToken: event.challengeToken,
          expiresAt: event.now + TWO_FACTOR_CHALLENGE_TTL_MS,
          mode: "totp",
        };
      default:
        return state;
    }
  }

  switch (event.type) {
    case "codeSubmitted":
      return { ...state, submitting: true, error: null };
    case "codeRejected":
      return event.error === "expired" ? EXPIRED_STATE : { ...state, submitting: false, error: event.error };
    case "challengeExpired":
      return EXPIRED_STATE;
    case "codeModeToggled":
      return { ...state, error: null, mode: state.mode === "totp" ? "backup" : "totp" };
    default:
      return state;
  }
}

/* -------------------------------------------------------------------------
 * Error mapping. `status` 0 means the request never reached our server.
 * -----------------------------------------------------------------------*/

function isNetworkStatus(status: number): boolean {
  return status === 0 || status === 503 || status === 504;
}

function detailText(detail: unknown): string {
  return typeof detail === "string" ? detail : "";
}

export function classifyCredentialsError(status: number): SignInErrorCode {
  if (status === 401 || status === 403 || status === 422) return "invalid_credentials";
  if (status === 429) return "rate_limited";
  if (isNetworkStatus(status)) return "network";
  return "server";
}

/**
 * Backend `/auth/login/verify-2fa`: 401 "Invalid 2FA code" is a wrong code;
 * 401 about the challenge token, or 400 "2FA flow invalid", means the PIN
 * step has to be done again.
 */
export function classifyTwoFactorError(status: number, detail: unknown): SignInErrorCode {
  if (status === 429) return "rate_limited";
  if (status === 400) return "expired";
  if (status === 401) return /challenge|purpose/i.test(detailText(detail)) ? "expired" : "wrong_code";
  if (status === 422) return "wrong_code";
  if (isNetworkStatus(status)) return "network";
  return "server";
}

export type ForgotPinErrorCode = "invalid_email" | "rate_limited" | "network" | "server";

export function classifyForgotPinError(status: number): ForgotPinErrorCode {
  if (status === 422) return "invalid_email";
  if (status === 429) return "rate_limited";
  if (isNetworkStatus(status)) return "network";
  return "server";
}

export type ResetPinErrorCode =
  | "link_invalid"
  | "link_used"
  | "link_expired"
  | "invalid_pin"
  | PinRefusal
  | "pin_reused"
  | "network"
  | "server";

export function classifyResetPinError(status: number, detail: unknown): ResetPinErrorCode {
  const text = detailText(detail);
  if (status === 404) return "link_invalid";
  const refusal = pinRefusal(detail);
  if (refusal) return refusal;
  if (detail && typeof detail === "object" && (detail as { code?: unknown }).code === "PIN_SAMA_DENGAN_PIN_LAIN") {
    return "pin_reused";
  }
  if (status === 400) {
    if (/used/i.test(text)) return "link_used";
    if (/expired/i.test(text)) return "link_expired";
    return "link_invalid";
  }
  if (status === 422) return "invalid_pin";
  if (isNetworkStatus(status)) return "network";
  return "server";
}

export type InviteErrorCode =
  | "invite_invalid"
  | "invite_used"
  | "invite_expired"
  | "branch_inactive"
  | "username_taken"
  | "email_taken"
  | PinRefusal
  | "invalid_input"
  | "network"
  | "server";

/** For both `invite-preview` and `accept-invite`. */
export function classifyInviteError(status: number, detail: unknown): InviteErrorCode {
  const text = detailText(detail);
  if (status === 404) return "invite_invalid";
  const code = detail && typeof detail === "object" ? (detail as { code?: unknown }).code : undefined;
  if (status === 409) return code === "EMAIL_SUDAH_DIPAKAI" ? "email_taken" : "username_taken";
  const refusal = pinRefusal(detail);
  if (refusal) return refusal;
  if (status === 400) {
    if (code === "CABANG_TIDAK_VALID") return "branch_inactive";
    if (/accepted|diterima/i.test(text)) return "invite_used";
    if (/expired|kedaluwarsa/i.test(text)) return "invite_expired";
    return "invite_invalid";
  }
  if (status === 422) return "invalid_input";
  if (isNetworkStatus(status)) return "network";
  return "server";
}

/* -------------------------------------------------------------------------
 * After the backend issued an access token
 * -----------------------------------------------------------------------*/

/**
 * Body of `/api/auth/login` and `/api/auth/login/verify-2fa` once the backend
 * issued a token. The session cookie is set no matter what; if the profile
 * could not be fetched, `user` is null and the browser loads `/auth/me`
 * itself. This way a used backup code is never lost to a failed profile call.
 */
export function signedInBody<U>(profile: U | null): { user: U | null } {
  return { user: profile ?? null };
}

/**
 * What the browser does with the `user` of a sign-in answer: put it in the
 * `["auth", "me"]` cache, or drop the cache so the profile is fetched again.
 */
export function profileCacheAction(user: unknown): "set" | "reload" {
  return user ? "set" : "reload";
}
