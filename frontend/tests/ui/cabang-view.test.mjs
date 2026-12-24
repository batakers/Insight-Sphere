import assert from "node:assert/strict";
import test from "node:test";

// T2-24: aturan halaman Cabang, tanpa React.

const view = await import("../../src/app/lib/cabang-view.ts");

const branch = (patch) => ({
  id: "b-1",
  store_nbr: 1,
  ml_store_nbr: 44,
  branch_code: "CPT",
  name: "Cempaka Putih",
  address: "Jl. Letjen Suprapto 60",
  phone: "(021) 424-4000",
  email: null,
  opening_time: "08:00:00",
  closing_time: "20:00:00",
  is_active: true,
  created_at: "2026-01-02T03:00:00Z",
  updated_at: "2026-01-02T03:00:00Z",
  deleted_at: null,
  active_user_count: 3,
  ...patch,
});

const ROWS = [
  branch({ id: "b-4", store_nbr: 4, name: "Matraman", branch_code: "MTR", address: "Jl. Matraman 10", is_active: false, active_user_count: 0 }),
  branch({}),
  branch({ id: "b-2", store_nbr: 2, name: "Rawamangun", branch_code: "RWM", address: "Jl. Pemuda 5", active_user_count: 2 }),
];

test("daftar terurut menurut nomor cabang; tab dan pencarian menyaring nama, kode, dan alamat", () => {
  const rows = view.sortBranches(ROWS);
  const nbrs = (filter) => view.filterBranches(rows, filter).map((row) => row.store_nbr);
  assert.deepEqual(nbrs({ tab: "all", query: "" }), [1, 2, 4]);
  assert.deepEqual(nbrs({ tab: "active", query: "" }), [1, 2]);
  assert.deepEqual(nbrs({ tab: "inactive", query: "" }), [4]);
  assert.deepEqual(nbrs({ tab: "all", query: "rawa" }), [2]);
  assert.deepEqual(nbrs({ tab: "all", query: " cpt " }), [1]);
  assert.deepEqual(nbrs({ tab: "all", query: "PEMUDA" }), [2]);
  assert.deepEqual(nbrs({ tab: "active", query: "matraman" }), []);
  assert.deepEqual(view.tabCounts(rows), { all: 3, active: 2, inactive: 1 });
});

test("ringkasan menghitung cabang dan pegawai; pegawai kosong kalau server tidak mengirimnya", () => {
  assert.deepEqual(view.summarize(ROWS), { active: 2, inactive: 1, staff: 5 });
  assert.deepEqual(view.summarize([branch({ active_user_count: null })]), { active: 1, inactive: 0, staff: null });
});

test("jam buka hanya tampil kalau buka dan tutup sama-sama ada", () => {
  assert.equal(view.hoursText("08:00:00", "20:30:00", "ID"), "08.00–20.30");
  assert.equal(view.hoursText("08:00:00", "20:30:00", "EN"), "08:00–20:30");
  assert.equal(view.hoursText("08:00:00", null, "ID"), null);
  assert.equal(view.hoursText(null, null, "ID"), null);
});

test("tanggal memakai WIB, juga kalau server tidak menulis zonanya", () => {
  assert.equal(view.dayText("2026-12-01T18:00:00Z", "ID"), "2 Des 2026");
  assert.equal(view.dayText("2026-12-01T18:00:00", "ID"), "2 Des 2026");
  assert.equal(view.dayText("rusak", "ID"), "");
});

test("alasan layar kosong", () => {
  const rows = view.sortBranches(ROWS);
  assert.equal(view.cabangEmptyKind([], { tab: "all", query: "" }, 0), "store");
  assert.equal(view.cabangEmptyKind(rows, { tab: "all", query: "zzz" }, 0), "filter");
  assert.equal(view.cabangEmptyKind(rows.slice(0, 2), { tab: "inactive", query: "" }, 0), "tab");
  assert.equal(view.cabangEmptyKind(rows, { tab: "all", query: "" }, 3), null);
});

test("nomor cabang baru disarankan satu di atas nomor terbesar, termasuk yang nonaktif", () => {
  assert.equal(view.emptyForm(ROWS).storeNbr, "5");
  assert.equal(view.emptyForm([]).storeNbr, "1");
});

