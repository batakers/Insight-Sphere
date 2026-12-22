import assert from "node:assert/strict";
import test from "node:test";

// Shift & kas (SPEC 7 Tahap 2, "Manajemen Kas"): aturan halaman diuji lewat
// helper murni yang juga dipakai halaman, terhadap data tetap dengan jawaban
// yang dihitung tangan. Hari ini di data: Jumat 18 Des 2026 (WIB).

const {
  DEFAULT_SHIFT_FILTER,
  SHIFT_RULES,
  branchChoices,
  buildShiftRows,
  filterShifts,
  isFiltered,
  parseDay,
  shiftEmptyKind,
  shiftScreen,
  summarizeShifts,
  tabCounts,
  todayWib,
  windowStartMs,
} = await import("../../src/app/lib/shift-kas-view.ts");

const TODAY = "2026-12-18";

const users = [
  { id: "u-dimas", full_name: "Dimas Prasetyo", username: "dimas" },
  { id: "u-wulan", full_name: "Wulan Sari", username: "wulan" },
  { id: "u-ayu", full_name: "  ", username: "ayu" },
];
const branches = [
  { store_nbr: 1, name: "Cempaka Putih", is_active: true },
  { store_nbr: 2, name: "Rawamangun", is_active: true },
  { store_nbr: 5, name: "Bekasi Barat", is_active: true },
  { store_nbr: 9, name: "Cabang Lama", is_active: false },
];

const closed = (id, cashier, store, start, end, opening, expected, actual) => ({
  id,
  cashier_id: cashier,
  store_nbr: store,
  store_id: null,
  start_time: start,
  end_time: end,
  opening_balance: opening,
  expected_closing_balance: expected,
  actual_closing_balance: actual,
  difference: actual - expected,
  status: "closed",
});
const open = (id, cashier, store, start, opening) => ({
  id,
  cashier_id: cashier,
  store_nbr: store,
  store_id: null,
  start_time: start,
  end_time: null,
  opening_balance: opening,
  expected_closing_balance: null,
  actual_closing_balance: null,
  difference: null,
  status: "open",
});

// Urutan API: mulai terbaru dulu.
const sessions = [
  open("s-ayu", "u-ayu", 1, "2026-12-18T01:02:00Z", 300_000), // 08.02 WIB
  closed("s-dimas", "u-dimas", 2, "2026-12-18T00:58:00Z", "2026-12-18T07:02:00Z", 300_000, 1_300_000, 1_255_000),
  closed("s-wulan", "u-wulan", 5, "2026-12-18T00:50:00Z", "2026-12-18T06:30:00Z", 200_000, 1_084_000, 1_084_000),
  // Shift malam: mulai Kamis 22.00 WIB, tutup Jumat 02.00 WIB.
  closed("s-malam", "u-wulan", 5, "2026-12-17T15:00:00Z", "2026-12-17T19:00:00Z", 200_000, 500_000, 510_000),
  // Selesai seluruhnya Kamis.
  closed("s-kamis", "u-dimas", 2, "2026-12-17T01:00:00Z", "2026-12-17T08:00:00Z", 300_000, 900_000, 900_000),
  // Lupa ditutup sejak Selasa, kasir tidak ada di daftar pengguna.
  open("s-lupa", "u-hilang", 77, "2026-12-15T02:00:00Z", 100_000),
];

const build = (day = TODAY, input = sessions) =>
  buildShiftRows({ sessions: input, users, branches, day, today: TODAY });
const ids = (rows) => rows.map((row) => row.id);

test("hari ini: shift yang berjalan di hari itu, termasuk shift malam dan yang lupa ditutup", () => {
  assert.deepEqual(ids(build()).sort(), ["s-ayu", "s-dimas", "s-lupa", "s-malam", "s-wulan"]);
});

test("hari lalu: hanya shift yang menyentuh hari itu", () => {
  // Kamis 17 Des: shift malam mulai 22.00, shift Dimas, dan yang lupa ditutup.
  assert.deepEqual(ids(build("2026-12-17")).sort(), ["s-kamis", "s-lupa", "s-malam"]);
  assert.deepEqual(ids(build("2026-12-14")), []);
});

test("urutan: selisih terbesar dulu, lalu yang ditutup, lalu yang masih buka", () => {
  // |−45.000| > |+10.000| > ditutup pas > buka (paling lama dulu).
  assert.deepEqual(ids(build()), ["s-dimas", "s-malam", "s-wulan", "s-lupa", "s-ayu"]);
});

test("baris: nama, cabang, jam WIB, dan uang dari server", () => {
  const dimas = build().find((row) => row.id === "s-dimas");
  assert.deepEqual(dimas, {
    id: "s-dimas",
    cashier: "Dimas Prasetyo",
    username: "dimas",
    initial: "D",
    storeNbr: 2,
    branch: "Rawamangun",
    open: false,
    startDay: "2026-12-18",
    startMinutes: 478, // 07.58
    endDay: "2026-12-18",
    endMinutes: 842, // 14.02
    opening: 300_000,
    movement: 1_000_000, // 1.300.000 − 300.000
    expected: 1_300_000,
    counted: 1_255_000,
    difference: -45_000,
  });
});

