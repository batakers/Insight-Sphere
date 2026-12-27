import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

// R9 (SPEC 7, Tahap 1R): halaman Profil sendiri. Data diri, Ganti PIN,
// verifikasi 2 langkah dengan kode cadangan, dan riwayat masuk. Persetujuan
// hari ini disembunyikan sampai API persetujuan per atasan ada.

const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");

const view = await import("../../src/app/lib/profil-view.ts");
const historyLimit = await import("../../src/app/lib/login-history-limit.ts");
const errorDetail = await import("../../src/app/lib/error-detail.ts");

/* ------------------------------------------------------------------ */
/* Riwayat masuk: perangkat, IP, hasil, waktu WIB                      */
/* ------------------------------------------------------------------ */

const UA = {
  chromeWindows:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  edgeWindows:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.2903.86",
  safariIphone:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
  chromeIphone:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1",
  safariIpad:
    "Mozilla/5.0 (iPad; CPU OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Mobile/15E148 Safari/604.1",
  chromeAndroid:
    "Mozilla/5.0 (Linux; Android 14; SM-A546E) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  samsungAndroid:
    "Mozilla/5.0 (Linux; Android 14; SM-A546E) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36",
  firefoxMac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 14.7; rv:133.0) Gecko/20100101 Firefox/133.0",
  safariMac:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15",
  operaWindows:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 OPR/115.0.0.0",
  firefoxLinux: "Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0",
  chromeOs:
    "Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
};

test("R9 device is read simply from the user agent: browser · system", () => {
  assert.equal(view.describeDevice(UA.chromeWindows), "Chrome · Windows");
  assert.equal(view.describeDevice(UA.edgeWindows), "Edge · Windows");
  assert.equal(view.describeDevice(UA.safariIphone), "Safari · iPhone");
  assert.equal(view.describeDevice(UA.chromeIphone), "Chrome · iPhone");
  assert.equal(view.describeDevice(UA.safariIpad), "Safari · iPad");
  assert.equal(view.describeDevice(UA.chromeAndroid), "Chrome · Android");
  assert.equal(view.describeDevice(UA.samsungAndroid), "Samsung Internet · Android");
  assert.equal(view.describeDevice(UA.firefoxMac), "Firefox · macOS");
  assert.equal(view.describeDevice(UA.safariMac), "Safari · macOS");
  assert.equal(view.describeDevice(UA.operaWindows), "Opera · Windows");
  assert.equal(view.describeDevice(UA.firefoxLinux), "Firefox · Linux");
  assert.equal(view.describeDevice(UA.chromeOs), "Chrome · ChromeOS");
});

test("R9 unknown or non-browser user agents have no device name", () => {
  assert.equal(view.describeDevice(null), null);
  assert.equal(view.describeDevice(undefined), null);
  assert.equal(view.describeDevice(""), null);
  assert.equal(view.describeDevice("node"), null);
  assert.equal(view.describeDevice("curl/8.4.0"), null);
  assert.equal(view.describeDevice("python-requests/2.32"), null);
  // Only one half known: show that half.
  assert.equal(view.describeDevice("Mozilla/5.0 (Windows NT 10.0; Win64; x64)"), "Windows");
});

test("R9 IPv4 keeps only its first two octets", () => {
  assert.equal(view.maskIp("103.147.12.9"), "103.147.•.•");
  assert.equal(view.maskIp(" 114.10.0.255 "), "114.10.•.•");
  assert.equal(view.maskIp("127.0.0.1"), "127.0.•.•");
  assert.equal(view.maskIp("::ffff:103.147.12.9"), "103.147.•.•", "IPv4 written as IPv6");
});

test("R9 IPv6 keeps only its first two groups", () => {
  assert.equal(view.maskIp("2001:db8:85a3::8a2e:370:7334"), "2001:db8:•:•");
  assert.equal(view.maskIp("2001:0DB8:0000:0042::1"), "2001:db8:•:•");
  assert.equal(view.maskIp("fe80::1%eth0"), "fe80:0:•:•");
  assert.equal(view.maskIp("::1"), "0:0:•:•");
});

test("R9 a missing or broken IP is not shown", () => {
  for (const bad of [null, undefined, "", "abc", "999.1.1.1", "1.2.3", "1.2.3.4.5", "2001:::1", "gggg::1", "1:2:3:4:5:6:7:8:9"]) {
    assert.equal(view.maskIp(bad), null, String(bad));
  }
});

test("R9 history results are words, not codes", () => {
  assert.equal(view.historyResult("SUCCESS", null), "success");
  assert.equal(view.historyResult("FAILED", "invalid_pin"), "wrong_pin");
  assert.equal(view.historyResult("FAILED", "invalid_2fa_code"), "wrong_code");
  assert.equal(view.historyResult("FAILED", "awaiting_2fa"), "awaiting_code");
  assert.equal(view.historyResult("FAILED", "user_inactive"), "inactive");
  assert.equal(view.historyResult("FAILED", "user_not_found"), "unknown_user");
  assert.equal(view.historyResult("FAILED", null), "failed");
  assert.equal(view.historyResult("FAILED", "something_new"), "failed");
  // PIN checks inside the app count toward the sign-in lock (security PR #23 and R9).
  assert.equal(view.historyResult("FAILED", "change_password_invalid_pin"), "wrong_pin");
  assert.equal(view.historyResult("FAILED", "email_reauth_failed"), "wrong_pin_or_code");
  assert.equal(view.historyResult("FAILED", "2fa_setup_failed"), "wrong_pin");
  assert.equal(view.historyResult("FAILED", "2fa_disable_failed"), "wrong_pin_or_code");
  assert.equal(view.historyResult("FAILED", "too_many_attempts"), "locked");

  assert.equal(view.historyResultTone("success"), "plain");
  // The server only lists it when no sign-in followed: somebody knew the PIN and had no code.
  for (const result of ["awaiting_code", "wrong_pin", "wrong_code", "wrong_pin_or_code", "locked", "inactive", "unknown_user", "failed"]) {
    assert.equal(view.historyResultTone(result), "warning", result);
  }
  assert.deepEqual(
    [...view.HISTORY_RESULTS].sort(),
    [
      "awaiting_code", "failed", "inactive", "locked", "success", "unknown_user",
      "wrong_code", "wrong_pin", "wrong_pin_or_code",
    ],
  );
});

