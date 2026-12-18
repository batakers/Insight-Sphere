# SPEC InsightSphere

Satu-satunya acuan tujuan, cakupan, aturan, dan urutan kerja project ini.
Kalau dokumen lain atau komentar kode bertentangan dengan file ini, file ini yang berlaku.

- **Diperbarui:** 18 Desember 2026
- **Kondisi:** Tahap 0 (dokumentasi) selesai, Tahap 1 (kasir) berikutnya
- **Tanda "(usulan)":** belum diputuskan pemilik project, boleh diubah

## 1. Tujuan

InsightSphere adalah aplikasi kasir (POS) untuk usaha ritel kecil dengan satu sampai lima cabang. Ada dua hal yang diutamakan:

1. **Uang aman.** Setiap rupiah yang diterima kasir tercatat dan bisa dicocokkan saat tutup shift.
2. **Stok terkendali.** Stok selalu sesuai penjualan, dan pemilik mendapat saran restok beserta alasannya.

Project ini dibuat sebagai portofolio yang bisa didemokan dari awal sampai akhir (usulan).

### Kapan project ini dianggap selesai

Skenario ini berjalan di staging, dan setiap langkahnya terbukti di database:

1. Admin membuat cabang baru, lalu mengundang seorang kasir untuk cabang itu.
2. Manajer stok menambah produk dan mengisi stok awalnya.
3. Kasir membuka shift dengan saldo awal.
4. Kasir menjual beberapa produk, satu di antaranya dengan diskon, lalu mencetak struk.
5. Pelanggan mengembalikan satu barang, dan kasir memproses refund.
6. Kasir mencatat satu pengeluaran kas kecil, lalu menutup shift. Selisih kas Rp 0.
7. Manajer stok melakukan stock opname dan mengirim stok ke cabang lain.
8. Pemilik melihat omzet, riwayat transaksi, stok kritis, dan mengunduh laporan. Semua angkanya cocok.
9. Pemilik membuka prediksi stok dan membaca alasannya.

Langkah 1–8 wajib ada di rilis staging pertama. Langkah 9 menyusul di Tahap 5.

### Bukan tujuan

- Banyak perusahaan dalam satu database (multi-tenant).
- Pembayaran online sungguhan. QRIS hanya dicatat sebagai metode bayar.
- Akuntansi lengkap, penggajian, atau pajak.
- Aplikasi mobile native.
- Menulis ulang ke bahasa lain, termasuk Rust.
- Melatih ulang model AI sebelum Tahap 5.

## 2. Pengguna dan hak akses

| Peran | Kode | Kebutuhan utama | Halaman |
|---|---|---|---|
| Kasir | `cashier` | Melayani cepat dan menutup shift dengan benar | Dashboard, Kasir, Pengaturan |
| Manajer stok | `inventory_manager` | Stok akurat di cabangnya | Dashboard, Inventaris, Pergerakan Stok, Prediksi Stok, Laporan, Pengaturan |
| Pemilik | `owner` | Melihat performa semua cabang | Semua, kecuali MLOps dan Manajemen Pengguna |
| Admin | `admin` | Mengelola pengguna, cabang, dan sistem | Semua |

- Kasir dan manajer stok hanya boleh membaca dan mengubah data cabangnya sendiri. Backend yang menegakkan aturan ini, bukan hanya tampilan.
- Tahap 2 menambah dua hal untuk kasir: buka/tutup shift dan riwayat transaksinya sendiri.
- **Mode Cermin:** admin bisa melihat aplikasi sebagai peran lain selama maksimal 30 menit. Mode ini hanya baca. Semua percobaan mengubah data ditolak dan dicatat.

## 3. Kondisi fitur

Status diperiksa pada 18 Desember 2026 dengan membaca kode dan menjalankan aplikasi.

- **Jalan:** datanya berasal dari database dan perubahannya tersimpan.
- **Bug:** tersambung ke database, tetapi hasilnya salah.
- **Mockup:** tampilannya ada, tetapi tidak tersambung. Tombol simpannya tidak menyimpan apa pun.

