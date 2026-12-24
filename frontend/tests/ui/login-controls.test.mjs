import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");

test("login surfaces expose theme and language controls", () => {
  const controlsPath = join(root, "src/app/components/LoginControls.tsx");
  assert.equal(existsSync(controlsPath), true, "missing shared LoginControls component");

  const controls = read("src/app/components/LoginControls.tsx");
  assert.match(controls, /useThemeSwitch\(\)/);
  assert.match(controls, /theme\.toggle\(event\.currentTarget\)/);
  assert.match(controls, /useTranslation/);
  assert.match(controls, /setLang/);
  assert.match(controls, /common\.toggle_dark_mode/);
  assert.match(controls, /common\.language/);

  // R3: every public screen (masuk, lupa PIN, PIN baru, undangan) is drawn by
  // AuthScreen, which renders the controls once.
  assert.match(read("src/app/components/auth/AuthScreen.tsx"), /<LoginControls/);
  for (const path of [
    "app/login/page.tsx",
    "app/login/forgot-password/page.tsx",
    "app/reset-password/[token]/page.tsx",
    "app/accept-invite/[token]/page.tsx",
  ]) {
    assert.match(read(path), /<AuthScreen/, `${path} should render AuthScreen`);
  }
});

test("theme toggle does not cause a hydration mismatch", () => {
  // The server does not know the theme, so the Sun/Moon icon and the
  // pressed state are only decided after hydration.
  const controls = read("src/app/components/LoginControls.tsx");
  assert.match(controls, /useHydrated\(\)/);
  assert.match(controls, /const isDark = hydrated && theme\.isDark/);
  assert.match(controls, /hydrated \?/);

  const hook = read("src/app/hooks/useHydrated.ts");
  assert.match(hook, /useSyncExternalStore/);
  assert.match(hook, /\(\) => true,\s*\(\) => false/);
});

test("login dark mode uses Ritma tokens, without colored button glow", () => {
  const controls = read("src/app/components/LoginControls.tsx");
  assert.doesNotMatch(controls, /shadow-(?:lg|md|sm)/);
  assert.doesNotMatch(controls, /\b(?:slate|indigo|emerald|amber)-\d/);
  assert.match(controls, /min-h-11|size-11/, "44 px touch targets");
});