test("formulir: yang wajib, jam berpasangan, email, dan nomor", () => {
  const form = { ...view.formOf(branch({})) };
  assert.deepEqual(view.formErrors(form), {});
  assert.deepEqual(Object.keys(view.formErrors({ ...form, code: " ", name: "", address: "" })), ["code", "name", "address"]);
  assert.deepEqual(view.formErrors({ ...form, opening: "" }), { hours: "pair" });
  assert.deepEqual(view.formErrors({ ...form, opening: "08:00", closing: "08:00" }), { hours: "same" });
  assert.deepEqual(view.formErrors({ ...form, opening: "", closing: "" }), {});
  assert.deepEqual(view.formErrors({ ...form, email: "bukan-email" }), { email: "invalid" });
  for (const phone of ["abc!!", "123", "0812 3456 7890 1234 5678"]) {
    assert.deepEqual(view.formErrors({ ...form, phone }), { phone: "invalid" }, phone);
  }
  assert.deepEqual(view.formErrors({ ...form, phone: "+62 812-0000-0000" }), {});
  for (const storeNbr of ["", "0", "-1", "1.5", "a"]) {
    assert.deepEqual(view.formErrors({ ...form, storeNbr }), { storeNbr: "invalid" }, storeNbr);
  }
});

test("mengubah cabang hanya mengirim yang berubah, dan tidak pernah nomornya", () => {
  const current = branch({});
  const form = view.formOf(current);
  assert.deepEqual(view.updateRequest(form, current), {});
  assert.deepEqual(
    view.updateRequest({ ...form, storeNbr: "9", closing: "21:00", phone: " ", mlStore: "", name: " Cempaka " }, current),
    { name: "Cempaka", phone: null, closing_time: "21:00", ml_store_nbr: null },
  );
});

test("cabang baru selalu mengirim acuan AI, juga saat kosong", () => {
  const form = { ...view.emptyForm(ROWS), code: "bks", name: "Bekasi", address: "Jl. A 1" };
  assert.deepEqual(view.createRequest(form), {
    store_nbr: 5,
    ml_store_nbr: null,
    branch_code: "bks",
    name: "Bekasi",
    address: "Jl. A 1",
    phone: null,
    email: null,
    opening_time: null,
    closing_time: null,
  });
  assert.equal(view.createRequest({ ...form, mlStore: "44" }).ml_store_nbr, 44);
});

test("riwayat: satu baris per perubahan; jam ditulis seperti di layar, nilai kosong tetap terbaca", () => {
  const event = (patch) => ({ id: "e", event_type: "BRANCH_UPDATED", timestamp: "2026-12-01T03:00:00Z", actor_name: "Sari", changes: [], ...patch });
  const lines = view.historyLines(
    [
      event({
        id: "e3",
        changes: [
          { field: "closing_time", old: "20:00:00", new: "21:00:00" },
          { field: "ml_store_nbr", old: null, new: 44 },
          { field: "updated_at", old: "x", new: "y" },
        ],
      }),
      event({ id: "e2", event_type: "BRANCH_DEACTIVATED", actor_name: null }),
      event({ id: "e1", event_type: "BRANCH_CREATED" }),
    ],
    "ID",
  );
  assert.deepEqual(
    lines.map(({ kind, field, from, to, actor }) => ({ kind, field, from, to, actor })),
    [
      { kind: "change", field: "closing_time", from: "20.00", to: "21.00", actor: "Sari" },
      { kind: "change", field: "ml_store_nbr", from: null, to: "#44", actor: "Sari" },
      { kind: "deactivated", field: null, from: null, to: null, actor: null },
      { kind: "created", field: null, from: null, to: null, actor: "Sari" },
    ],
  );
  assert.equal(new Set(lines.map((line) => line.key)).size, lines.length);
});

test("penolakan server dibaca dari kodenya", () => {
  const code = (status, name) => view.classifyBranchError({ status, detail: name ? { code: name } : "x" });
  assert.equal(code(409, "BRANCH_STORE_NBR_EXISTS"), "number_taken");
  assert.equal(code(409, "BRANCH_CODE_EXISTS"), "code_taken");
  assert.equal(code(409, "BRANCH_HAS_ACTIVE_USERS"), "has_staff");
  assert.equal(code(404, "ML_STORE_NOT_FOUND"), "ml_store_gone");
  assert.equal(code(404), "not_found");
  assert.equal(code(403), "forbidden");
  assert.equal(code(401), "session");
  assert.equal(code(422), "invalid_input");
  assert.equal(code(0), "network");
  assert.equal(code(500), "server");
});