test("R9 history time is shown in WIB, like the board", () => {
  // 00.52 UTC = 07.52 WIB
  assert.equal(view.formatHistoryTime("2026-12-18T00:52:00Z", "ID"), "Jum 18 Des 07.52");
  assert.equal(view.formatHistoryTime("2026-12-18T00:52:00Z", "EN"), "Fri 18 Dec 07:52");
  // 17.30 UTC on the 17th is already the 18th in Jakarta.
  assert.equal(view.formatHistoryTime("2026-12-17T17:30:00+00:00", "ID"), "Jum 18 Des 00.30");
  // A time without a zone is UTC (the backend stores UTC), not the device zone.
  assert.equal(view.formatHistoryTime("2026-12-18T00:52:00", "ID"), "Jum 18 Des 07.52");
  assert.equal(view.formatHistoryTime("2026-12-18T00:52:00.123456", "ID"), "Jum 18 Des 07.52");
  assert.equal(view.formatHistoryTime("not a date", "ID"), "");
});

test("R9 login history shows the 5 newest entries", () => {
  assert.equal(view.LOGIN_HISTORY_LIMIT, 5);
  const items = [1, 6, 3, 2, 7, 5, 4].map((day) => ({
    id: `id-${day}`,
    username_attempted: "sari",
    ip_address: "103.147.12.9",
    user_agent: UA.chromeWindows,
    status: day === 6 ? "FAILED" : "SUCCESS",
    failure_reason: day === 6 ? "invalid_pin" : null,
    timestamp: `2026-12-1${day}T00:52:00Z`,
  }));

  const rows = view.buildLoginHistoryRows(items, "ID");

  assert.deepEqual(
    rows.map((row) => row.id),
    ["id-7", "id-6", "id-5", "id-4", "id-3"],
  );
  assert.deepEqual(rows[1], {
    id: "id-6",
    time: "Rab 16 Des 07.52",
    device: "Chrome · Windows",
    ip: "103.147.•.•",
    result: "wrong_pin",
    tone: "warning",
  });
  assert.deepEqual(view.buildLoginHistoryRows([], "ID"), []);
});

/* ------------------------------------------------------------------ */
/* Ganti PIN                                                           */
/* ------------------------------------------------------------------ */

test("R9 PIN fields keep digits only, at most 6", () => {
  assert.equal(view.sanitizePin("12a3 4"), "1234");
  assert.equal(view.sanitizePin("1234567"), "123456");
  assert.equal(view.sanitizePin("٠١٢٣"), "", "only ASCII digits");
});

test("R9 new PIN: 4 to 6 digits, typed twice the same, and not the current PIN", () => {
  assert.deepEqual(view.changePinChecks("", "", ""), { current: false, length: false, match: false, differs: false });
  assert.deepEqual(view.changePinChecks("4826", "1357", "1357"), {
    current: true,
    length: true,
    match: true,
    differs: true,
  });
  assert.equal(view.changePinChecks("4826", "135", "135").length, false);
  assert.equal(view.changePinChecks("4826", "1234567", "1234567").length, false);
  assert.equal(view.changePinChecks("4826", "13579", "13578").match, false);
  assert.equal(view.changePinChecks("4826", "4826", "4826").differs, false);
  assert.equal(view.changePinChecks("482", "1357", "1357").current, false);

  assert.equal(view.canSubmitChangePin("4826", "135790", "135790"), true);
  assert.equal(view.canSubmitChangePin("4826", "1357", "1358"), false);
  assert.equal(view.canSubmitChangePin("4826", "4826", "4826"), false);
  assert.equal(view.canSubmitChangePin("", "1357", "1357"), false);
  assert.equal(view.canSubmitChangePin("4826", "12ab", "12ab"), false);
});

test("R9 Ganti PIN errors map to clear messages", () => {
  const f = (status, detail, code) => view.classifyChangePinError({ status, detail, code });
  assert.equal(f(401, "PIN saat ini salah"), "wrong_current_pin");
  assert.equal(f(401, "Current PIN is incorrect"), "wrong_current_pin");
  assert.equal(f(401, "Not authenticated"), "session");
  assert.equal(f(401, "Could not validate credentials"), "session");
  assert.equal(f(401, "Verification failed"), "wrong_current_pin", "a generic message is still the PIN");
  assert.equal(f(400, "PIN baru harus berbeda dari PIN saat ini"), "same_pin");
  assert.equal(f(422, [{ loc: ["body", "new_pin"], msg: "x", type: "x" }]), "invalid_pin");
  assert.equal(f(403, "Mode Cermin", "MIRROR_READ_ONLY"), "read_only");
  assert.equal(f(0, undefined), "network");
  assert.equal(f(503, "Tidak dapat menghubungi server"), "network");
  assert.equal(f(500, "boom"), "server");
});

/* ------------------------------------------------------------------ */
/* Verifikasi 2 langkah                                                */
/* ------------------------------------------------------------------ */

