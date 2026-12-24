import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");

const p2TableFiles = [
  // Tab Cabang di Pengaturan diganti halaman Cabang di Tahap 2 (T2-24).
  "src/app/components/cabang/CabangRows.tsx",
  "src/app/components/settings/SecuritySettingsPanel.tsx",
];

test("P2 tables have no arbitrary min width of their own", () => {
  const offenders = p2TableFiles.flatMap((file) => {
    const matches = read(file).match(/minWidthClassName="min-w-\[[^"]+"/g) ?? [];
    return matches.map((match) => `${file}: ${match}`);
  });

  assert.deepEqual(offenders, []);
});

test("P2 sticky table columns take their layer from Z", () => {
  const offenders = p2TableFiles.flatMap((file) => {
    const matches = read(file).match(/sticky left-0 z-(?:10|20)\b/g) ?? [];
    return matches.map((match) => `${file}: ${match}`);
  });

  assert.deepEqual(offenders, []);
});

test("P2 routes modal, dropdown, and notification layering through tokens", () => {
  const auditedFiles = [
    "src/app/components/Header.tsx",
    "src/app/components/NotificationCenter.tsx",
  ];
  const offenders = auditedFiles.flatMap((file) => {
    const matches = read(file).match(/\bz-50\b|sticky (?:top|bottom)-0 z-10/g) ?? [];
    return matches.map((match) => `${file}: ${match}`);
  });

  assert.deepEqual(offenders, []);
});

test("P2 moves header, notification, and portal sizing out of arbitrary local classes", () => {
  const header = read("src/app/components/Header.tsx");
  const notifications = read("src/app/components/NotificationCenter.tsx");
  // R3: the sign-in screen (AuthScreen + auth-screen.ts tokens) replaced PortalTemplate.
  const portal = read("src/app/components/auth/AuthScreen.tsx") + read("src/app/lib/auth-screen.ts");

  assert.doesNotMatch(header, /max-w-\[(?:100|140)px\]|w-72/);
  assert.doesNotMatch(notifications, /min-w-\[18px\]|w-\[18px\]|h-\[18px\]|w-\[440px\]|max-h-\[(?:700px|calc\(100dvh-5rem\))\]/);
  assert.doesNotMatch(portal, /w-\[(?:400|500)px\]|h-\[(?:400|500)px\]|blur-\[(?:100|120)px\]/);
});
