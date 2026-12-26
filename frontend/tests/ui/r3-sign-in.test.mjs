import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

// R3 (SPEC 7, Tahap 1R): layar masuk Ritma. Satu halaman /login untuk semua
// peran, langkah kode 2FA, Lupa PIN, Atur PIN baru, dan Terima undangan.

const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");

const signIn = await import("../../src/app/lib/sign-in.ts");

/* ------------------------------------------------------------------ */
/* PIN and code input                                                  */
/* ------------------------------------------------------------------ */

test("R3 PIN input keeps digits only, at most 6", () => {
  assert.equal(signIn.sanitizePin("12a3 4"), "1234");
  assert.equal(signIn.sanitizePin("1234567"), "123456");
  assert.equal(signIn.sanitizePin("٠١٢"), "", "only ASCII digits");
  assert.equal(signIn.PIN_MIN_LENGTH, 4);
  assert.equal(signIn.PIN_MAX_LENGTH, 6);
});

test("R3 a PIN is 4 to 6 digits", () => {
  assert.equal(signIn.isValidPin("123"), false);
  assert.equal(signIn.isValidPin("1234"), true);
  assert.equal(signIn.isValidPin("123456"), true);
  assert.equal(signIn.isValidPin("1234567"), false);
  assert.equal(signIn.isValidPin("12a4"), false);
});

test("R3 new PIN checklist: length, then both PINs equal", () => {
  assert.deepEqual(signIn.newPinChecks("", ""), { length: false, strong: false, match: false });
  assert.deepEqual(signIn.newPinChecks("4826", ""), { length: true, strong: true, match: false });
  assert.deepEqual(signIn.newPinChecks("4826", "482"), { length: true, strong: true, match: false });
  assert.deepEqual(signIn.newPinChecks("4826", "4826"), { length: true, strong: true, match: true });
  assert.deepEqual(signIn.newPinChecks("48", "48"), { length: false, strong: false, match: true });
  assert.equal(signIn.canSaveNewPin("4826", "4826"), true);
  assert.equal(signIn.canSaveNewPin("12", "12"), false);
  assert.equal(signIn.canSaveNewPin("4826", "4827"), false);
});

test("R3 2FA code: 6 digits from the app, or an 8-character backup code", () => {
  assert.equal(signIn.sanitizeTwoFactorCode("12 34-56 7", "totp"), "123456");
  assert.equal(signIn.sanitizeTwoFactorCode("ab12-cd34x", "backup"), "AB12CD34");
  assert.equal(signIn.isCompleteTwoFactorCode("12345", "totp"), false);
  assert.equal(signIn.isCompleteTwoFactorCode("123456", "totp"), true);
  assert.equal(signIn.isCompleteTwoFactorCode("AB12CD34", "backup"), true);
  assert.equal(signIn.isCompleteTwoFactorCode("AB12CD3", "backup"), false);
  assert.equal(signIn.TOTP_CODE_LENGTH, 6);
  assert.equal(signIn.BACKUP_CODE_LENGTH, 8);
});

test("R3 username is trimmed and needs 3 to 50 characters", () => {
  assert.equal(signIn.normalizeUsername("  dewi "), "dewi");
  assert.equal(signIn.isValidUsername("de"), false);
  assert.equal(signIn.isValidUsername("dewi"), true);
  assert.equal(signIn.isValidUsername("x".repeat(51)), false);
});

test("Username ditulis huruf kecil dan ditolak kalau berisi spasi, dengan pesannya sendiri (K-17)", () => {
  assert.equal(signIn.normalizeUsername(" Dewi "), "dewi");
  assert.equal(signIn.isValidUsername("dewi kasir"), false);
  const invite = readFileSync(new URL("../../app/accept-invite/[token]/page.tsx", import.meta.url), "utf8");
  assert.match(invite, /username_space/);
  assert.match(invite, /invalid=\{error === "username_short" \|\| error === "username_space" \|\| error === "username_taken"\}/);
  const i18n = readFileSync(new URL("../../src/app/i18n.tsx", import.meta.url), "utf8");
  assert.equal(i18n.split('"auth.join.error.username_space":').length, 3, "ID dan EN");
});

test("R3 email check only catches obvious typos", () => {
  assert.equal(signIn.isLikelyEmail("sari@example.com"), true);
  assert.equal(signIn.isLikelyEmail(" sari@example.com "), true);
  assert.equal(signIn.isLikelyEmail("sari@"), false);
  assert.equal(signIn.isLikelyEmail("sari example.com"), false);
});