test("R9 the 2FA key is shown in groups of 4", () => {
  assert.equal(view.groupSecret("JBSWY3DPEHPK3PXP"), "JBSW Y3DP EHPK 3PXP");
  assert.equal(view.groupSecret("jbsw y3dp ehpk 3pxp"), "JBSW Y3DP EHPK 3PXP");
  assert.equal(
    view.groupSecret("ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"),
    "ABCD EFGH IJKL MNOP QRST UVWX YZ23 4567",
  );
  assert.equal(view.groupSecret("ABCDEF"), "ABCD EF");
  assert.equal(view.groupSecret(""), "");
});

test("R9 2FA code: 6 digits, or an 8-character backup code to turn it off", () => {
  assert.equal(view.sanitizeCode("12 34-56 7", "totp"), "123456");
  assert.equal(view.sanitizeCode("ab12-cd34x", "backup"), "AB12CD34");
  assert.equal(view.isCompleteCode("123456", "totp"), true);
  assert.equal(view.isCompleteCode("12345", "totp"), false);
  assert.equal(view.isCompleteCode("AB12CD34", "backup"), true);
  assert.equal(view.isCompleteCode("AB12CD3", "backup"), false);
});

const SECRET = "JBSWY3DPEHPK3PXP";
const QR = "iVBORw0KGgo=";
const SETUP_TOKEN = "eyJhbGciOiJIUzI1NiJ9.setup.signature";
const CODES = ["A1B2C3D4", "E5F6A7B8", "C9D0E1F2", "A3B4C5D6", "E7F8A9B0", "C1D2E3F4", "A5B6C7D8", "E9F0A1B2", "C3D4E5F6", "A7B8C9D0"];

test("R9 2FA setup: scan, enter the code, then save the backup codes", () => {
  const reduce = view.twoFactorSetupReducer;
  let state = view.TWO_FACTOR_SETUP_CLOSED;
  assert.equal(state.step, "closed");

  state = reduce(state, { type: "opened" });
  assert.equal(state.step, "loading");
  assert.equal(view.setupStepNumber(state), 1);

  state = reduce(state, { type: "loaded", secret: SECRET, qrCodeBase64: QR, setupToken: SETUP_TOKEN });
  assert.deepEqual(state, { step: "scan", secret: SECRET, qrCodeBase64: QR, setupToken: SETUP_TOKEN });
  assert.equal(view.setupStepNumber(state), 1);

  state = reduce(state, { type: "next" });
  assert.equal(state.step, "verify");
  assert.equal(view.setupStepNumber(state), 2);
  assert.equal(reduce(state, { type: "back" }).step, "scan");

  state = reduce(state, { type: "submitted" });
  assert.equal(state.submitting, true);
  state = reduce(state, { type: "rejected", error: "wrong_code" });
  assert.equal(state.step, "verify");
  assert.equal(state.submitting, false);
  assert.equal(state.error, "wrong_code");
  assert.equal(state.secret, SECRET, "a wrong code keeps the key for the next try");
  assert.equal(state.setupToken, SETUP_TOKEN);

  state = reduce(state, { type: "enabled", backupCodes: CODES });
  assert.deepEqual(state, { step: "codes", backupCodes: CODES, saved: false });
  assert.equal("secret" in state, false, "the key is dropped once 2FA is on");
  assert.equal("qrCodeBase64" in state, false);
  assert.equal("setupToken" in state, false);
  assert.equal("pin" in state, false, "the PIN is dropped too");
  assert.equal(view.setupStepNumber(state), 3);
});

test("R9 2FA setup: backup codes cannot be closed before 'Saya sudah menyimpan'", () => {
  const reduce = view.twoFactorSetupReducer;
  const codes = { step: "codes", backupCodes: CODES, saved: false };
  assert.equal(reduce(codes, { type: "closed" }), codes, "close is ignored until saved");
  assert.equal(view.canCloseSetup(codes), false);

  const saved = reduce(codes, { type: "savedToggled" });
  assert.equal(saved.saved, true);
  assert.equal(view.canCloseSetup(saved), true);
  assert.equal(reduce(saved, { type: "savedToggled" }).saved, false);

  const closed = reduce(saved, { type: "closed" });
  assert.deepEqual(closed, { step: "closed" });
  assert.equal(JSON.stringify(closed).includes(CODES[0]), false, "codes are cleared on close");
});

test("R9 2FA setup: closing early clears the key", () => {
  const reduce = view.twoFactorSetupReducer;
  for (const state of [
    { step: "scan", secret: SECRET, qrCodeBase64: QR, setupToken: SETUP_TOKEN },
    {
      step: "verify", secret: SECRET, qrCodeBase64: QR, setupToken: SETUP_TOKEN,
      code: "123", pin: "4826", submitting: false, error: null,
    },
    { step: "loading" },
    { step: "loadFailed", error: "network" },
  ]) {
    const closed = reduce(state, { type: "closed" });
    assert.deepEqual(closed, { step: "closed" }, state.step);
    assert.equal(JSON.stringify(closed).includes(SECRET), false);
    assert.equal(JSON.stringify(closed).includes(SETUP_TOKEN), false);
  }
  // A late answer after closing does not bring the key back.
  assert.deepEqual(
    reduce({ step: "closed" }, { type: "loaded", secret: SECRET, qrCodeBase64: QR, setupToken: SETUP_TOKEN }),
    { step: "closed" },
  );
  assert.deepEqual(reduce({ step: "closed" }, { type: "enabled", backupCodes: CODES }), { step: "closed" });
});

