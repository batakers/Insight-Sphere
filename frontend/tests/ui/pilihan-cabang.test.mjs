import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

// T2-25: satu pilihan cabang untuk admin dan pemilik, berlaku di semua halaman.

const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");
const scope = await import("../../src/app/lib/branch-scope.ts");
const inventaris = await import("../../src/app/lib/inventaris-view.ts");

const BRANCHES = [
  { store_nbr: 1, name: "Cempaka Putih" },
  { store_nbr: 2, name: "Rawamangun" },
];

test("pilihan tersimpan hanya berlaku untuk akun yang memilihnya", () => {
  const raw = scope.formatScope("user-a", 2);
  assert.equal(scope.parseScope(raw, "user-a"), 2);
  assert.equal(scope.parseScope(raw, "user-b"), null);
  assert.equal(scope.parseScope(raw, null), null);
  assert.equal(scope.parseScope(scope.formatScope("user-a", null), "user-a"), null);
});

test("isi penyimpanan yang rusak dianggap semua cabang", () => {
  for (const raw of [null, "", "{", "5", '{"user":"user-a"}', '{"user":"user-a","store":"2"}', '{"user":"user-a","store":-1}']) {
    assert.equal(scope.parseScope(raw, "user-a"), null, String(raw));
  }
});

test("kasir dan manajer stok selalu memakai cabangnya sendiri", () => {
  assert.deepEqual(scope.resolveScope({ canChoose: false, ownStore: 1, stored: 2, branches: BRANCHES }), {
    picked: null,
    storeNbr: 1,
  });
  assert.deepEqual(scope.resolveScope({ canChoose: false, ownStore: null, stored: 2, branches: BRANCHES }), {
    picked: null,
    storeNbr: null,
  });
});

test("admin dan pemilik memakai pilihannya; cabang yang sudah nonaktif kembali ke semua cabang", () => {
  const pick = (stored, branches) => scope.resolveScope({ canChoose: true, ownStore: 1, stored, branches });
  assert.deepEqual(pick(2, BRANCHES), { picked: 2, storeNbr: 2 });
  assert.deepEqual(pick(null, BRANCHES), { picked: null, storeNbr: null });
  assert.deepEqual(pick(9, BRANCHES), { picked: null, storeNbr: null });
  // Daftar cabang belum datang: jangan membuang pilihan yang mungkin benar.
  assert.deepEqual(pick(2, null), { picked: 2, storeNbr: 2 });
});

test("Kasir memakai cabang shift, lalu pilihan, lalu satu-satunya cabang", () => {
  assert.equal(scope.tillBranch({ shiftStore: 1, storeNbr: 2, branches: BRANCHES }), 1);
  assert.equal(scope.tillBranch({ shiftStore: null, storeNbr: 2, branches: BRANCHES }), 2);
  assert.equal(scope.tillBranch({ shiftStore: null, storeNbr: null, branches: BRANCHES.slice(0, 1) }), 1);
  // Dua cabang tanpa pilihan: barang yang sama akan tampil ganda, jadi belum ada cabang.
  assert.equal(scope.tillBranch({ shiftStore: null, storeNbr: null, branches: BRANCHES }), null);
  assert.equal(scope.tillBranch({ shiftStore: null, storeNbr: null, branches: null }), null);
});

test("Inventaris hanya menampilkan kolom cabang yang dipilih", () => {
  const shown = (access) => inventaris.visibleBranches(BRANCHES, access).map((branch) => branch.store_nbr);
  assert.deepEqual(shown({ storeScoped: false, storeNbr: null, picked: 2 }), [2]);
  assert.deepEqual(shown({ storeScoped: false, storeNbr: null, picked: null }), [1, 2]);
  assert.deepEqual(shown({ storeScoped: false, storeNbr: null }), [1, 2]);
  assert.deepEqual(shown({ storeScoped: true, storeNbr: 1, picked: 2 }), [1]);
});

test("semua halaman operasional memakai pilihan yang sama", () => {
  const pages = "src/app/components/pages";
  for (const file of ["TransactionHistoryPage", "CashManagementPage", "StockMovementPage"]) {
    assert.match(read(`${pages}/${file}.tsx`), /useScopedFilter\(/, file);
  }
  for (const file of ["LaporanPage", "InventarisPage", "PrediksiStokPage", "KasirPage"]) {
    assert.match(read(`${pages}/${file}.tsx`), /useBranchScope\(\)/, file);
  }
  for (const file of ["useBerandaSources", "useStockAlertCount"]) {
    assert.match(read(`src/app/hooks/${file}.ts`), /useBranchScope\(\)/, file);
  }
});

test("Beranda tidak menulis jumlah \"Semua cabang\" kalau yang tampil cuma satu cabang", () => {
  const heat = read("src/app/components/beranda/BranchHeatmapCard.tsx");
  assert.match(heat, /const showTotal = heatmap\.rows\.length > 1;/);
  assert.equal((heat.match(/\{showTotal \? \(/g) ?? []).length, 2, "tabel dan daftar HP");
});

test("pilihan di sidebar adalah kotak pilihan sungguhan, dan nama cabangnya dari server", () => {
  const label = read("src/app/components/BranchLabel.tsx");
  assert.match(label, /<select/);
  assert.match(label, /aria-label=\{t\("shell\.branch\.label"\)\}/);
  assert.match(label, /useBranchScope\(\)/);
  const i18n = read("src/app/i18n.tsx");
  assert.equal((i18n.match(/"shell\.branch\.all_count":/g) ?? []).length, 2, "ID dan EN");
});

// Ditemukan di T2-26: kepala Riwayat dan Shift & kas menulis angka semua cabang padahal satu cabang dipilih.
test("cabang yang dipilih adalah dasar hitungan, bukan saringan daftar", async () => {
  const riwayat = await import("../../src/app/lib/riwayat-view.ts");
  const kas = await import("../../src/app/lib/shift-kas-view.ts");
  const picked = { ...riwayat.DEFAULT_RIWAYAT_FILTER, storeNbr: 3 };
  assert.equal(riwayat.isNarrowed(picked), false);
  assert.equal(riwayat.isNarrowed({ ...picked, query: "F4" }), true);
  assert.equal(riwayat.riwayatEmptyKind({ inDay: 0, matching: 0 }, picked), "filter", "cabang lain mungkin berjualan");
  assert.equal(riwayat.riwayatEmptyKind({ inDay: 0, matching: 0 }, { ...picked, storeNbr: null }), "day");
  assert.equal(riwayat.riwayatEmptyKind({ inDay: 2, matching: 0 }, picked), "tab");

  const rows = [{ storeNbr: 1 }, { storeNbr: 3 }, { storeNbr: 3 }];
  assert.deepEqual(kas.rowsOfBranch(rows, 3), [rows[1], rows[2]]);
  assert.deepEqual(kas.rowsOfBranch(rows, null), rows);
  const shift = { ...kas.DEFAULT_SHIFT_FILTER, storeNbr: 3 };
  assert.equal(kas.isFiltered(shift), false);
  assert.equal(kas.shiftEmptyKind([], shift, 0), "filter");
  assert.equal(kas.shiftEmptyKind([], { ...shift, storeNbr: null }, 0), "day");
});
