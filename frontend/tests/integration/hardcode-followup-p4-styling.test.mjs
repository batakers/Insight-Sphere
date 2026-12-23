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
  // Pergerakan stok (Tahap 2): the form sheet is in components/pergerakan/.
  "src/app/components/pergerakan/RecordPanel.tsx",
  // Riwayat transaksi (Tahap 2): the detail sheet is in components/riwayat/.
  "src/app/components/riwayat/RiwayatPanel.tsx",
  // Pengguna (Tahap 2): the page has no modal any more; the detail sheet moved
  // to components/pengguna/ and takes its phone max height from MODAL.maxHeight.
  "src/app/components/pengguna/PenggunaPanel.tsx",
];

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