| Fitur | Status | Catatan |
|---|---|---|
| Login, 2FA, lupa PIN | Jalan | 2FA diatur di Pengaturan > Keamanan |
| Undangan pengguna | Bug | Halaman menerima undangan tersambung, tetapi undangan belum bisa dikirim dari aplikasi |
| Master cabang | Jalan | Tampilan belum mengikuti aturan nomor cabang (bagian 4.5) |
| Checkout tunai dan QRIS | Bug | Lihat Tahap 1 |
| Shift kasir | Bug | API ada, tetapi halamannya mockup dan penjualan tidak terhubung ke shift |
| Refund | Mockup | Backend belum ada |
| Layanan dan Antrian di kasir | Mockup | Antrian menampilkan nama pelanggan fiktif |
| Daftar dan ubah stok produk | Jalan | |
| Tambah dan ubah produk | Bug | Stok awal gagal disimpan; ubah produk menimpa harga modal jadi 80% harga jual |
| Opname, transfer, riwayat stok | Mockup | Opname dan transfer menampilkan "berhasil" tanpa menyimpan |
| Impor Excel dan tombol ekspor di Inventaris | Mockup | Tombol ekspor hanya menampilkan pesan sukses |
| Riwayat Transaksi | Mockup | API sudah ada |
| Manajemen Kas | Mockup | API sudah ada |
| Pergerakan Stok | Mockup | API untuk mencatat ada, API untuk daftar belum |
| Manajemen Pengguna | Mockup | API sudah ada |
| Dashboard | Jalan | Grafik produk terlaris masih kosong |
| Pilihan cabang di header | Mockup | Nama cabang fiktif dan tidak memfilter apa pun |
| Laporan dan unduh CSV/XLSX | Jalan | |
| Notifikasi | Jalan | Diperbarui tiap 30 detik |
| Pengaturan Notifikasi dan AI | Mockup | Tombol "Simpan" di halaman Pengaturan tidak menyimpan |
| Tombol 2FA di halaman Profil | Mockup | Menampilkan "aktif" tanpa mengaktifkan apa pun |
| Prediksi Stok | Jalan | Kosong sampai batch AI dijalankan |
| Penjelasan AI, What-If, pelatihan di MLOps | Mockup | |
| Penjualan saat offline | Mockup | API sinkronisasi ada, kasir belum memakainya |

**Aturan status:** status hanya boleh berubah jadi "Jalan" di PR yang sama dengan kodenya, setelah fiturnya dicoba di aplikasi dan barisnya dicek di database.

## 4. Aturan bisnis

### 4.1 Harga, diskon, dan total

- Harga diambil server dari tabel produk. Harga kiriman browser diabaikan.
- Diskon dikirim sebagai persen, per barang atau per transaksi. Server yang menghitung nilainya (usulan).
- Transaksi menyimpan subtotal, diskon, dan total akhir (usulan).
- Total di layar, struk, dan database harus sama persis.
- Nilai uang dibulatkan ke rupiah terdekat (usulan).

### 4.2 Transaksi

- Satu transaksi disimpan utuh atau tidak sama sekali.
- Stok tidak boleh minus. Kalau stok kurang, transaksi ditolak dengan pesan yang jelas.
- Setiap transaksi membawa `client_txn_id`, supaya pengiriman ulang tidak mencatat penjualan dua kali.
- Kasir dan cabang diambil dari akun yang login, bukan dari kiriman browser.
- Tanggal dan jam memakai waktu Indonesia Barat (Asia/Jakarta) dan ditentukan server (usulan).

### 4.3 Shift dan kas

- Kasir harus membuka shift sebelum berjualan. Satu kasir hanya punya satu shift terbuka.
- Setiap penjualan terhubung ke shift kasirnya (`transactions.cash_session_id`).
- Saldo seharusnya = saldo awal + penjualan tunai + pemasukan kas kecil − pengeluaran kas kecil − refund tunai (usulan; rumus sekarang belum menghitung pemasukan kas kecil dan refund).
- Selisih = uang fisik − saldo seharusnya. Selisih selalu dicatat di log audit.

