import assert from "node:assert/strict";
import test from "node:test";

// Buka shift, hitung laci, dan kas kecil (SPEC 4.3): aturan murni yang dipakai
// dialog di Kasir dan halaman Shift & kas.

const {
  DENOMINATIONS,
  EMPTY_COUNT,
  classifyShiftError,
  countTotal,
  emptyPettyForm,
  moneyLines,
  needsNote,
  nextRupiah,
  nextSheets,
  parseRupiah,
  pettyErrors,
  pettyPayload,
  resumeStep,
} = await import("../../src/app/lib/shift-cash.ts");

test("pecahan rupiah dari yang terbesar, seperti di papan", () => {
  assert.deepEqual([...DENOMINATIONS], [100_000, 50_000, 20_000, 10_000, 5_000, 2_000, 1_000]);
});

test("hitungan: lembar kali pecahan ditambah koin", () => {
  // 10 × 100.000 + 4 × 50.000 + 3 × 2.000 + koin 3.500 = 1.209.500
  assert.equal(countTotal({ sheets: { 100000: "10", 50000: "4", 2000: "3" }, coins: "3500" }), 1_209_500);
});

test("hitungan kosong bukan nol; laci kosong ditulis 0", () => {
  assert.equal(countTotal(EMPTY_COUNT), null);
  assert.equal(countTotal({ sheets: { 100000: "" }, coins: "" }), null);
  assert.equal(countTotal({ sheets: {}, coins: "0" }), 0);
});

test("isian rupiah: hanya angka, tanpa nol di depan, dan tidak lewat batas server", () => {
  assert.equal(nextRupiah("", `Rp\u0020300.000`), "300000");
  assert.equal(nextRupiah("30", "030"), "30");
  assert.equal(nextRupiah("", "0"), "0");
  assert.equal(nextRupiah("5", ""), "");
  assert.equal(nextRupiah("1000000000", "10000000001"), "1000000000", "lebih dari 1 miliar diabaikan");
  assert.equal(parseRupiah(""), null);
  assert.equal(parseRupiah("0"), 0);
  assert.equal(parseRupiah("300000"), 300_000);
});

test("isian lembar: paling banyak 4 angka, jadi scan barcode tidak masuk hitungan", () => {
  assert.equal(nextSheets("12", "123"), "123");
  assert.equal(nextSheets("12", "8991234567890"), "12");
  assert.equal(nextSheets("1", "1a"), "1");
});

const shift = (patch) => ({
  opening_balance: 300_000,
  cash_sales: 1_000_000,
  petty_income: 0,
  petty_expense: 45_000,
  cash_refunds: 0,
  qris_sales: 250_000,
  expected_closing_balance: 1_255_000,
  actual_closing_balance: 1_210_000,
  difference: -45_000,
  status: "open",
  counted_at: "2026-12-22T07:00:00Z",
  ...patch,
});

test("rincian uang: kas awal, penjualan tunai, kas kecil; QRIS tidak ikut", () => {
  assert.deepEqual(moneyLines(shift()), [
    { key: "opening", amount: 300_000 },
    { key: "cash_sales", amount: 1_000_000 },
    { key: "petty_expense", amount: -45_000 },
  ]);
  assert.deepEqual(moneyLines(shift({ petty_income: 20_000 })).map((line) => line.key), [
    "opening",
    "cash_sales",
    "petty_income",
    "petty_expense",
  ]);
  const total = moneyLines(shift({ petty_income: 20_000 })).reduce((sum, line) => sum + line.amount, 0);
  assert.equal(total, 1_275_000);
});

test("rincian uang: refund tunai mengurangi laci, dan hanya tampil kalau ada", () => {
  const lines = moneyLines(shift({ cash_refunds: 20_000 }));
  assert.deepEqual(lines.at(-1), { key: "cash_refunds", amount: -20_000 });
  assert.equal(moneyLines(shift()).some((line) => line.key === "cash_refunds"), false);
});

test("hitung buta: tanpa rincian dari server tidak ada baris selain kas awal", () => {
  const blind = shift({ cash_sales: null, petty_income: null, petty_expense: null, cash_refunds: null, qris_sales: null });
  assert.deepEqual(moneyLines(blind), [{ key: "opening", amount: 300_000 }]);
});

test("catatan wajib hanya kalau ada selisih satu rupiah atau lebih", () => {
  assert.equal(needsNote(-45_000), true);
  assert.equal(needsNote(1), true);
  assert.equal(needsNote(0), false);
  assert.equal(needsNote(-0.0000001), false);
  assert.equal(needsNote(null), false);
});

test("tutup shift lanjut dari hasil hitungan yang masih berlaku", () => {
  assert.equal(resumeStep(shift()), "result");
  assert.equal(resumeStep(shift({ counted_at: null })), "count");
});

const detail = (code) => ({ detail: { code, message: "x" } });

test("jawaban server diterjemahkan ke pesan yang bisa ditindaklanjuti", () => {
  assert.equal(classifyShiftError(409, detail("SHIFT_SUDAH_BUKA")), "already_open");
  assert.equal(classifyShiftError(409, detail("SHIFT_SUDAH_DITUTUP")), "already_closed");
  assert.equal(classifyShiftError(409, detail("UANG_BELUM_DIHITUNG")), "count_again");
  assert.equal(classifyShiftError(400, detail("CATATAN_WAJIB")), "note_required");
  assert.equal(classifyShiftError(400, detail("CABANG_TIDAK_BISA_DIPAKAI")), "branch");
  assert.equal(classifyShiftError(409, detail("CATATAN_SUDAH_DIPAKAI")), "already_saved");
  assert.equal(classifyShiftError(404, detail("SHIFT_TIDAK_DITEMUKAN")), "not_found");
  assert.equal(classifyShiftError(403, { detail: "Akses Ditolak" }), "forbidden");
  assert.equal(classifyShiftError(422, { detail: [] }), "invalid_input");
  assert.equal(classifyShiftError(0, null), "network");
  assert.equal(classifyShiftError(503, null), "network");
  assert.equal(classifyShiftError(500, null), "server");
});

test("kas kecil: shift, jumlah, dan keperluan wajib; spasi di ujung dibuang", () => {
  const form = emptyPettyForm("shift-1");
  assert.equal(form.type, "expense");
  assert.deepEqual(pettyErrors(form), { amount: true, description: true });
  assert.deepEqual(pettyErrors({ ...emptyPettyForm(null), amount: "0", description: "  " }), {
    sessionId: true,
    amount: true,
    description: true,
  });
  assert.equal(pettyPayload(form, "c-1"), null);
  assert.deepEqual(pettyPayload({ ...form, amount: "15000", description: "  Es batu " }, "c-1"), {
    cash_session_id: "shift-1",
    amount: 15_000,
    description: "Es batu",
    type: "expense",
    client_id: "c-1",
  });
});
