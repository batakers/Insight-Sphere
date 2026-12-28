import assert from "node:assert/strict";
import test from "node:test";

// Shift & kas (SPEC 7 Tahap 2, "Manajemen Kas"): aturan halaman diuji lewat
// helper murni yang juga dipakai halaman, terhadap data tetap dengan jawaban
// yang dihitung tangan. Hari ini di data: Jumat 18 Des 2026 (WIB).

const {
  DEFAULT_SHIFT_FILTER,
  branchChoices,
  buildPettyRows,
  buildShiftRows,
  filterShifts,
  isFiltered,
  openDifference,
  parseDay,
  shiftEmptyKind,
  shiftScreen,
  summarizePetty,
  summarizeShifts,
  tabCounts,
  todayWib,
} = await import("../../src/app/lib/shift-kas-view.ts");

const TODAY = "2026-12-18";

const NAMES = { "u-dimas": "Dimas Prasetyo", "u-wulan": "Wulan Sari", "u-ayu": "ayu" };
const BRANCH_NAMES = { 1: "Cempaka Putih", 2: "Rawamangun", 5: "Bekasi Barat" };
const branches = [
  { store_nbr: 1, name: "Cempaka Putih", is_active: true },
  { store_nbr: 2, name: "Rawamangun", is_active: true },
  { store_nbr: 5, name: "Bekasi Barat", is_active: true },
  { store_nbr: 9, name: "Cabang Lama", is_active: false },
];

const base = (id, cashier, store, start, opening) => ({
  id,
  cashier_id: cashier,
  cashier_name: NAMES[cashier] ?? null,
  store_nbr: store,
  branch_name: BRANCH_NAMES[store] ?? null,
  start_time: start,
  end_time: null,
  opening_balance: opening,
  cash_sales: null,
  petty_income: null,
  petty_expense: null,
  cash_refunds: null,
  qris_sales: null,
  expected_closing_balance: null,
  actual_closing_balance: null,
  difference: null,
  counted_at: null,
  count_attempts: 0,
  first_difference: null,
  last_blind_difference: null,
  difference_to_explain: null,
  earlier_differences: [],
  difference_note: null,
  status: "open",
  checked_by_name: null,
  checked_at: null,
});
const closed = (id, cashier, store, start, end, opening, expected, actual) => ({
  ...base(id, cashier, store, start, opening),
  end_time: end,
  cash_sales: expected - opening,
  petty_income: 0,
  petty_expense: 0,
  cash_refunds: 0,
  qris_sales: 0,
  expected_closing_balance: expected,
  actual_closing_balance: actual,
  difference: actual - expected,
  counted_at: end,
  count_attempts: 1,
  first_difference: actual - expected,
  last_blind_difference: actual - expected,
  difference_to_explain: actual - expected,
  status: "closed",
});
const open = base;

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
  buildShiftRows({ sessions: input, day, today: TODAY });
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
    initial: "D",
    storeNbr: 2,
    branch: "Rawamangun",
    open: false,
    startDay: "2026-12-18",
    startMinutes: 478, // 07.58
    endDay: "2026-12-18",
    endMinutes: 842, // 14.02
    opening: 300_000,
    // Bahan `moneyLines` (shift-cash.test.mjs) untuk rincian di panel.
    money: { opening_balance: 300_000, cash_sales: 1_000_000, petty_income: 0, petty_expense: 0, cash_refunds: 0 },
    qris: 0,
    expected: 1_300_000,
    counted: 1_255_000,
    difference: -45_000,
    countPending: false,
    before: [],
    recount: null,
    note: null,
    check: null,
  });
});

test("baris: akun dan cabang yang tidak dikenal server tetap jujur", () => {
  const rows = build();
  assert.equal(rows.find((row) => row.id === "s-ayu").initial, "A");
  const lost = rows.find((row) => row.id === "s-lupa");
  assert.equal(lost.cashier, null);
  assert.equal(lost.initial, "?");
  assert.equal(lost.branch, null);
  assert.equal(lost.storeNbr, 77);
});

test("shift buka: angka yang belum ada tetap null, bukan nol", () => {
  const ayu = build().find((row) => row.id === "s-ayu");
  assert.equal(ayu.open, true);
  for (const key of ["endDay", "endMinutes", "qris", "expected", "counted", "difference"]) {
    assert.equal(ayu[key], null, key);
  }
  assert.equal(ayu.money.cash_sales, null);
});

test("shift yang dihitung tapi belum ditutup: selisih sementara tidak dianggap selisih", () => {
  const counted = {
    ...sessions[0],
    cash_sales: 100_000,
    petty_expense: 0,
    expected_closing_balance: 400_000,
    actual_closing_balance: 390_000,
    difference: -10_000,
    counted_at: "2026-12-18T07:00:00Z",
    count_attempts: 1,
    first_difference: -10_000,
  };
  const [row] = build(TODAY, [counted]);
  assert.equal(row.countPending, true);
  assert.equal(row.expected, 400_000, "pemilik tetap melihat saldo seharusnya");
  assert.equal(row.counted, null);
  assert.equal(row.difference, null);
  assert.equal(tabCounts([row]).difference, 0);
});