### 4.4 Refund

Seluruh bagian ini usulan:

- Refund merujuk ke transaksi asal, bisa sebagian atau semua barang, dan wajib memakai alasan.
- Jumlah yang dikembalikan tidak boleh melebihi jumlah yang dibeli.
- Nilainya memakai harga setelah diskon pada transaksi asal.
- Barang kembali ke stok, kecuali ditandai rusak.

### 4.5 Cabang

- `branches.store_nbr` adalah satu-satunya kunci cabang. Nomor ini tidak bisa diubah setelah cabang dibuat.
- Pengguna, stok, transaksi, dan shift merujuk ke nomor itu dan dijaga database.
- Cabang tidak pernah dihapus, hanya dinonaktifkan. Cabang yang masih punya pengguna aktif tidak bisa dinonaktifkan.
- `branches.ml_store_nbr` menunjuk toko di data latih yang polanya dipakai untuk prediksi cabang itu.
- Tabel `stores` hanya berisi data latih AI. Fitur kasir tidak boleh memakainya.

### 4.6 Stok

- Setiap perubahan stok menghasilkan catatan di `stock_movements`. Catatan itu tidak diubah atau dihapus.
- Jenisnya: `IN` menambah, `OUT` dan `WASTE` mengurangi, `ADJUSTMENT` menetapkan jumlah baru.
- Stock opname dicatat sebagai `ADJUSTMENT`. Transfer dicatat sebagai `OUT` dan `IN` dalam satu penyimpanan (usulan).

### 4.7 AI

- AI hanya memberi saran. Keputusan restok tetap di tangan pengguna.
- Model dilatih dari data supermarket publik (Kaggle, Corporación Favorita), bukan data toko pengguna. Tampilan prediksi harus menyebutkan hal ini.
- Prediksi berjalan di proses latar belakang, tidak pernah saat kasir menunggu.
- Penjelasan ditulis sebagai kalimat yang bisa dibaca orang awam, bukan hanya angka.

### 4.8 Kejujuran tampilan

- Pesan "berhasil" hanya muncul setelah server mengonfirmasi data tersimpan.
- Fitur yang belum jadi disembunyikan. Jangan menampilkan data fiktif di luar mode demo.

## 5. Arsitektur

| Bagian | Teknologi | Lokasi |
|---|---|---|
| Tampilan | Next.js, TypeScript, Tailwind | `frontend/` |
| API | Python 3.12, FastAPI, SQLAlchemy | `backend/domains/<domain>/` |
| Database | PostgreSQL, migrasi dengan Alembic | `backend/alembic/versions/` |
| Proses latar | Celery dan Redis | `backend/core/celery_app.py` |
| Model AI | XGBoost, LightGBM, SHAP | `backend/domains/intelligence/` |

Alur permintaan: browser → proxy Next.js (`/api/backend/...`, memasang token dari cookie) → FastAPI → PostgreSQL.

| Domain | Tabel utama |
|---|---|
| `identity` | `users`, `user_invites`, `login_activities`, `password_resets`, `mirror_sessions` |
| `branches` | `branches` |
| `inventory` | `products`, `inventory`, `stock_movements` |
| `sales` | `transactions`, `transaction_items` |
| `finance` | `cash_sessions`, `petty_cash_transactions` |
| `reporting`, `notification` | `report_exports`, `notifications` |
| `observability` | `audit_events`, `etl_job_logs`, `dead_letter_queue` |
| `intelligence`, `dataset` | `ai_prediction_logs`, `ai_model_metrics`, `ml_feature_store`, `stores`, `sales_transactions` |

Daftar endpoint tidak ditulis di sini supaya tidak usang. Lihat `http://localhost:8000/docs` saat backend berjalan.