/* ------------------------------------------------------------------ */
/* Countdown                                                           */
/* ------------------------------------------------------------------ */

test("R3 the 2FA challenge lasts 5 minutes, like the backend token", () => {
  assert.equal(signIn.TWO_FACTOR_CHALLENGE_TTL_MS, 5 * 60 * 1000);
  const backend = readFileSync(join(root, "../backend/domains/identity/service.py"), "utf8");
  assert.match(backend, /CHALLENGE_TOKEN_EXPIRE_MINUTES = 5\b/);
});

test("R3 countdown shows minutes and seconds, never below zero", () => {
  assert.equal(signIn.secondsLeft(10_000, 10_000 - 252_000), 252);
  assert.equal(signIn.secondsLeft(10_000, 10_000 - 251_400), 252, "rounds up partial seconds");
  assert.equal(signIn.secondsLeft(10_000, 20_000), 0);
  assert.equal(signIn.formatCountdown(252, "."), "4.12");
  assert.equal(signIn.formatCountdown(5, "."), "0.05");
  assert.equal(signIn.formatCountdown(300, ":"), "5:00");
  assert.equal(signIn.RESEND_COOLDOWN_SECONDS, 120);
});

test("R3 invite deadline is shown in WIB, like the board", () => {
  const iso = "2026-12-25T07:40:00+00:00";
  assert.equal(signIn.formatInviteDeadline(iso, "ID"), "Jum, 25 Des 14.40");
  assert.equal(signIn.formatInviteDeadline(iso, "EN"), "Fri, 25 Dec 14:40");
  assert.equal(signIn.formatInviteDeadline("bukan tanggal", "ID"), "");
});

/* ------------------------------------------------------------------ */
/* Sign-in flow                                                        */
/* ------------------------------------------------------------------ */

const { signInReducer, INITIAL_SIGN_IN_STATE } = signIn;
const run = (events, state = INITIAL_SIGN_IN_STATE) => events.reduce(signInReducer, state);
const NOW = 1_766_000_000_000;
const challenged = run([
  { type: "credentialsSubmitted" },
  { type: "challengeIssued", username: "sari", challengeToken: "jwt", now: NOW },
]);

test("R3 flow starts at username and PIN", () => {
  assert.deepEqual(INITIAL_SIGN_IN_STATE, { step: "credentials", submitting: false, error: null });
});

test("R3 wrong PIN stays on the first step with an error", () => {
  const state = run([{ type: "credentialsSubmitted" }, { type: "credentialsRejected", error: "invalid_credentials" }]);
  assert.deepEqual(state, { step: "credentials", submitting: false, error: "invalid_credentials" });
});

test("R3 a 2FA account moves to the code step with a 5-minute deadline", () => {
  assert.deepEqual(challenged, {
    step: "code",
    submitting: false,
    error: null,
    username: "sari",
    challengeToken: "jwt",
    expiresAt: NOW + 5 * 60 * 1000,
    mode: "totp",
  });
});

test("R3 a wrong code stays on the code step and keeps the deadline", () => {
  const state = run([{ type: "codeSubmitted" }, { type: "codeRejected", error: "wrong_code" }], challenged);
  assert.equal(state.step, "code");
  assert.equal(state.error, "wrong_code");
  assert.equal(state.submitting, false);
  assert.equal(state.expiresAt, challenged.expiresAt);
  assert.equal(state.challengeToken, "jwt");
});

test("R3 an expired challenge goes back to the PIN step and says why", () => {
  const timedOut = run([{ type: "challengeExpired" }], challenged);
  assert.deepEqual(timedOut, { step: "credentials", submitting: false, error: "expired" });

  const rejected = run([{ type: "codeSubmitted" }, { type: "codeRejected", error: "expired" }], challenged);
  assert.deepEqual(rejected, { step: "credentials", submitting: false, error: "expired" });
});

test("R3 switching to a backup code clears the error; switch account starts over", () => {
  const withError = run([{ type: "codeSubmitted" }, { type: "codeRejected", error: "wrong_code" }], challenged);
  const backup = run([{ type: "codeModeToggled" }], withError);
  assert.equal(backup.mode, "backup");
  assert.equal(backup.error, null);
  assert.equal(run([{ type: "codeModeToggled" }], backup).mode, "totp");
  assert.deepEqual(run([{ type: "switchAccount" }], backup), INITIAL_SIGN_IN_STATE);
});