test("R9 2FA setup: step 2 needs the code and the current PIN", () => {
  const reduce = view.twoFactorSetupReducer;
  let state = {
    step: "verify", secret: SECRET, qrCodeBase64: QR, setupToken: SETUP_TOKEN,
    code: "", pin: "", submitting: false, error: "wrong_code",
  };
  state = reduce(state, { type: "codeChanged", code: "12a345 6" });
  assert.equal(state.code, "123456");
  assert.equal(state.error, null, "typing clears the old error");
  assert.equal(view.canVerifySetup(state), false, "no PIN yet");
  state = reduce(state, { type: "pinChanged", pin: "48a26" });
  assert.equal(state.pin, "4826");
  assert.equal(view.canVerifySetup(state), true);
  assert.equal(view.canVerifySetup({ ...state, code: "12345" }), false);
  assert.equal(view.canVerifySetup({ ...state, pin: "482" }), false);
  assert.equal(view.canVerifySetup({ ...state, submitting: true }), false);
  // Going back to the QR keeps the token but forgets the PIN.
  const back = reduce(state, { type: "back" });
  assert.deepEqual(back, { step: "scan", secret: SECRET, qrCodeBase64: QR, setupToken: SETUP_TOKEN });
});

test("R9 2FA setup: an expired setup token starts over and forgets the key", () => {
  const reduce = view.twoFactorSetupReducer;
  const verify = {
    step: "verify", secret: SECRET, qrCodeBase64: QR, setupToken: SETUP_TOKEN,
    code: "123456", pin: "4826", submitting: true, error: null,
  };
  const expired = reduce(verify, { type: "rejected", error: "setup_expired" });
  assert.deepEqual(expired, { step: "loadFailed", error: "setup_expired" });
  assert.equal(reduce(expired, { type: "opened" }).step, "loading", "Coba lagi asks for a new key");
});

test("R9 2FA setup and turn-off errors", () => {
  const setup = (status, detail, code) => view.classifySetupError({ status, detail, code });
  assert.equal(setup(400, "2FA already enabled"), "already_enabled");
  assert.equal(setup(400, "Invalid 2FA code — make sure your device clock is accurate"), "wrong_code");
  assert.equal(setup(422, [{ loc: ["body", "code"], msg: "x", type: "x" }]), "wrong_code");
  assert.equal(setup(401, "Not authenticated"), "session");
  assert.equal(setup(401, "PIN incorrect"), "wrong_pin");
  assert.equal(setup(400, "2FA setup expired or invalid. Start the setup again."), "setup_expired");
  assert.equal(setup(403, "x", "MIRROR_READ_ONLY"), "read_only");
  assert.equal(setup(0, undefined), "network");
  assert.equal(setup(500, "x"), "server");

  const off = (status, detail, code) => view.classifyDisableError({ status, detail, code });
  // The server answers a wrong PIN and a wrong code the same way, and so does the page.
  assert.equal(off(401, "PIN atau kode 2FA salah"), "reauth_failed");
  assert.equal(off(401, "Wrong PIN or 2FA code"), "reauth_failed");
  assert.equal(off(401, "Not authenticated"), "session");
  assert.equal(off(401, "Could not validate credentials"), "session");
  assert.equal(off(400, "2FA is not enabled"), "not_enabled");
  assert.equal(off(422, [{ loc: ["body", "code"], msg: "x", type: "x" }]), "invalid_input");
  assert.equal(off(403, "x", "MIRROR_READ_ONLY"), "read_only");
  assert.equal(off(503, "x"), "network");
});

test("R9 turning 2FA off needs the PIN and a full code", () => {
  assert.equal(view.canDisableTwoFactor("4826", "123456", "totp"), true);
  assert.equal(view.canDisableTwoFactor("4826", "AB12CD34", "backup"), true);
  assert.equal(view.canDisableTwoFactor("482", "123456", "totp"), false);
  assert.equal(view.canDisableTwoFactor("4826", "12345", "totp"), false);
});

test("R9 backup codes file: one code per line under a title", () => {
  const text = view.backupCodesText(CODES, "Kode cadangan Ritma · sari");
  const lines = text.split("\n");
  assert.equal(lines[0], "Kode cadangan Ritma · sari");
  for (const code of CODES) assert.ok(lines.includes(code), code);
  assert.equal(text.endsWith("\n"), true);
  assert.equal(view.backupCodesFileName("sari"), "ritma-kode-cadangan-sari.txt");
  assert.equal(view.backupCodesFileName("../Sari Wulan"), "ritma-kode-cadangan-sari-wulan.txt");
  assert.equal(view.backupCodesFileName(""), "ritma-kode-cadangan.txt");
});

/* ------------------------------------------------------------------ */
/* Data diri                                                           */
/* ------------------------------------------------------------------ */

test("R9 data diri form starts from the server values", () => {
  assert.deepEqual(view.profileFormFrom({ full_name: "Sari", email: null, phone: "0812" }), {
    fullName: "Sari",
    email: "",
    phone: "0812",
  });
  assert.deepEqual(view.profileFormFrom({ full_name: null, email: "s@example.com", phone: null }), {
    fullName: "",
    email: "s@example.com",
    phone: "",
  });
});

test("R9 data diri sends only the fields that changed", () => {
  const original = { fullName: "Sari", email: "sari@example.com", phone: "" };
  assert.deepEqual(view.profileChanges(original, original), {});
  assert.deepEqual(view.profileChanges(original, { ...original, fullName: "  Sari  " }), {});
  assert.deepEqual(view.profileChanges(original, { ...original, fullName: " Sari Wulandari " }), {
    full_name: "Sari Wulandari",
  });
  assert.deepEqual(view.profileChanges(original, { ...original, email: "  " }), { email: null });
  assert.deepEqual(view.profileChanges(original, { ...original, phone: "0812 3456 7731" }), {
    phone: "0812 3456 7731",
  });
});

