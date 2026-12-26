// PIN persetujuan atasan, terpisah dari PIN masuk (SPEC 4.1, T12-07).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import * as signIn from "../../src/app/lib/sign-in.ts";
import * as profil from "../../src/app/lib/profil-view.ts";

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

test("Kegagalan menyimpan PIN persetujuan dibedakan: PIN barunya, atau konfirmasinya", () => {
  const f = (status, detail) => profil.classifyApprovalPinError({ status, detail });
  assert.equal(f(400, { code: "PIN_MUDAH_DITEBAK" }), "pin_easy");
  assert.equal(f(400, { code: "PIN_SAMA_DENGAN_PIN_LAIN" }), "pin_reused");
  assert.equal(f(401, "Re-authentication failed"), "reauth_failed");
  assert.equal(f(401, "Not authenticated"), "session");
  assert.equal(f(429, "x"), "too_many_attempts");
  assert.equal(f(422, []), "invalid_pin");
  assert.equal(f(0), "network");
});

test("Ganti dan atur ulang PIN masuk menolak PIN yang sama dengan PIN persetujuan", () => {
  const detail = { code: "PIN_SAMA_DENGAN_PIN_LAIN", message: "x" };
  assert.equal(profil.classifyChangePinError({ status: 400, detail }), "pin_reused");
  assert.equal(signIn.classifyResetPinError(400, detail), "pin_reused");
});

test("Profil menampilkan PIN persetujuan hanya untuk peran yang bisa menyetujui", () => {
  const card = read("src/app/components/profil/SecurityCard.tsx");
  assert.match(card, /\{approvalPin \? \(/);
  const page = read("src/app/components/pages/ProfilPage.tsx");
  assert.match(page, /approvalPin=\{me\.approval_pin \?\? null\}/);
  assert.match(page, /<ApprovalPinSheet/);
});

test("Layar kasir meminta PIN persetujuan, dan pesan gagalnya menyebut di mana membuatnya", () => {
  const i18n = read("src/app/i18n.tsx");
  assert.match(i18n, /"kasir\.discount\.pin": "PIN persetujuan"/);
  for (const key of ["kasir.discount.error.rejected", "refund.error.rejected"]) {
    const line = i18n.split("\n").find((text) => text.includes(`"${key}"`));
    assert.match(line, /Profil/, key);
  }
  const fields = read("src/app/components/pos/ApproverFields.tsx");
  assert.match(fields, /autoComplete="one-time-code"/, "browser kasir tidak menawarkan menyimpannya");
});