**Tampilan:** aturan warna, huruf, dan jarak berasal dari file token di `frontend/src/app/lib/` (misalnya `colors.ts`, `typography.ts`). Semua teks lewat `i18n.tsx` dalam bahasa Indonesia dan Inggris.

## 6. Keputusan yang sudah diambil

| Keputusan | Alasan |
|---|---|
| Tetap di Python dan Next.js | Menulis ulang ke Rust ditunda sampai rencana ini selesai |
| `store_nbr` jadi kunci cabang, `branches` jadi master (17 Des 2026) | Sudah dipakai di token login, stok, dan hampir semua halaman. Memakai `branches.id` berarti mengubah sekitar 70 file dan memaksa semua pengguna login ulang |
| Sesi login berlaku 7 hari | Kasir tidak otomatis keluar saat bekerja offline |
| Notifikasi dicek berkala tiap 30 detik | WebSocket ditunda karena belum dibutuhkan |
| Staging di Render, Vercel, Neon, dan Upstash | Konfigurasinya sudah disiapkan, dan Render memakai paket gratis |
| Folder `Design System/` dihapus; acuan tampilan adalah file token di `frontend/src/app/lib/` (18 Des 2026) | Token itulah yang dipakai aplikasi, sedangkan sebagian isi folder itu sudah tidak cocok dengan tampilan |

## 7. Urutan kerja

Satu PR untuk satu bagian yang bisa dicoba sendiri. Centang di PR yang sama dengan kodenya.

### Tahap 0 — Fondasi

- [x] Repo siap dikerjakan: versi dependency terkunci, CI, README.
- [x] Checkout memakai harga server, stok tidak minus, gagal berarti batal semua.
- [x] Semua API penting wajib login dan dibatasi per cabang.
- [x] `branches` jadi master cabang di database dan backend.
- [x] Satu SPEC; dokumen lama dan folder `Design System/` dihapus.

### Tahap 1 — Kasir benar

- [ ] Layar sukses dan struk menampilkan barang, total, dan kembalian yang benar. Sekarang totalnya Rp 0. Perbaikannya sudah ada di branch `claude/gallant-turing-63doiw`.
- [ ] Diskon ikut tercatat. Sekarang pelanggan membayar Rp 67.500 dan database mencatat Rp 75.000.
- [ ] Tanggal transaksi memakai waktu Jakarta. Sekarang penjualan pukul 00.00–07.00 masuk ke hari sebelumnya.
- [ ] Penjualan terhubung ke shift, dan kasir wajib membuka shift dulu. Sekarang semua transaksi tercatat tanpa shift.
- [ ] Sembunyikan Refund, Layanan, Antrian, dan bayar Split sampai benar-benar berfungsi. Split sekarang tercatat sebagai tunai penuh.

**Selesai kalau:** buka shift → jual dengan diskon → cetak struk → tutup shift menghasilkan selisih Rp 0.

### Tahap 2 — Halaman operasional tersambung

- [ ] Manajemen Kas: daftar shift, buka/tutup, kas kecil. Kasir mendapat akses ke shift miliknya.
- [ ] Riwayat Transaksi: semua cabang untuk admin dan pemilik, milik sendiri untuk kasir.
- [ ] Pergerakan Stok: daftar dan pencatatan.
- [ ] Manajemen Pengguna: daftar, undang, ubah, nonaktifkan, dengan pilihan cabang dari daftar.
- [ ] Tambah produk beserta stok awal, dan harga modal diisi pengguna.
- [ ] Cabang di tampilan: nomor terkunci saat ubah, pilihan toko acuan AI, nama cabang di dashboard, pilihan cabang di header berfungsi.
- [ ] Hapus tombol palsu: 2FA di Profil, "Simpan" di Pengaturan, ekspor di Inventaris.

**Selesai kalau:** langkah 1, 2, 3, 6, dan 8 di skenario bagian 1 berjalan.

### Tahap 3 — Refund dan stok lanjutan

- [ ] Refund sesuai bagian 4.4.
- [ ] Stock opname.
- [ ] Transfer antar cabang.
- [ ] Impor produk dari Excel.

