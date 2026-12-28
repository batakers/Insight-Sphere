import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

import * as shiftKas from "../../src/app/lib/shift-kas-view.ts";

// Keadaan layar (DESIGN 11): menunggu, kosong, dan gagal terlihat sama di semua halaman.
const root = fileURLToPath(new URL("../../src/app", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");
const button = read("components/ui/button.tsx");
const notes = read("components/Notes.tsx");
const [id, en] = read("i18n.tsx").split("\n  EN: {");
const sources = [root, fileURLToPath(new URL("../../app", import.meta.url))].flatMap((folder) =>
  readdirSync(folder, { recursive: true })
    .map((path) => path.replaceAll("\\", "/"))
    .filter((path) => path.endsWith(".tsx"))
    .map((path) => ({ path, code: readFileSync(join(folder, path), "utf8") })),
);

/** Tanda pembuka setiap <Button …>, juga yang berisi fungsi panah atau JSX di dalam propertinya. */
function buttonTags(code) {
  return [...code.matchAll(/<Button\b/g)].map(({ index }) => {
    let depth = 0;
    for (let at = index; at < code.length; at += 1) {
      if (code[at] === "{") depth += 1;
      else if (code[at] === "}") depth -= 1;
      else if (code[at] === ">" && depth === 0) return code.slice(index, at + 1);
    }
    return code.slice(index);
  });
}

test("tombol yang menunggu server menampilkan putaran, dan ketukan kedua tidak berpengaruh", () => {
  assert.match(button, /busy\?: boolean;/);
  assert.match(button, /aria-busy=\{busy \|\| undefined\}/);
  assert.match(button, /onClick=\{busy \? \(event\) => event\.preventDefault\(\) : onClick\}/, "juga menahan Enter yang mengirim formulir");
  assert.match(button, /<Loader2 data-spinner[^>]*motion-reduce:animate-none/);
  assert.match(button, /\[&_svg:not\(\[data-spinner\]\)\]:hidden/, "putaran menggantikan ikonnya");
});

test("tombol yang menunggu tidak kehilangan fokus, karena ia tidak dimatikan", () => {
  assert.match(button, /aria-disabled=\{busy \|\| undefined\}/);
  assert.doesNotMatch(button, /\sdisabled=\{[^}]*busy/);
});

test("formulir barang, jendela Yakin?, dan Coba lagi memakai tombol itu", () => {
  assert.match(
    read("components/inventaris/BarangForm.tsx"),
    /<Button type="submit" size="lg" busy=\{busy\} busyLabel=\{t\("inventaris\.form\.saving"\)\}>/,
  );
  assert.match(read("components/ConfirmDialog.tsx"), /busy=\{busy\} onClick=\{\(\) => void handleConfirm\(\)\}/);
  assert.match(notes, /onClick=\{onRetry\} busy=\{retrying\}/);
});

test("setiap tombol yang mengirim formulir ke server menampilkan putaran yang sama", () => {
  // Lembar opname dan PIN persetujuan hanya membuka langkah berikutnya; belum ada yang dikirim.
  const local = ["components/opname/OpnameSheet.tsx", "components/profil/ApprovalPinSheet.tsx"];
  let checked = 0;
  for (const { path, code } of sources) {
    if (local.includes(path)) continue;
    for (const tag of buttonTags(code).filter((tag) => tag.includes('type="submit"'))) {
      checked += 1;
      assert.match(tag, /\sbusy=\{/, `${path}: ${tag}`);
    }
  }
  assert.ok(checked >= 15, `hanya ${checked} tombol yang diperiksa`);
});

test("tombol di luar formulir yang menunggu server juga memakai putaran itu", () => {
  const waiting = {
    "components/antrian/QueueDetail.tsx": 2,
    "components/auth/DemoSignIn.tsx": 1,
    "components/cabang/CabangDetail.tsx": 2,
    "components/laporan/DownloadPanel.tsx": 1,
    "components/pages/ImporPage.tsx": 1,
    "components/pages/KasirPage.tsx": 2,
    "components/pengguna/UserDetail.tsx": 4,
    "components/pos/DiscountDialog.tsx": 1,
    "components/restok/RestokBasket.tsx": 1,
    "components/riwayat/RefundDialog.tsx": 2,
    "components/shift/CloseShiftDialog.tsx": 2,
    "components/shift/OpenShiftDialog.tsx": 1,
    "components/shift-kas/ShiftDetail.tsx": 1,
  };
  for (const [path, count] of Object.entries(waiting)) {
    assert.equal(buttonTags(read(path)).filter((tag) => /\sbusy=\{/.test(tag)).length, count, path);
  }
});

test("putaran hanya digambar di satu tempat", () => {
  // Bayar di Kasir punya penjaga sendiri, server demo bangun di catatan, dan pilih berkas bukan tombol.
  const own = ["components/auth/ServerNotice.tsx", "components/pos/CartPanel.tsx", "components/pages/ImporPage.tsx"];
  const drawn = sources.filter(({ code }) => /<Loader2\b/.test(code)).map(({ path }) => path);
  assert.deepEqual(drawn.sort(), [...own, "components/ui/button.tsx"].sort());
});

test("hari sebelumnya dihitung dari tanggalnya, juga melewati bulan dan tahun", () => {
  assert.equal(shiftKas.dayBefore("2026-12-25"), "2026-12-24");
  assert.equal(shiftKas.dayBefore("2027-01-01"), "2026-12-31");
  assert.equal(shiftKas.dayBefore("2028-03-01"), "2028-02-29");
});

test("hari tanpa transaksi menawarkan hari lain, bukan jalan buntu", () => {
  assert.match(
    read("components/riwayat/RiwayatStates.tsx"),
    /label: t\(isToday \? "day\.yesterday" : "day\.today"\), onClick: onOtherDay/,
  );
  assert.match(
    read("components/pages/TransactionHistoryPage.tsx"),
    /onOtherDay=\{\(\) => showDay\(day === today \? dayBefore\(today\) : today\)\}/,
  );
});

test("hari tanpa shift dan tanpa catatan stok juga menawarkan hari lain", () => {
  for (const [states, page] of [
    ["shift-kas/ShiftStates", "CashManagementPage"],
    ["pergerakan/GerakStates", "StockMovementPage"],
  ]) {
    assert.match(
      read(`components/${states}.tsx`),
      /label: t\(isToday \? "day\.yesterday" : "day\.today"\), onClick: onOtherDay/,
      states,
    );
    assert.match(
      read(`components/pages/${page}.tsx`),
      /onOtherDay=\{\(\) => showDay\(day === today \? dayBefore\(today\) : today\)\}/,
      page,
    );
  }
});

test("pencarian tanpa hasil di setiap daftar punya tombol untuk menghapusnya", () => {
  for (const [path, title] of [
    ["pages/PromoPage", "promo.no_match"],
    ["pages/LayananPage", "layanan.no_match"],
    ["pages/PenjelasanAiPage", "ai.no_match"],
    ["pages/MlopsPage", "mlops.no_match"],
    ["pages/AntrianPage", "antrian.no_match"],
    ["opname/OpnameSheet", "gerak.form.no_match"],
  ]) {
    assert.match(
      read(`components/${path}.tsx`),
      new RegExp(`title=\\{t\\("${title.replaceAll(".", "\\.")}"\\)\\}\\s+action=\\{\\{\\s*label: t\\(.{0,20}"common\\.(clear_filters|show_all)`),
      path,
    );
  }
});

test("daftar yang belum pernah diisi menawarkan langkah pertamanya", () => {
  assert.match(read("components/pages/PromoPage.tsx"), /title=\{t\("promo\.empty"\)\}\s+action=\{\{ label: t\("promo\.new"\)/);
  assert.match(read("components/pages/LayananPage.tsx"), /canEdit \? \{ label: t\("layanan\.new"\)/);
  assert.match(read("components/cabang/CabangStates.tsx"), /label: t\("cabang\.add"\), onClick: onAdd/);
  assert.match(read("components/inventaris/InventarisStates.tsx"), /label: t\("inventaris\.new"\), onClick: onAdd/);
  // Manajer stok melihat antrian, tetapi tidak boleh membuka Kasir.
  assert.match(
    read("components/pages/AntrianPage.tsx"),
    /hasRole\(ROLE_SETS\.operational, role\) \? \{ label: t\("shell\.open_kasir"\), href: "\/kasir" \} : null/,
  );
  assert.match(notes, /<Link href=\{action\.href\}>/);
});

test("daftar kosong terlihat sama di semua halaman", () => {
  assert.match(read("components/ListCard.tsx"), /typeof empty === "string" \? <EmptyNote title=\{empty\} \/> : empty/);
});

test("pencarian yang tidak menemukan saran restok punya tombol Hapus filter", () => {
  assert.match(
    read("components/pages/SaranRestokPage.tsx"),
    /<EmptyNote\s+title=\{t\("restok\.no_match"\)\}\s+action=\{\{ label: t\(query\.trim\(\) \? "common\.clear_filters" : "common\.show_all"\)/,
  );
});

test("kalimat gagal menyimpan menyebut langkah berikutnya, dalam dua bahasa", () => {
  // Langkahnya, atau syarat isian yang harus dipenuhi ("PIN harus 4–6 angka").
  const next = {
    ID: /Hapus|Hentikan|Nonaktifkan|Pakai|Pilih|Ubah|[Mm]uat ulang|[Mm]inta|[Cc]oba|[Cc]ek|Periksa|[Mm]asuk lagi|Kurangi|Isi |Simpan ulang|Tekan Simpan|Tunggu|Bagi|Buat|Tutup|Hitung lagi|Tulis|Mulai lagi|Kembali|Pindahkan|Aktifkan|[Bb]uka shift|harus|wajib|berisi 8/,
    EN: /Delete|Stop |Deactivate |Use|Choose|Change |Reload|[Aa]sk|[Tt]ry|Check|[Ss]ign in|smaller|Add items|Save it again|Press Save|Wait|Split|Create|Close|Count|Write|Start again|Switch|Move|Reactivate|[Oo]pen a shift|must|has \d|Enter/,
  };
  const saves =
    /"((?:inventaris\.save_error|(?:toko|cabang|gerak|impor|layanan|promo|antrian|pengguna|profil|shift)\.error)\.[a-z_]+|(?:kasir\.discount|refund)\.error\.rejected)":\s*"((?:[^"\\]|\\.)*)"/g;
  // Judul dan jam di atas daftar yang gagal dimuat; tombolnya "Coba lagi".
  const headings = /\.error\.(title|since)$/;
  for (const [name, block] of [["ID", id], ["EN", en]]) {
    const texts = [...block.matchAll(saves)].filter(([, key]) => !headings.test(key));
    assert.ok(texts.length >= 90, `${name}: ${texts.length}`);
    const missing = texts.filter(([, , text]) => !next[name].test(text)).map(([, key, text]) => `${key}: ${text}`);
    assert.deepEqual(missing, [], name);
  }
});

test("teks baru ada dalam dua bahasa", () => {
  for (const key of ["day.yesterday", "day.today", "common.clear_filters", "common.show_all", "antrian.no_match"]) {
    for (const block of [id, en]) assert.ok(block.includes(`"${key}":`), key);
  }
});
