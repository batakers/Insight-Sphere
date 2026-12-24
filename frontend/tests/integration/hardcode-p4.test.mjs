import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");

const tablePages = [
  "src/app/components/pages/CashManagementPage.tsx",
  "src/app/components/pages/DashboardPage.tsx",
  "src/app/components/pages/InventarisPage.tsx",
  "src/app/components/pages/LaporanPage.tsx",
  "src/app/components/laporan/BranchTable.tsx",
  "src/app/components/pages/StockMovementPage.tsx",
  "src/app/components/pages/TransactionHistoryPage.tsx",
  "src/app/components/pages/UserManagementPage.tsx",
  // Pengguna (Tahap 2): the user table moved to components/pengguna/.
  "src/app/components/pengguna/UserTable.tsx",
  // Shift & kas (Tahap 2): the shift table moved to components/shift-kas/.
  "src/app/components/shift-kas/ShiftTable.tsx",
  // Riwayat transaksi (Tahap 2): the table moved to components/riwayat/.
  "src/app/components/riwayat/RiwayatTable.tsx",
  // Pergerakan stok (Tahap 2): the table moved to components/pergerakan/.
  "src/app/components/pergerakan/GerakTable.tsx",
];

test("P4 sticky table columns take their layer from Z", () => {
  const offenders = tablePages.flatMap((file) => {
    const matches = read(file).match(/sticky left-0 z-10/g) ?? [];
    return matches.map((match) => `${file}: ${match}`);
  });
  assert.deepEqual(offenders, []);
});

test("P4 the loading bar and the skeleton have no shadow or radius of their own", () => {
  assert.doesNotMatch(read("src/app/components/ui/LoadingBar.tsx"), /\bshadow-/);
  assert.doesNotMatch(read("src/app/components/ui/skeleton.tsx"), /\brounded-\[/);
});