test("R3 success only after the server confirms, from either step", () => {
  assert.deepEqual(run([{ type: "credentialsSubmitted" }, { type: "signedIn" }]), { step: "signedIn" });
  assert.deepEqual(run([{ type: "codeSubmitted" }, { type: "signedIn" }], challenged), { step: "signedIn" });
});

test("R3 events that do not fit the current step are ignored", () => {
  assert.equal(signInReducer(INITIAL_SIGN_IN_STATE, { type: "codeSubmitted" }), INITIAL_SIGN_IN_STATE);
  assert.equal(signInReducer(INITIAL_SIGN_IN_STATE, { type: "challengeExpired" }), INITIAL_SIGN_IN_STATE);
  assert.equal(signInReducer(challenged, { type: "credentialsSubmitted" }), challenged);
  const done = { step: "signedIn" };
  assert.equal(signInReducer(done, { type: "credentialsRejected", error: "server" }), done);
});

/* ------------------------------------------------------------------ */
/* Error mapping (backend status → i18n key, no raw backend text)      */
/* ------------------------------------------------------------------ */

test("R3 sign-in errors by status", () => {
  assert.equal(signIn.classifyCredentialsError(401), "invalid_credentials");
  assert.equal(signIn.classifyCredentialsError(422), "invalid_credentials");
  assert.equal(signIn.classifyCredentialsError(429), "rate_limited");
  assert.equal(signIn.classifyCredentialsError(0), "network");
  assert.equal(signIn.classifyCredentialsError(503), "network");
  assert.equal(signIn.classifyCredentialsError(500), "server");
});

test("R3 2FA errors: wrong code vs. expired challenge", () => {
  assert.equal(signIn.classifyTwoFactorError(401, "Invalid 2FA code"), "wrong_code");
  assert.equal(signIn.classifyTwoFactorError(401, "Invalid or expired challenge token"), "expired");
  assert.equal(signIn.classifyTwoFactorError(401, "Wrong token purpose"), "expired");
  assert.equal(signIn.classifyTwoFactorError(400, "2FA flow invalid"), "expired");
  assert.equal(signIn.classifyTwoFactorError(422, undefined), "wrong_code");
  assert.equal(signIn.classifyTwoFactorError(429, undefined), "rate_limited");
  assert.equal(signIn.classifyTwoFactorError(0, undefined), "network");
  assert.equal(signIn.classifyTwoFactorError(502, undefined), "server");
});

test("R3 forgot-PIN errors never say whether the email exists", () => {
  assert.equal(signIn.classifyForgotPinError(422), "invalid_email");
  assert.equal(signIn.classifyForgotPinError(429), "rate_limited");
  assert.equal(signIn.classifyForgotPinError(0), "network");
  assert.equal(signIn.classifyForgotPinError(500), "server");
  // 404 is not a "not registered" answer: the backend never sends it here.
  assert.equal(signIn.classifyForgotPinError(404), "server");
});

test("R3 reset-link errors", () => {
  assert.equal(signIn.classifyResetPinError(404, "Invalid reset token"), "link_invalid");
  assert.equal(signIn.classifyResetPinError(400, "Reset token already used"), "link_used");
  assert.equal(signIn.classifyResetPinError(400, "Reset token has expired"), "link_expired");
  assert.equal(signIn.classifyResetPinError(422, undefined), "invalid_pin");
  assert.equal(signIn.classifyResetPinError(0, undefined), "network");
  assert.equal(signIn.classifyResetPinError(500, undefined), "server");
});

test("R3 invite errors", () => {
  assert.equal(signIn.classifyInviteError(404, "Token undangan tidak valid"), "invite_invalid");
  assert.equal(signIn.classifyInviteError(400, "Undangan ini sudah diterima"), "invite_used");
  assert.equal(signIn.classifyInviteError(400, "Invitation already accepted"), "invite_used");
  assert.equal(signIn.classifyInviteError(400, "Undangan sudah kedaluwarsa"), "invite_expired");
  assert.equal(signIn.classifyInviteError(400, "Invitation has expired"), "invite_expired");
  assert.equal(signIn.classifyInviteError(400, { code: "CABANG_TIDAK_VALID" }), "branch_inactive");
  assert.equal(signIn.classifyInviteError(409, "Username already taken"), "username_taken");
  assert.equal(signIn.classifyInviteError(409, { code: "EMAIL_SUDAH_DIPAKAI" }), "email_taken");
  assert.equal(signIn.classifyInviteError(422, undefined), "invalid_input");
  assert.equal(signIn.classifyInviteError(0, undefined), "network");
  assert.equal(signIn.classifyInviteError(500, undefined), "server");
});