test("R9 data diri checks match the backend rules", () => {
  const ok = { fullName: "Sari", email: "", phone: "" };
  assert.deepEqual(view.profileFormErrors(ok), {});
  assert.deepEqual(view.profileFormErrors({ ...ok, fullName: "  " }), { fullName: "required" });
  assert.deepEqual(view.profileFormErrors({ ...ok, fullName: "x".repeat(101) }), { fullName: "too_long" });
  assert.deepEqual(view.profileFormErrors({ ...ok, email: "sari@" }), { email: "invalid" });
  assert.deepEqual(view.profileFormErrors({ ...ok, email: "sari@example.com" }), {});
  assert.deepEqual(view.profileFormErrors({ ...ok, phone: "abc" }), { phone: "invalid" });
  assert.deepEqual(view.profileFormErrors({ ...ok, phone: "12345" }), { phone: "invalid" });
  assert.deepEqual(view.profileFormErrors({ ...ok, phone: "+62 812-3456-7731" }), {});
  assert.deepEqual(view.profileFormErrors({ ...ok, phone: "1".repeat(21) }), { phone: "invalid" });
});

test("R9 changing the email asks for the PIN first; name and phone do not", () => {
  assert.equal(view.needsReauth({ email: "baru@example.com" }), true);
  assert.equal(view.needsReauth({ email: null }), true, "clearing the email too");
  assert.equal(view.needsReauth({ full_name: "Sari", phone: "0812 3456 7731" }), false);
  assert.equal(view.needsReauth({}), false);
  assert.equal(view.canConfirmReauth("4826", "", false), true);
  assert.equal(view.canConfirmReauth("482", "", false), false);
  assert.equal(view.canConfirmReauth("4826", "", true), false, "2FA accounts also need a code");
  assert.equal(view.canConfirmReauth("4826", "123456", true), true);
  assert.equal(view.canConfirmReauth("4826", "AB12CD34", true), true, "or a backup code");
  assert.equal(view.canConfirmReauth("4826", "12345", true), false);
});

test("R9 too many PIN attempts get their own message everywhere (sign-in lock, PR #23)", () => {
  const failure = { status: 429, detail: "Terlalu banyak percobaan" };
  assert.equal(view.classifyChangePinError(failure), "too_many_attempts");
  assert.equal(view.classifySetupError(failure), "too_many_attempts");
  assert.equal(view.classifyDisableError(failure), "too_many_attempts");
  assert.equal(view.classifyProfileSaveError(failure), "too_many_attempts");
  assert.ok(view.PROFIL_ERROR_CODES.includes("too_many_attempts"));
});

test("R9 data diri errors", () => {
  const f = (status, detail, code) => view.classifyProfileSaveError({ status, detail, code });
  assert.equal(f(401, "Re-authentication failed"), "reauth_failed");
  assert.equal(f(409, "Email already registered to another user."), "email_taken");
  assert.equal(f(422, [{ loc: ["body", "email"], msg: "x", type: "x" }]), "invalid_email");
  assert.equal(f(422, [{ loc: ["body", "phone"], msg: "x", type: "x" }]), "invalid_phone");
  assert.equal(f(422, [{ loc: ["body", "full_name"], msg: "x", type: "x" }]), "invalid_name");
  assert.equal(f(422, "x"), "invalid_input");
  assert.equal(f(403, "x", "MIRROR_READ_ONLY"), "read_only");
  assert.equal(f(401, "Not authenticated"), "session");
  assert.equal(f(0, undefined), "network");
  assert.equal(f(500, "x"), "server");
});

test("R9 a save is confirmed only by the server", () => {
  const reduce = view.submitReducer;
  let state = view.SUBMIT_IDLE;
  assert.deepEqual(state, { status: "idle", error: null });
  state = reduce(state, { type: "submitted" });
  assert.deepEqual(state, { status: "submitting", error: null });
  assert.deepEqual(reduce(state, { type: "rejected", error: "wrong_pin" }), { status: "failed", error: "wrong_pin" });
  state = reduce(state, { type: "confirmed" });
  assert.deepEqual(state, { status: "saved", error: null });
  assert.deepEqual(reduce(state, { type: "edited" }), view.SUBMIT_IDLE, "editing again hides the old message");
  // Nothing but "confirmed" leads to "saved".
  for (const event of [{ type: "submitted" }, { type: "edited" }, { type: "rejected", error: "server" }]) {
    assert.notEqual(reduce(view.SUBMIT_IDLE, event).status, "saved");
  }
});

test("R9 the login-history limit is a whole number from 1 to 100, else 20", () => {
  const clamp = historyLimit.clampHistoryLimit;
  assert.equal(clamp(null), 20);
  assert.equal(clamp(""), 20);
  assert.equal(clamp("abc"), 20);
  assert.equal(clamp("1e3"), 20);
  assert.equal(clamp("-5"), 20);
  assert.equal(clamp("5&user_id=x"), 20);
  assert.equal(clamp(" 7"), 20);
  assert.equal(clamp("500"), 100);
  assert.equal(clamp("0"), 1);
  assert.equal(clamp("5"), 5);
  assert.equal(clamp("100"), 100);
});

