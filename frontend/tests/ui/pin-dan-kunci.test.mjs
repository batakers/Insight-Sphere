// PIN baru, akun yang belum aman, dan cookie perangkat (SPEC 4.12, T12-05).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import * as signIn from "../../src/app/lib/sign-in.ts";
import * as profil from "../../src/app/lib/profil-view.ts";

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const pins = JSON.parse(read("tests/ui/fixtures/pin-rules.json"));

test("PIN mudah ditebak: sama dengan aturan server (pin-rules.json dipakai keduanya)", () => {
  for (const pin of pins.easy) assert.equal(signIn.isEasyPin(pin), true, pin);
  for (const pin of pins.good) assert.equal(signIn.isEasyPin(pin), false, pin);
});

test("Syarat PIN baru: admin dan pemilik 6 angka, pegawai toko 4–6 angka", () => {
  assert.deepEqual(signIn.newPinChecks("4826", "4826"), { length: true, strong: true, match: true });
  assert.deepEqual(signIn.newPinChecks("4826", "4826", true), { length: false, strong: true, match: true });
  assert.deepEqual(signIn.newPinChecks("1234", "1234"), { length: true, strong: false, match: true });
  assert.equal(signIn.canSaveNewPin("482615", "482615", true), true);
  assert.equal(signIn.canSaveNewPin("4826", "4826", true), false);
  assert.equal(signIn.canSaveNewPin("123456", "123456", true), false);
  assert.equal(signIn.newPinChecks("", "").strong, false, "kosong belum terpenuhi");
});

test("Penolakan PIN dari server punya pesannya sendiri", () => {
  for (const [code, expected] of [["PIN_WAJIB_6_ANGKA", "pin_six"], ["PIN_MUDAH_DITEBAK", "pin_easy"]]) {
    const detail = { code, message: "x" };
    assert.equal(signIn.classifyResetPinError(400, detail), expected);
    assert.equal(signIn.classifyInviteError(400, detail), expected);
    assert.equal(profil.classifyChangePinError({ status: 400, detail }), expected);
  }
});

test("Token sesi dan perangkat jadi cookie, dan tidak ikut di jawaban ke browser", () => {
  const renewal = read("src/app/lib/session-renewal.ts");
  for (const field of ["access_token", "device_token"]) assert.match(renewal, new RegExp(`delete body\\.${field};`));

  const cookie = read("src/app/lib/auth-cookie.ts");
  assert.match(cookie, /"X-Ritma-Device-Token"/);
  for (const path of ["login", "login/verify-2fa"]) {
    assert.match(read(`app/api/auth/${path}/route.ts`), /device_token/, path);
  }
});

test("Akun yang belum aman hanya melihat layar pengamanan, dan kode cadangan 2FA sempat disimpan", () => {
  const guard = read("src/app/components/RouteGuard.tsx");
  assert.match(guard, /<SecureAccountGate user=\{user\}>/);
  const gate = read("src/app/components/auth/SecureAccountGate.tsx");
  assert.match(gate, /if \(!step && !sheet\) return <>\{children\}<\/>/, "lembar yang terbuka menahan pindah halaman");
  assert.match(gate, /logout\(\)/, "selalu bisa keluar");
});