**Selesai kalau:** langkah 5 dan 7 berjalan, dan selisih kas tetap Rp 0 setelah refund tunai.

### Tahap 4 — Rapikan repo dan staging

- [ ] Hapus file sisa: `backend/test_data.json` (berisi token login lama), `frontend/app/page_old.tsx`, `insightsphere_kasir_v2.html`, `backend/domains/intelligence/artifacts_backup_20260418_214004/`.
- [ ] Hapus skrip migrasi lama di `backend/scripts/`: `alter_db.py`, `migrate_*.py`, `init_db_*.py`.
- [ ] Hapus kolom lama `transactions.branch_id` dan `cash_sessions.store_id`.
- [ ] Bersihkan `docker-compose.yml` dari folder yang tidak ada (`mlops`, `SuperMarket Analysis.csv`).
- [ ] Pindahkan file model AI (sekitar 27 MB) ke luar git. Perlu persetujuan pemilik dulu.
- [ ] Data contoh dan akun demo yang dibuat dengan satu perintah.
- [ ] Staging online, mengikuti bagian "Deploy staging" di README.

**Selesai kalau:** langkah 1–8 berjalan di staging.

### Tahap 5 — AI dan offline

- [ ] Prediksi Stok terisi dari batch AI di staging.
- [ ] Penjelasan AI memakai data asli.
- [ ] Pengaturan AI tersimpan per cabang.
- [ ] MLOps menampilkan status pelatihan yang sebenarnya.
- [ ] Kasir bisa berjualan saat offline, lalu tersinkron otomatis.

## 8. Cara membuktikan pekerjaan selesai

1. Test untuk perilaku barunya ditulis dan lulus.
2. Semua perintah di bagian "Test dan lint" README lulus.
3. Fiturnya dicoba di aplikasi yang berjalan, dan barisnya dicek di database.
4. Tabel status di bagian 3 dan centang di bagian 7 diperbarui.

Test yang hanya memeriksa isi dokumen atau teks kode tidak cukup sebagai bukti.

## 9. Yang masih perlu diputuskan

| Pertanyaan | Dibutuhkan sebelum | Usulan |
|---|---|---|
| Siapa boleh memberi diskon, dan berapa batasnya? | Tahap 1 | Semua kasir, tanpa batas, nama kasir tercatat |
| Siapa boleh memproses refund? | Tahap 3 | Kasir, untuk transaksi cabangnya sendiri |
| Apakah Layanan dan Antrian (fotokopi, cetak) tetap bagian dari produk? | Tahap 3 | Tidak, supaya fokus ke ritel |
| Apakah sudah ada data di database staging atau laptop lain? | Tahap 4 | Kalau ada, jalankan pengecekan di lampiran dulu |
| Di mana batch AI berjalan, karena paket gratis Render tidak punya worker? | Tahap 5 | Jalankan terjadwal lewat GitHub Actions |

## Lampiran — Cek data sebelum migrasi cabang

Untuk database yang sudah berisi data sebelum revisi Alembic `f6a7b8c9d0e1`. Semua query hanya membaca.

```sql
-- Transaksi yang cabangnya tidak bisa dikenali. Migrasi berhenti kalau hasilnya bukan 0.
SELECT count(*) FROM transactions t
LEFT JOIN stores s ON s.id = t.branch_id
WHERE s.id IS NULL;

-- Nomor cabang yang dipakai tetapi belum punya baris di branches.
SELECT DISTINCT n FROM (
  SELECT store_nbr AS n FROM inventory
  UNION SELECT store_nbr FROM users WHERE store_nbr IS NOT NULL
  UNION SELECT store_nbr FROM user_invites WHERE store_nbr IS NOT NULL
  UNION SELECT s.store_nbr FROM transactions t JOIN stores s ON s.id = t.branch_id
) used
WHERE n NOT IN (SELECT store_nbr FROM branches)
ORDER BY n;
```