test("R9 a backend error detail becomes a readable message", () => {
  const message = errorDetail.errorDetailMessage;
  assert.equal(message("PIN incorrect", "fallback"), "PIN incorrect");
  assert.equal(
    message([{ loc: ["body", "email"], msg: "value is not a valid email address", type: "value_error" }], "fallback"),
    "value is not a valid email address",
  );
  assert.equal(message({ message: "Cabang tidak valid", code: "CABANG_TIDAK_VALID" }, "fallback"), "Cabang tidak valid");
  assert.equal(message([], "fallback"), "fallback");
  assert.equal(message(undefined, "fallback"), "fallback");
  assert.equal(message({ code: "X" }, "fallback"), "fallback");
  assert.doesNotMatch(message([{ loc: ["body"], msg: { nested: true } }], "fallback"), /\[object Object\]/);
});

/* ------------------------------------------------------------------ */
/* Route, menu, and proxies                                            */
/* ------------------------------------------------------------------ */

const PROFIL_FILES = [
  "app/profil/page.tsx",
  "src/app/components/pages/ProfilPage.tsx",
  "src/app/hooks/useProfilActions.ts",
  "src/app/components/profil/ProfilHeader.tsx",
  "src/app/components/profil/DataDiriCard.tsx",
  "src/app/components/profil/SecurityCard.tsx",
  "src/app/components/profil/LoginHistoryCard.tsx",
  "src/app/components/profil/ProfilStates.tsx",
  "src/app/components/profil/ProfilSheet.tsx",
  "src/app/components/profil/ChangePinSheet.tsx",
  "src/app/components/profil/TwoFactorSetupSheet.tsx",
  "src/app/components/profil/TwoFactorDisableSheet.tsx",
  "src/app/components/profil/ReauthSheet.tsx",
];
const PROFIL_LIBS = ["src/app/lib/profil-view.ts", "src/app/lib/profil-ui.ts"];