test("baris: nama kosong memakai username, akun dan cabang tak dikenal tetap jujur", () => {
  const rows = build();
  const ayu = rows.find((row) => row.id === "s-ayu");
  assert.equal(ayu.cashier, "ayu");
  assert.equal(ayu.initial, "A");
  const lost = rows.find((row) => row.id === "s-lupa");
  assert.equal(lost.cashier, null);
  assert.equal(lost.initial, "?");
  assert.equal(lost.branch, null);
  assert.equal(lost.storeNbr, 77);
});

test("shift buka: angka yang belum ada tetap null, bukan nol", () => {
  const ayu = build().find((row) => row.id === "s-ayu");
  assert.equal(ayu.open, true);
  for (const key of ["endDay", "endMinutes", "movement", "expected", "counted", "difference"]) {
    assert.equal(ayu[key], null, key);
  }
});

test("selisih dibulatkan ke rupiah: sisa pecahan float bukan selisih, dan tidak pernah −0", () => {
  const [row] = build(TODAY, [{ ...sessions[2], difference: -0.0000001 }]);
  assert.ok(Object.is(row.difference, 0));
  assert.equal(tabCounts([row]).difference, 0);
});

test("halaman API yang bergeser tidak menggandakan shift", () => {
  assert.equal(build(TODAY, [sessions[1], sessions[1]]).length, 1);
});

test("angka tab dan baris keterangan", () => {
  const rows = build();
  assert.deepEqual(tabCounts(rows), { all: 5, open: 2, closed: 3, difference: 2 });
  // Cabang 1, 2, 5, 77.
  assert.deepEqual(summarizeShifts(rows), { shifts: 5, branches: 4, open: 2, closed: 3 });
});

test("filter: tab, cari kasir, dan cabang", () => {
  const rows = build();
  const by = (patch) => ids(filterShifts(rows, { ...DEFAULT_SHIFT_FILTER, ...patch }));
  assert.deepEqual(by({ tab: "open" }), ["s-lupa", "s-ayu"]);
  assert.deepEqual(by({ tab: "closed" }), ["s-dimas", "s-malam", "s-wulan"]);
  assert.deepEqual(by({ tab: "difference" }), ["s-dimas", "s-malam"]);
  assert.deepEqual(by({ query: "  WULAN " }), ["s-malam", "s-wulan"]);
  assert.deepEqual(by({ query: "dimas" }), ["s-dimas"]);
  assert.deepEqual(by({ storeNbr: 5, tab: "difference" }), ["s-malam"]);
  assert.equal(isFiltered(DEFAULT_SHIFT_FILTER), false);
  assert.equal(isFiltered({ ...DEFAULT_SHIFT_FILTER, tab: "open" }), false, "tab bukan filter");
  assert.equal(isFiltered({ ...DEFAULT_SHIFT_FILTER, query: " a" }), true);
  assert.equal(isFiltered({ ...DEFAULT_SHIFT_FILTER, storeNbr: 1 }), true);
});

test("pilihan cabang: cabang aktif, cabang di daftar, dan cabang yang sedang dipilih", () => {
  const names = (list) => list.map((item) => item.name ?? item.storeNbr);
  // Cabang Lama nonaktif dan tanpa shift: tidak ditawarkan.
  assert.deepEqual(names(branchChoices(branches, build(), null)), ["Bekasi Barat", "Cempaka Putih", "Rawamangun", 77]);
  // Pindah hari: pilihan yang sedang dipakai tidak hilang dari daftar.
  assert.deepEqual(names(branchChoices(branches, [], 9)), [
    "Bekasi Barat",
    "Cabang Lama",
    "Cempaka Putih",
    "Rawamangun",
  ]);
});

test("tanggal: hanya tanggal nyata sampai hari ini", () => {
  assert.equal(parseDay("2026-12-17", TODAY), "2026-12-17");
  assert.equal(parseDay(TODAY, TODAY), TODAY);
  assert.equal(parseDay("2026-12-19", TODAY), null, "besok");
  assert.equal(parseDay("0002-12-18", TODAY), null, "tahun belum selesai diketik");
  assert.equal(parseDay("2026-02-31", TODAY), null);
  assert.equal(parseDay("", TODAY), null);
});

test("waktu WIB: hari berganti pukul 17.00 UTC", () => {
  assert.equal(todayWib(Date.parse("2026-12-18T16:59:59Z")), "2026-12-18");
  assert.equal(todayWib(Date.parse("2026-12-18T17:00:00Z")), "2026-12-19");
  // 30 hari sebelum Jumat 18 Des 00.00 WIB.
  assert.equal(SHIFT_RULES.lookbackDays, 30);
  assert.equal(new Date(windowStartMs(TODAY)).toISOString(), "2026-11-17T17:00:00.000Z");
});

test("keadaan kosong dan layar", () => {
  const rows = build();
  assert.equal(shiftEmptyKind([], DEFAULT_SHIFT_FILTER, 0), "day");
  assert.equal(shiftEmptyKind(rows, { ...DEFAULT_SHIFT_FILTER, query: "zzz" }, 0), "filter");
  assert.equal(shiftEmptyKind(rows, { ...DEFAULT_SHIFT_FILTER, tab: "difference" }, 0), "tab");
  assert.equal(shiftEmptyKind(rows, DEFAULT_SHIFT_FILTER, 5), null);

  assert.equal(shiftScreen({ hasData: false, isLoading: true, isError: false }), "loading");
  assert.equal(shiftScreen({ hasData: false, isLoading: false, isError: true }), "error");
  assert.equal(shiftScreen({ hasData: true, isLoading: false, isError: true }), "data");
});
