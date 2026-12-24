import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");

// Tahap 8: these panels take their sheet, with its phone max height, from `ui/sheet.tsx`.
const SHEET_PANEL_FILES = [
  "src/app/components/pergerakan/RecordPanel.tsx",
  "src/app/components/inventaris/BarangPanel.tsx",
  "src/app/components/inventaris/ProductDetail.tsx",
  "src/app/components/cabang/CabangPanel.tsx",
  "src/app/components/pengguna/PenggunaPanel.tsx",
  "src/app/components/riwayat/RiwayatPanel.tsx",
  "src/app/components/shift-kas/ShiftPanel.tsx",
  "src/app/components/shift-kas/PettyPanel.tsx",
];

test("P4 detail panels use the shared sheet instead of their own height", () => {
  assert.match(read("src/app/components/ui/sheet.tsx"), /max-h-\[92dvh\]/);
  for (const file of SHEET_PANEL_FILES) {
    const source = read(file);
    assert.match(source, /<DockedPanel /, file);
    assert.doesNotMatch(source, /max-h-/, file);
  }
});