test("R9 /profil is its own page, open to every signed-in role", () => {
  for (const path of PROFIL_FILES) assert.equal(existsSync(join(root, path)), true, `missing ${path}`);
  const page = read("app/profil/page.tsx");
  assert.doesNotMatch(page, /redirect\(/, "/profil no longer redirects to Pengaturan");
  assert.match(page, /<ProfilPage \/>/);

  const routes = read("src/app/routes.tsx");
  assert.match(routes, /id: "profile",\s*group: "system",\s*path: "\/profil",[\s\S]*?allowedRoles: ROLE_SETS\.all,/);
});

test("R9 the account menu, the phone menu, and Ctrl K open /profil", () => {
  const navMenu = read("src/app/lib/nav-menu.ts");
  assert.match(navMenu, /path: "\/profil"/);
  assert.match(read("src/app/components/AccountMenu.tsx"), /href=\{NAV_PROFILE\.path\}/);
  assert.match(read("src/app/components/GroupBar.tsx"), /href=\{NAV_PROFILE\.path\}/);
  // The profile and security quick actions now open Profil, not Pengaturan.
  for (const id of ["settings-profile", "settings-security"]) {
    assert.match(navMenu, new RegExp(`id: "${id}",\\s*routeId: "profile"`), id);
  }
});

test("R9 Pengaturan links to Profil for security; the old 8-character form is gone", () => {
  const security = read("src/app/components/settings/SecuritySettingsPanel.tsx");
  assert.doesNotMatch(security, /length < 8|set\.sec\.error_min/);
  assert.doesNotMatch(security, /changePin|twoFaSetupInit|twoFaDisable|fetchLoginHistory/, "no second security form");
  assert.doesNotMatch(security, /103\.120\.14\.52|iPhone 15/, "fake sessions are gone");
  assert.match(security, /NAV_PROFILE\.path|href="\/profil"/);
  assert.doesNotMatch(read("src/app/i18n.tsx"), /"set\.sec\.error_min":/);
});

test("R9 sign-in proxies pass the browser's user agent for the login history", () => {
  // Since the security PR (#23) every auth route calls the backend through
  // backendFetch(), which adds the browser's User-Agent and client IP.
  for (const path of ["app/api/auth/login/route.ts", "app/api/auth/login/verify-2fa/route.ts"]) {
    const source = read(path);
    assert.match(source, /backendFetch\(/, path);
    assert.doesNotMatch(source, /[^.\w]fetch\(/, `${path} must not call fetch directly`);
  }
  const identity = read("src/app/lib/backend-proxy.ts");
  assert.match(identity, /incoming\.get\("user-agent"\)/);
  assert.match(identity, /headers\["User-Agent"\] = userAgent/);
});

test("R9 the login-history proxy only forwards a whole number limit", () => {
  const source = read("app/api/auth/login-history/route.ts");
  assert.doesNotMatch(source, /limit=\$\{limit\}/);
  assert.match(source, /import \{ clampHistoryLimit \} from "@\/app\/lib\/login-history-limit"/);
});

test("R9 PIN and 2FA changes renew this session's cookie; other sessions sign out", () => {
  // The backend raises the session version and answers with a new token for
  // the session that made the change. The proxy sets it as the httpOnly
  // cookie and never forwards the token to the browser.
  const helper = read("src/app/lib/session-renewal.ts");
  assert.match(helper, /setCookies\(response, \{ accessToken: token/);
  assert.match(helper, /delete body\.access_token/);
  // Only route handlers import the cookie helpers (security PR #23 rule).
  assert.doesNotMatch(helper, /@\/app\/lib\/auth-cookie/);
  for (const path of [
    "app/api/auth/change-password/route.ts",
    "app/api/auth/2fa/setup/verify/route.ts",
    "app/api/auth/2fa/disable/route.ts",
  ]) {
    assert.match(read(path), /renewSessionCookie\(data, backendResponse\.status, setSignInCookies\)/, path);
    assert.match(read(path), /backendFetch\(/, path);
  }
  const i18n = read("src/app/i18n.tsx");
  assert.match(i18n, /"profil\.session\.others_out": "Perangkat lain akan keluar\."/);
  for (const path of [
    "src/app/components/profil/ChangePinSheet.tsx",
    "src/app/components/profil/TwoFactorSetupSheet.tsx",
    "src/app/components/profil/TwoFactorDisableSheet.tsx",
  ]) {
    assert.match(read(path), /t\("profil\.session\.others_out"\)/, path);
  }
});

test("R9 auth-client turns a list of validation errors into a message", () => {
  const client = read("src/app/lib/auth-client.ts");
  assert.match(client, /errorDetailMessage\(data\.detail/);
  assert.doesNotMatch(client, /data\.detail \|\| `Request failed/);
});

test("R9 2FA activation sends the setup token, the code, and the PIN, never a key", () => {
  const setup = read("src/app/components/profil/TwoFactorSetupSheet.tsx");
  assert.match(setup, /verifySetup\(\{ setup_token: state\.setupToken, code: state\.code, pin: state\.pin \}\)/);
  assert.doesNotMatch(setup, /verifySetup\(\{[^}]*secret/);
  assert.match(setup, /autoComplete="current-password"/);
  assert.match(read("src/app/lib/auth-client.ts"), /setup_token: string;\s*code: string;\s*pin: string;/);
});

test("R9 changing the email opens a PIN sheet before saving", () => {
  const data = read("src/app/components/profil/DataDiriCard.tsx");
  assert.match(data, /needsReauth\(changes\)/);
  assert.match(data, /<ReauthSheet/);
  const sheet = read("src/app/components/profil/ReauthSheet.tsx");
  assert.match(sheet, /autoComplete="current-password"/);
  assert.match(sheet, /twoFactorEnabled \? \(\s*<TwoFactorCodeField/);
  assert.match(read("src/app/components/profil/TwoFactorCodeField.tsx"), /autoComplete="one-time-code"/);
  // The old address is only told when there was one.
  assert.match(data, /user\.email \? ` \$\{t\("profil\.reauth\.note"\)\}`/);
});

test("sign-ins and failed tries are two lists, so failures cannot push a sign-in out of sight", () => {
  const page = read("src/app/components/pages/ProfilPage.tsx");
  assert.match(page, /fetchLoginHistory\(LOGIN_HISTORY_LIMIT, false\)/);
  assert.match(page, /fetchLoginHistory\(LOGIN_HISTORY_LIMIT, true\)/);
  assert.equal(page.match(/<LoginHistoryCard/g)?.length, 2);
  assert.match(read("app/api/auth/login-history/route.ts"), /searchParams\.get\("failed"\)/);
  assert.match(read("src/app/components/profil/LoginHistoryCard.tsx"), /"profil\.history\.not_you"/);
});

test("R9 the history header says how many rows it shows", () => {
  assert.match(read("src/app/components/profil/LoginHistoryCard.tsx"), /t\("profil\.history\.latest", \{ count: rows\.length \}\)/);
  const i18n = read("src/app/i18n.tsx");
  assert.match(i18n, /"profil\.history\.latest": "\{count\} terakhir"/);
});

test("R9 Pengaturan's Profil tab is read-only and links to Profil (one form)", () => {
  const panel = read("src/app/components/settings/ProfileSettingsPanel.tsx");
  assert.match(panel, /NAV_PROFILE\.path/);
  assert.doesNotMatch(panel, /updateMe|<input|type="file"|from "sonner"|toast\./);
});

/* ------------------------------------------------------------------ */
/* Secret, backup codes, and honest saves                              */
/* ------------------------------------------------------------------ */

test("R9 the 2FA key and backup codes are never stored or logged", () => {
  for (const path of [...PROFIL_FILES, ...PROFIL_LIBS]) {
    const source = read(path);
    assert.doesNotMatch(source, /localStorage|sessionStorage|indexedDB|document\.cookie/, `${path} stores data`);
    assert.doesNotMatch(source, /console\.(log|info|warn|error|debug)/, `${path} logs`);
    assert.doesNotMatch(source, /useMutation/, `${path}: mutation results stay in the query cache`);
  }
  const hook = read("src/app/hooks/useProfilActions.ts");
  assert.doesNotMatch(hook, /setQueryData\([^)]*(secret|backup)/i);
  // The key and codes live in the setup sheet's own reducer and are cleared on close.
  const setup = read("src/app/components/profil/TwoFactorSetupSheet.tsx");
  assert.match(setup, /useReducer\(twoFactorSetupReducer/);
  assert.match(setup, /type: "closed"/);
  assert.match(setup, /setTimeout\(\(\) => URL\.revokeObjectURL\(url\), /, "the .txt download URL is released soon after");
});

test("R9 success appears only after the server answers", () => {
  for (const path of PROFIL_FILES) {
    const source = read(path);
    // One exception: the .txt download releases its object URL a moment later,
    // after the browser started the download (security review R9).
    const timeouts = [...source.matchAll(/setTimeout\(/g)].length;
    const revokes = [...source.matchAll(/setTimeout\(\(\) => URL\.revokeObjectURL\(url\)/g)].length;
    assert.equal(timeouts, revokes, `${path} must not simulate a save`);
    assert.doesNotMatch(source, /from "sonner"/, `${path}: messages are inline, after the server answers`);
    const confirmed = [...source.matchAll(/type: "confirmed"/g)].length;
    const guarded = [...source.matchAll(/if \(result\.ok\) \{\s*dispatch\(\{ type: "confirmed"/g)].length;
    assert.equal(guarded, confirmed, `${path}: every "confirmed" follows a server ok`);
  }
  const setup = read("src/app/components/profil/TwoFactorSetupSheet.tsx");
  assert.match(setup, /if \(result\.ok\) \{\s*dispatch\(\{ type: "enabled", backupCodes: result\.data\.backup_codes/);
});

/* ------------------------------------------------------------------ */
/* Hidden until their API exists (SPEC 4.10)                           */
/* ------------------------------------------------------------------ */

test("R9 today's approvals, photo change, and PIN date stay hidden", () => {
  for (const path of PROFIL_FILES) {
    const source = read(path);
    assert.doesNotMatch(source, /approvals|persetujuan hari ini/i, `${path}: no approvals list until its API exists`);
    assert.doesNotMatch(source, /type="file"|Ganti foto|change_photo/i, `${path}: no photo upload endpoint`);
    assert.doesNotMatch(source, /isDemoDataEnabled|@\/app\/demo/, `${path}: no sample data`);
  }
});

/* ------------------------------------------------------------------ */
/* Inputs, phones, tokens, i18n                                        */
/* ------------------------------------------------------------------ */

test("R9 inputs: numeric PIN and code with autocomplete hints, real labels", () => {
  const pin = read("src/app/components/profil/ChangePinSheet.tsx");
  assert.match(pin, /autoComplete="current-password"/);
  assert.equal([...pin.matchAll(/autoComplete="new-password"/g)].length, 2);
  assert.match(read("src/app/components/auth/PinField.tsx"), /inputMode="numeric"/);

  const setup = read("src/app/components/profil/TwoFactorSetupSheet.tsx");
  assert.match(setup, /autoComplete="one-time-code"/);
  const off = read("src/app/components/profil/TwoFactorDisableSheet.tsx");
  assert.match(off, /autoComplete="current-password"/);
  assert.match(off, /autoComplete="one-time-code"/);

  const data = read("src/app/components/profil/DataDiriCard.tsx");
  assert.match(data, /type="email"/);
  assert.match(data, /type="tel"/);
  assert.match(data, /autoComplete="name"/);
  assert.match(data, /autoComplete="email"/);
  assert.match(data, /autoComplete="tel"/);
  assert.match(data, /<ReadonlyField label=\{t\("profil\.data\.username"\)\}/, "username is shown read-only");
});

test("R9 the sheet is the shared one and stays open while something may be lost", () => {
  assert.match(read("src/app/lib/profil-ui.ts"), /grid-cols-1/, "one column on phones");
  const sheet = read("src/app/components/profil/ProfilSheet.tsx");
  assert.match(sheet, /<SheetContent/);
  assert.match(sheet, /onEscapeKeyDown/);
  assert.match(sheet, /closeDisabled=\{!dismissible\}/);
});

test("R9 sheets focus their first field through Radix, so focus goes back to the opener", () => {
  // `autoFocus` on the first field made Radix remember that field (not the
  // button that opened the sheet), so closing left focus on the page body.
  const sheet = read("src/app/components/profil/ProfilSheet.tsx");
  assert.match(sheet, /onOpenAutoFocus/);
  // No Dialog.Trigger: the sheet remembers its opener and focuses it on close.
  assert.match(sheet, /onCloseAutoFocus/);
  assert.match(sheet, /opener\.focus\(\)/);
  for (const [path, id] of [
    ["src/app/components/profil/ChangePinSheet.tsx", "profil-pin-current"],
    ["src/app/components/profil/TwoFactorDisableSheet.tsx", "profil-twofa-off-pin"],
  ]) {
    const source = read(path);
    assert.match(source, new RegExp(`initialFocusId="${id}"`), path);
    assert.doesNotMatch(source, /autoFocus/, path);
  }
});

test("R9 Profil uses Ritma tokens, not raw palette classes", () => {
  for (const path of [...PROFIL_FILES, ...PROFIL_LIBS, "src/app/components/settings/SecuritySettingsPanel.tsx"]) {
    assert.doesNotMatch(
      read(path),
      /\b(?:bg|text|border|ring|from|to|shadow|outline|divide|placeholder|fill|stroke)-(?:slate|indigo|emerald|rose|teal|amber|gray|zinc|white|black)(?:-\d|\b)/,
      `${path} has raw palette classes`,
    );
  }
});

test("R9 every Profil string exists in i18n for ID and EN", () => {
  const i18n = read("src/app/i18n.tsx");
  const split = i18n.indexOf("\n  EN: {");
  const id = i18n.slice(0, split);
  const en = i18n.slice(split);
  const keys = new Set();
  for (const path of [...PROFIL_FILES, "src/app/components/settings/SecuritySettingsPanel.tsx"]) {
    for (const match of read(path).matchAll(/["'`](profil\.[\w.]+)["'`]/g)) keys.add(match[1]);
  }
  // Dynamic keys: one message per error code and history result.
  for (const code of view.PROFIL_ERROR_CODES) keys.add(`profil.error.${code}`);
  for (const result of view.HISTORY_RESULTS) keys.add(`profil.history.result.${result}`);
  for (const error of ["network", "session", "server", "history"]) keys.add(`profil.load_error.${error}`);
  keys.add("profil.session.others_out");
  for (const error of ["fullName.required", "fullName.too_long", "email.invalid", "phone.invalid"]) {
    keys.add(`profil.data.error.${error}`);
  }
  for (const notice of ["pin_changed", "approval_pin_set", "twofa_on", "twofa_off"]) keys.add(`profil.security.notice.${notice}`);
  assert.ok(keys.size > 60, `expected many keys, found ${keys.size}`);
  for (const key of keys) {
    const pattern = new RegExp(`"${key.replaceAll(".", "\\.")}":`);
    assert.match(id, pattern, `ID ${key}`);
    assert.match(en, pattern, `EN ${key}`);
  }
});
