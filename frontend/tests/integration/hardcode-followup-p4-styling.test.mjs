import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");

const PAGE_MODAL_FILES = [
  // Shift & kas (Tahap 2): the page has no modal any more; the detail sheet is
  // in components/shift-kas/ and takes its phone max height from MODAL.maxHeight.
  "src/app/components/shift-kas/ShiftPanel.tsx",
  // Riwayat transaksi (Tahap 2): the detail sheet is in components/riwayat/.
  "src/app/components/riwayat/RiwayatPanel.tsx",
  // Pengguna (Tahap 2): the page has no modal any more; the detail sheet moved
  // to components/pengguna/ and takes its phone max height from MODAL.maxHeight.
  "src/app/components/pengguna/PenggunaPanel.tsx",
];

// Tahap 8: these panels take their sheet, with its phone max height, from `ui/sheet.tsx`.
const SHEET_PANEL_FILES = [
  "src/app/components/pergerakan/RecordPanel.tsx",
  "src/app/components/inventaris/BarangPanel.tsx",
  "src/app/components/inventaris/ProductDetail.tsx",
];

test("P4 detail panels use the shared sheet instead of their own height", () => {
  assert.match(read("src/app/components/ui/sheet.tsx"), /max-h-\[92dvh\]/);
  for (const file of SHEET_PANEL_FILES) {
    const source = read(file);
    assert.match(source, /<DockedPanel /, file);
    assert.doesNotMatch(source, /max-h-/, file);
  }
});

test("P4 page modals route max-h literals through MODAL.maxHeight tokens", () => {
  const offenders = [];
  for (const file of PAGE_MODAL_FILES) {
    const source = read(file);
    if (/max-h-\[(?:85|90)vh\]/.test(source)) offenders.push(file);
    if (!/MODAL\.maxHeight\.(?:md|lg)/.test(source)) {
      offenders.push(`${file} (missing MODAL.maxHeight reference)`);
    }
  }
  assert.deepEqual(offenders.sort(), []);
});
