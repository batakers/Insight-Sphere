import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

// SPEC Tahap 2 "Hapus tombol palsu" dan 4.10: yang belum punya API tidak tampil.
const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");
const SETTINGS_DIR = "src/app/components/settings";
const page = () => read("src/app/components/pages/PengaturanPage.tsx");

test("Pengaturan has no save button that only waits and reports success", () => {
  assert.doesNotMatch(page(), /setTimeout|toast\.|handleSave|isSaving/);
});

test("Pengaturan shows only tabs that work", () => {
  const ids = [...page().matchAll(/\{ id: "([a-z]+)"(?: as const)?, label:/g)].map((match) => match[1]);
  assert.deepEqual(ids, ["store", "whatsapp", "profile", "security", "logout"]);
  for (const panel of ["NotificationsSettingsPanel", "AISettingsPanel", "AccessSettingsPanel"]) {
    assert.equal(existsSync(join(root, SETTINGS_DIR, `${panel}.tsx`)), false, `${panel} is a mockup`);
  }
});

// Tab Cabang pindah ke halaman Cabang (T2-24); hanya admin dan pemilik yang membukanya.
test("branches have their own page, open only to roles the server lets change them", () => {
  const route = read("src/app/routes.tsx").match(/id: "branches",[\s\S]*?\}/)?.[0] ?? "";
  assert.match(route, /path: "\/cabang"/);
  assert.match(route, /allowedRoles: ROLE_SETS\.adminOwner/);
});

test("Pengaturan has no invented system or session details", () => {
  const sources = [page(), ...readdirSync(join(root, SETTINGS_DIR)).map((file) => read(`${SETTINGS_DIR}/${file}`))];
  for (const source of sources) {
    assert.doesNotMatch(source, /System Hash|US-EAST-1|admin_level|21 Apr 2026|session_info|last_activity/);
  }
});

test("Pengaturan uses the Ritma look, not the old palette and button tokens", () => {
  const sources = [page(), ...readdirSync(join(root, SETTINGS_DIR)).map((file) => read(`${SETTINGS_DIR}/${file}`))];
  for (const source of sources) {
    assert.doesNotMatch(source, /\b(?:slate|indigo|rose|white)(?:-\d+)?(?:\/\d+)?["' ]/);
    assert.doesNotMatch(source, /lib\/buttons|\bdark:/);
  }
});

test("the notification centre does not link to notification settings that do not exist", () => {
  assert.doesNotMatch(read("src/app/components/NotificationCenter.tsx"), /notif\.settings|\/pengaturan/);
});

test("texts of the removed settings are gone in both languages", () => {
  const i18n = read("src/app/i18n.tsx");
  assert.doesNotMatch(
    i18n,
    /"(set\.(ai|notif|placeholder|btn|toast|profile)\.|set\.subheader|set\.tab\.(notifications|ai|access)|set\.access\.(?!active"|inactive")|set\.logout\.(session_info|last_activity|just_now)|notif\.settings)/,
  );
});