/* ------------------------------------------------------------------ */
/* Wiring: proxies, client, pages                                      */
/* ------------------------------------------------------------------ */

const PROXIES = {
  "app/api/auth/login/verify-2fa/route.ts": "/auth/login/verify-2fa",
  "app/api/auth/forgot-password/route.ts": "/auth/forgot-password",
  "app/api/auth/reset-password/[token]/route.ts": "/auth/reset-password/",
};

test("R3 adds Next proxies for verify-2fa, forgot PIN, and reset PIN", () => {
  for (const [path, backendPath] of Object.entries(PROXIES)) {
    assert.equal(existsSync(join(root, path)), true, `missing ${path}`);
    const source = read(path);
    assert.match(source, /export async function POST/);
    assert.ok(source.includes(backendPath), `${path} should call ${backendPath}`);
    assert.match(source, /getBackendUrl\(\)/);
  }
});

test("R3 login and verify-2fa share one helper that fetches the profile and sets the cookie", () => {
  const helper = read("src/app/lib/auth-session.ts");
  assert.match(helper, /export async function completeSignIn/);
  assert.match(helper, /\/auth\/me/);
  assert.match(helper, /setSignInCookies/);
  for (const path of ["app/api/auth/login/route.ts", "app/api/auth/login/verify-2fa/route.ts"]) {
    assert.match(read(path), /completeSignIn\(/, `${path} should use completeSignIn`);
  }
  // A failed code must not leave an old session cookie behind.
  assert.match(read("app/api/auth/login/verify-2fa/route.ts"), /clearAuthCookie/);
});

test("R3 the session cookie is set as soon as the backend issues a token", () => {
  // Review: a used backup code must not be lost because /auth/me failed. The
  // cookie is set once, unconditionally; a failed profile fetch answers
  // { user: null } and the browser loads the profile itself.
  const helper = read("src/app/lib/auth-session.ts");
  const code = helper.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  assert.equal(code.match(/setSignInCookies\(/g)?.length, 1, "one setSignInCookies call");
  assert.doesNotMatch(code, /status:\s*50\d/, "no 5xx after the token was issued");
  assert.match(code, /signedInBody\(/);

  assert.deepEqual(signIn.signedInBody(null), { user: null });
  assert.deepEqual(signIn.signedInBody({ username: "sari" }), { user: { username: "sari" } });
  assert.equal(signIn.profileCacheAction(null), "reload");
  assert.equal(signIn.profileCacheAction({ username: "sari" }), "set");

  const context = read("src/app/context/AuthContext.tsx");
  assert.match(context, /profileCacheAction\(/);
  assert.equal(context.match(/storeSignedInUser\(result\.user\)/g)?.length, 2, "login and verifyTwoFactor");
  assert.match(context, /removeQueries\(\{ queryKey: ME_QUERY_KEY \}\)/); // kuncinya kini satu tempat: lib/end-session.ts
  assert.match(read("src/app/lib/auth-client.ts"), /user: BackendUser \| null/);
});

test("R3 auth-client wraps every sign-in screen call", () => {
  const client = read("src/app/lib/auth-client.ts");
  for (const [name, path] of [
    ["verifyTwoFactorLogin", "/api/auth/login/verify-2fa"],
    ["requestPinReset", "/api/auth/forgot-password"],
    ["resetPin", "/api/auth/reset-password/"],
    ["fetchInvitePreview", "/api/auth/invite-preview/"],
    ["acceptInvite", "/api/auth/accept-invite/"],
  ]) {
    assert.match(client, new RegExp(`export function ${name}\\(`), `missing ${name}`);
    assert.ok(client.includes(path), `${name} should call ${path}`);
  }
  assert.match(client, /branch_name: string \| null/);
});

const SCREENS = [
  "app/login/page.tsx",
  "app/login/forgot-password/page.tsx",
  "app/reset-password/[token]/page.tsx",
  "app/accept-invite/[token]/page.tsx",
];
const AUTH_COMPONENTS = [
  "src/app/components/auth/AuthScreen.tsx",
  "src/app/components/auth/PinField.tsx",
  "src/app/components/auth/AuthNotice.tsx",
  "src/app/components/LoginControls.tsx",
];

test("R3 screens call the backend only through auth-client and never fake a save", () => {
  for (const path of SCREENS) {
    assert.equal(existsSync(join(root, path)), true, `missing ${path}`);
    const source = read(path);
    assert.doesNotMatch(source, /\bfetch\(/, `${path} should use auth-client`);
    assert.doesNotMatch(source, /setTimeout\(/, `${path} must not simulate a save`);
    assert.doesNotMatch(source, /simulate/i);
  }
});

test("R3 sign-in screens use Ritma tokens, not raw palette classes", () => {
  for (const path of [...SCREENS, ...AUTH_COMPONENTS, "src/app/lib/auth-screen.ts"]) {
    const source = read(path);
    assert.doesNotMatch(
      source,
      /\b(?:bg|text|border|ring|from|to|shadow|outline|divide|placeholder|fill|stroke)-(?:slate|indigo|emerald|rose|teal|amber|gray|zinc)-\d/,
      `${path} has raw palette classes`,
    );
  }
});

test("R3 one sign-in screen: brand panel with the Ritma logo and symbol, safe areas", () => {
  const screen = read("src/app/components/auth/AuthScreen.tsx");
  const tokens = read("src/app/lib/auth-screen.ts");
  assert.match(screen, /<RitmaLogo/);
  assert.match(screen, /RitmaSymbolArt|variant="symbol"/);
  assert.match(screen, /<LoginControls/);
  assert.match(screen, /<main/);
  // Public pages were left out of the R2 safe areas: all four insets here.
  assert.match(tokens, /SAFE_AREA\.all/);
  assert.match(tokens, /bg-on-lime|bg-brand-ink/, "brand panel stays charcoal in both modes");
  assert.match(tokens, /T\.displayXl|text-display-xl/, "sign-in titles use display.xl (Bricolage 40 px)");
});

test("R3 inputs: numeric PIN, autocomplete hints, no autocorrect on username", () => {
  const pinField = read("src/app/components/auth/PinField.tsx");
  assert.match(pinField, /inputMode="numeric"/);
  assert.match(pinField, /autoComplete=\{autoComplete\}/);
  assert.match(pinField, /<Label htmlFor=\{id\}/);

  const login = read("app/login/page.tsx") + read("src/app/components/auth/SignInForms.tsx");
  assert.match(login, /autoComplete="current-password"/);
  assert.match(login, /autoComplete="one-time-code"/);
  assert.match(login, /autoComplete="username"/);
  assert.match(login, /autoCapitalize="none"/);
  assert.match(login, /autoCorrect="off"/);
  assert.match(login, /spellCheck=\{false\}/);

  assert.match(read("app/reset-password/[token]/page.tsx"), /autoComplete="new-password"/);
  const invite = read("app/accept-invite/[token]/page.tsx");
  assert.match(invite, /autoComplete="new-password"/);
  assert.match(invite, /autoCapitalize="none"/);
  assert.match(read("app/login/forgot-password/page.tsx"), /type="email"/);
});

test("R3 errors are announced and real labels are used", () => {
  const notice = read("src/app/components/auth/AuthNotice.tsx");
  assert.match(notice, /tone="danger" role="alert"/);
  assert.match(notice, /role="status"/);
  for (const path of [
    "src/app/components/auth/SignInForms.tsx",
    "app/login/forgot-password/page.tsx",
    "app/reset-password/[token]/page.tsx",
    "app/accept-invite/[token]/page.tsx",
  ]) {
    const source = read(path);
    assert.match(source, /<AuthNotice|role="alert"/, `${path} should announce errors`);
    assert.match(source, /<label|<PinField|<TextField/, `${path} should use labelled fields`);
  }
});

test("R3 every sign-in screen string exists in i18n for ID and EN", () => {
  const i18n = read("src/app/i18n.tsx");
  const split = i18n.indexOf("\n  EN: {");
  assert.ok(split > 0, "EN block not found");
  const id = i18n.slice(0, split);
  const en = i18n.slice(split);
  const keys = new Set();
  for (const path of [...SCREENS, ...AUTH_COMPONENTS, "src/app/components/auth/SignInForms.tsx", "src/app/hooks/useSignIn.ts"]) {
    for (const match of read(path).matchAll(/\bt\(\s*["'`]((?:auth|common)\.[\w.]+)["'`]/g)) keys.add(match[1]);
  }
  for (const path of [...SCREENS, "src/app/components/auth/SignInForms.tsx"]) {
    for (const match of read(path).matchAll(/["'`](auth\.(?:signin|twofa|forgotpin|newpin|join)\.[\w.]+)["'`]/g)) keys.add(match[1]);
  }
  assert.ok(keys.size > 30, `expected many keys, found ${keys.size}`);
  for (const key of keys) {
    const pattern = new RegExp(`"${key.replaceAll(".", "\\.")}":`);
    assert.match(id, pattern, `ID ${key}`);
    assert.match(en, pattern, `EN ${key}`);
  }
  // Error codes from sign-in.ts each have a message.
  for (const code of ["invalid_credentials", "wrong_code", "expired", "rate_limited", "network", "server"]) {
    assert.match(id, new RegExp(`"auth\\.signin\\.error\\.${code}":`), `ID error ${code}`);
    assert.match(en, new RegExp(`"auth\\.signin\\.error\\.${code}":`), `EN error ${code}`);
  }
});

test("R3 old portal choice is gone and redirects point to /login", () => {
  assert.equal(existsSync(join(root, "src/app/components/PortalTemplate.tsx")), false, "PortalTemplate is replaced");
  // Review: the old pages are deleted. next.config answers the old URLs with
  // 308, and any other /login/* segment has no route, so it gets a real 404
  // (a notFound() inside a page could only answer 200 after app/loading.tsx).
  for (const path of ["app/login/select/page.tsx", "app/login/[role]/page.tsx"]) {
    assert.equal(existsSync(join(root, path)), false, `${path} should be deleted`);
  }
  assert.equal(existsSync(join(root, "app/login/forgot-password/page.tsx")), true, "Lupa PIN stays");

  for (const path of [
    "src/app/context/AuthContext.tsx",
    "src/app/components/RouteGuard.tsx",
    "app/login/forgot-password/page.tsx",
    "app/accept-invite/[token]/page.tsx",
    "app/reset-password/[token]/page.tsx",
  ]) {
    assert.doesNotMatch(read(path), /\/login\/(?:select|cashier|owner|admin|\$\{)/, `${path} still links an old portal`);
  }
});

test("R3 2FA step replaces the old 'not supported' message", () => {
  const i18n = read("src/app/i18n.tsx");
  assert.doesNotMatch(i18n, /Login 2FA belum didukung/);
  const hook = read("src/app/hooks/useSignIn.ts");
  assert.match(hook, /verifyTwoFactor\(/);
  assert.match(hook, /challengeExpired/);
  assert.match(hook, /setInterval\(/);
  assert.match(read("src/app/context/AuthContext.tsx"), /verifyTwoFactorLogin\(/);
});

test("R3 old portal URLs get a real HTTP 308 from next.config (before any streaming)", async () => {
  // app/loading.tsx makes pages stream, so redirect() inside a page can only
  // answer 200 with a meta refresh. next.config redirects run first.
  const { default: config } = await import("../../next.config.mjs");
  const redirects = await config.redirects();
  const { LEGACY_LOGIN_SEGMENTS } = await import("../../src/app/lib/route-policy.ts");
  const legacy = redirects.filter((rule) => rule.destination === "/login");
  assert.ok(legacy.length > 0, "no redirect to /login");
  for (const rule of legacy) assert.equal(rule.permanent, true, rule.source);
  const covered = new Set();
  for (const segment of LEGACY_LOGIN_SEGMENTS) {
    const path = `/login/${segment}`;
    const hit = legacy.find((rule) => {
      if (rule.source === path) return true;
      const match = rule.source.match(/^\/login\/:\w+\(([^)]+)\)$/);
      return match ? match[1].split("|").includes(segment) : false;
    });
    if (hit) covered.add(segment);
  }
  assert.deepEqual([...covered].sort(), [...LEGACY_LOGIN_SEGMENTS].sort());
  // Never catch the real pages under /login.
  for (const rule of legacy) assert.doesNotMatch(rule.source, /forgot-password|:\w+\*|:path/);
});
