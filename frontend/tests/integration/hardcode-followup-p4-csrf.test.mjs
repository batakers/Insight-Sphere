import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = fileURLToPath(new URL("../..", import.meta.url));
const proxy = readFileSync(join(root, "proxy.ts"), "utf8");

test("CSRF proxy enforces write methods on /api/*", () => {
  assert.match(proxy, /matcher:\s*\["\/api\/:path\*"\]/);
  assert.match(proxy, /WRITE_METHODS/);
  assert.match(proxy, /CSRF_ORIGIN_BLOCKED/);
});

test("CSRF proxy allows requests without Origin/Referer (server-to-server)", () => {
  assert.match(
    proxy,
    /if \(!origin && !referer\) \{[\s\S]*?return NextResponse\.next\(\);/
  );
});

test("CSRF proxy accepts NEXT_PUBLIC_ALLOWED_ORIGINS configuration", () => {
  assert.match(proxy, /NEXT_PUBLIC_ALLOWED_ORIGINS/);
});