test("hitung ulang: hitungan pertama dan terakhir berdampingan, supaya salah ketik beda dari uang kurang", () => {
  const recounted = { ...sessions[2], count_attempts: 3, first_counted_balance: 0, first_counted_difference: -145_000 };
  const [row] = build(TODAY, [recounted]);
  assert.deepEqual(row.recount, {
    attempts: 3,
    first: { counted: 0, difference: -145_000 },
    last: { counted: row.counted, difference: row.difference },
  });
  assert.equal(build(TODAY, [sessions[2]])[0].recount, null, "sekali hitung tidak perlu penjelasan");
  const old = { ...recounted, first_counted_balance: null, first_counted_difference: null };
  assert.equal(build(TODAY, [old])[0].recount.first, null, "shift lama tidak menyimpan hitungan pertamanya");
  const open = { ...recounted, status: "open", end_time: null };
  assert.equal(build(TODAY, [open])[0].recount, null, "shift buka masih bisa dihitung lagi");
});

test("hitungan yang meleset satu rupiah tetap menampilkan selisih yang lebih besar dari hitungan pertama", () => {
  const nearly = { ...sessions[2], difference: -1, count_attempts: 2, earlier_differences: [-50_000] };
  const [row] = build(TODAY, [nearly]);
  assert.deepEqual([row.difference, row.before, openDifference(row)], [-1, [-50_000], -50_000]);
  const [both] = build(TODAY, [{ ...nearly, difference: -20_000, earlier_differences: [9_900_000] }]);
  assert.deepEqual([both.difference, both.before], [-20_000, [9_900_000]], "kelebihan yang diketik tidak menggantikan kekurangannya");
});

test("hitungan yang baru cocok setelah saldonya terlihat masuk Ada selisih, dengan angka awalnya", () => {
  const match = { ...sessions[2], difference: 0, count_attempts: 2 };
  const [row] = build(TODAY, [{ ...match, earlier_differences: [-20_000] }]);
  assert.deepEqual([row.difference, row.before], [0, [-20_000]]);
  assert.equal(tabCounts([row]).difference, 1);
  const [honest] = build(TODAY, [match]);
  assert.deepEqual([honest.before, tabCounts([honest]).difference], [[], 0]);
});

test("catatan selisih dan siapa yang memeriksa", () => {
  const [row] = build(TODAY, [
    {
      ...sessions[1],
      difference_note: "Salah kembalian",
      checked_by_name: "Sari Pemilik",
      checked_at: "2026-12-18T08:05:00Z",
    },
  ]);
  assert.equal(row.note, "Salah kembalian");
  assert.deepEqual(row.check, { by: "Sari Pemilik", day: "2026-12-18", minutes: 905 }); // 15.05 WIB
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
  assert.equal(isFiltered({ ...DEFAULT_SHIFT_FILTER, storeNbr: 1 }), false, "cabang adalah dasar hitungan (SPEC 4.5)");
});

test("pilihan cabang: cabang aktif, cabang di daftar, dan cabang yang sedang dipilih", () => {
  const names = (list) => list.map((item) => item.name ?? item.storeNbr);
  // Cabang Lama nonaktif dan tanpa shift: tidak ditawarkan.
  assert.deepEqual(names(branchChoices(branches, build(), null)), ["Bekasi Barat", "Cempaka Putih", "Rawamangun", 77]);
  // Pindah hari: pilihan yang sedang dipakai tidak hilang dari daftar.
  // Kasir tidak memuat daftar cabang; namanya dari shift itu sendiri.
  assert.deepEqual(names(branchChoices([], build().filter((row) => row.storeNbr === 2), null)), ["Rawamangun"]);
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
});

const petty = (id, store, time, type, amount, by = "Ayu") => ({
  id,
  cash_session_id: "s-ayu",
  amount,
  description: `Catatan ${id}`,
  type,
  created_at: time,
  recorded_by_name: by,
  store_nbr: store,
  branch_name: BRANCH_NAMES[store] ?? null,
});
const pettyItems = [
  petty("p-1", 1, "2026-12-18T02:10:00Z", "expense", 15_000),
  petty("p-3", 2, "2026-12-18T05:00:00Z", "income", 50_000, null),
  petty("p-2", 1, "2026-12-18T04:30:00Z", "expense", 25_500),
];

test("kas kecil: terbaru dulu, uang keluar bertanda minus, dan mengikuti pilihan cabang", () => {
  const rows = buildPettyRows(pettyItems, null);
  assert.deepEqual(ids(rows), ["p-3", "p-2", "p-1"]);
  assert.deepEqual(rows[2], {
    id: "p-1",
    sessionId: "s-ayu",
    day: "2026-12-18",
    minutes: 550, // 09.10
    description: "Catatan p-1",
    storeNbr: 1,
    branch: "Cempaka Putih",
    by: "Ayu",
    amount: -15_000,
  });
  assert.equal(rows[0].amount, 50_000);
  assert.equal(rows[0].by, null);
  assert.deepEqual(ids(buildPettyRows(pettyItems, 1)), ["p-2", "p-1"]);
  // Keluar 15.000 + 25.500, masuk 50.000: tidak dijumlahkan jadi satu angka.
  assert.deepEqual(summarizePetty(rows), { count: 3, expense: 40_500, income: 50_000 });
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
