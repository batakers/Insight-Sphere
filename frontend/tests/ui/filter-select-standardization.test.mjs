import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");

// Pengguna (Tahap 2) was rebuilt in the Ritma design: status became tabs with
// counts (a tab pill on phones), and Peran and Cabang are Ritma pills around a
// native select, like Inventaris (R8), so phones get their own picker. The old
// FilterSelect (slate/indigo styling) is no longer used there.
test("user management page: status as tabs, Peran and Cabang as Ritma select pills", () => {
  const page = read("src/app/components/pages/UserManagementPage.tsx");
  const toolbar = read("src/app/components/pengguna/PenggunaToolbar.tsx");

  assert.match(page, /<PenggunaToolbar/);
  assert.doesNotMatch(page + toolbar, /FilterSelect/);
  assert.doesNotMatch(page + toolbar, /id="status-filter"/);
  assert.match(toolbar, /role="tablist"/);
  assert.match(toolbar, /<select[^>]*\bid="role-filter"/);
  assert.match(toolbar, /<select[^>]*\bid="branch-filter"/);
  assert.match(toolbar, /className=\{PENGGUNA\.selectPill\}/);
});

// Shift & kas (Tahap 2) was rebuilt in the Ritma design: the type, category, and
// period filters of the old mockup are gone; status became tabs with counts,
// Cabang a Ritma pill around a native select, and the day a native date field.
test("cash management page: status as tabs, Cabang as a Ritma select pill, a native date field", () => {
  const page = read("src/app/components/pages/CashManagementPage.tsx");
  const toolbar = read("src/app/components/shift-kas/ShiftToolbar.tsx");

  assert.match(page, /<ShiftToolbar/);
  assert.doesNotMatch(page + toolbar, /FilterSelect/);
  assert.doesNotMatch(page + toolbar, /id="(?:type|category|status)-filter"|id="date-period"/);
  assert.match(toolbar, /<TabsList /);
  assert.match(toolbar, /<NativeSelect\s+id="branch-filter"/);
  assert.match(toolbar, /<DayPicker /);
});

// Pergerakan stok (Tahap 2) was rebuilt in the Ritma design: the type became tabs
// with counts, the category filter is gone, and the period is a native date field.
test("stock movement page: type as tabs, Cabang as a Ritma select pill, a native date field", () => {
  const page = read("src/app/components/pages/StockMovementPage.tsx");
  const toolbar = read("src/app/components/pergerakan/GerakToolbar.tsx");

  assert.match(page, /<GerakToolbar/);
  assert.doesNotMatch(page + toolbar, /FilterSelect/);
  assert.doesNotMatch(page + toolbar, /id="(?:type|category)-filter"|id="date-period"/);
  assert.match(toolbar, /<TabsList /);
  assert.match(toolbar, /<NativeSelect\s+id="branch-filter"/);
  assert.match(toolbar, /<DayPicker /);
});

test("the shared day picker is a native date field", () => {
  assert.match(read("src/app/components/DayPicker.tsx"), /type="date"/);
});
