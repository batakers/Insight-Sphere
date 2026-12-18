# SPEC InsightSphere

Satu-satunya acuan tujuan, cakupan, aturan, dan urutan kerja project ini.
Kalau dokumen lain atau komentar kode bertentangan dengan file ini, file ini yang berlaku.

- **Diperbarui:** 18 Desember 2026
- **Kondisi:** Tahap 0 (dokumentasi) selesai, Tahap 1 (kasir) berikutnya
- **Tanda "(usulan)":** belum diputuskan pemilik project, boleh diubah

## 1. Tujuan

InsightSphere adalah aplikasi kasir (POS) untuk toko fotokopi dan ATK yang punya banyak cabang. Toko acuannya adalah Lisna Fotocopy Digital, usaha keluarga pemilik project, dengan 10 cabang di Jakarta dan Bekasi yang buka setiap hari pukul 08.00–22.00. Toko ini menjual barang ATK (berstok) dan layanan (fotokopi, print, jilid, cetak foto). Ada dua hal yang diutamakan:

1. **Uang aman.** Setiap rupiah yang diterima kasir tercatat dan bisa dicocokkan saat tutup shift.
2. **Stok terkendali.** Stok selalu sesuai penjualan, dan pemilik mendapat saran restok beserta alasannya.

Project ini diselesaikan dulu sebagai portofolio yang bisa didemokan dari awal sampai akhir, lalu disiapkan untuk dipakai toko sungguhan.

### Kapan project ini dianggap selesai

Skenario ini berjalan di staging, dan setiap langkahnya terbukti di database:

1. Admin membuat cabang baru, lalu mengundang seorang kasir lewat tautan undangan.
2. Manajer stok menambah produk ATK dan mengisi stok awalnya.
3. Kasir membuka shift dengan saldo awal.
4. Kasir menjual beberapa barang ATK, satu di antaranya dengan diskon yang disetujui atasan lewat PIN, lalu mencetak struk 58 mm.
5. Pelanggan mengembalikan satu barang, dan kasir memproses refund dengan persetujuan atasan.
6. Kasir mencatat satu pengeluaran kas kecil, lalu menutup shift dengan hitung buta. Selisih kas Rp 0.
7. Manajer stok melakukan stock opname dan mengirim stok ke cabang lain.
8. Pemilik melihat omzet, riwayat transaksi, stok kritis, dan mengunduh laporan. Semua angkanya cocok.
9. Pemilik membuat promo. Kasir menjual fotokopi dan barang promo, lalu menerima pesanan jilid yang dibayar di depan. Pesanan itu masuk antrian, dan pelanggan menerima WhatsApp saat pesanan dibuat dan saat selesai.
10. Pemilik membuka saran restok dan membaca alasannya.

Langkah 1–9 wajib ada di rilis staging pertama (Tahap 5). Langkah 10 menyusul di Tahap 6. Kesiapan untuk dipakai toko diatur terpisah di Tahap 7.

### Bukan tujuan

- Banyak perusahaan dalam satu database (multi-tenant).
- Pembayaran online sungguhan di kasir. QRIS hanya dicatat sebagai metode bayar. Pembayaran online tetap ada di situs Lisna.
- Akuntansi lengkap, penggajian, atau pajak.
- Aplikasi mobile native.
- Menulis ulang ke bahasa lain, termasuk Rust.
- Melatih ulang model AI sebelum toko punya sekitar 6 bulan data penjualan (Tahap 7).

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
- Kasir tidak boleh memberi diskon. Admin, pemilik, dan manajer stok boleh. Server yang menegakkan aturan ini, dan nama pemberi diskon tercatat di transaksi.
- Kalau yang melayani adalah kasir, atasan memasukkan username dan PIN-nya di layar kasir untuk menyetujui diskon. Penjualan tetap masuk shift kasir. Kalau yang login di kasir adalah admin atau pemilik, PIN tidak diminta.
- Yang boleh menyetujui hanya pengguna aktif dengan peran admin, pemilik, atau manajer stok. Manajer stok hanya untuk cabangnya sendiri.
- PIN dicek satu kali saat atasan menyetujui. Server lalu memberi kode persetujuan yang berlaku 5 menit, sekali pakai, dan hanya untuk kasir dan cabang itu. PIN tidak disimpan di browser.
- Salah PIN dibatasi 5 kali per menit, sama seperti login. Setiap percobaan, berhasil atau gagal, tercatat.
- Diskon butuh koneksi ke server. Saat offline, tombol diskon dinonaktifkan.
- Mengubah diskon setelah disetujui berarti meminta persetujuan baru.
- Tidak ada batas besar diskon untuk peran yang boleh memberi diskon. Diskon boleh sampai 100%.
- Diskon dikirim sebagai persen, per barang atau per transaksi. Server menghitung nilainya: diskon per barang dulu, lalu diskon transaksi dari sisanya.
- Promo berjalan otomatis tanpa PIN. Bentuknya potongan persen atau rupiah untuk produk, kategori, atau layanan, berlaku di semua cabang atau cabang tertentu, dengan jadwal mulai dan selesai (WIB), sama seperti model promo di situs Lisna. Promo dibuat admin atau pemilik. Diskon manual dihitung dari harga setelah promo.
- Transaksi menyimpan subtotal, total diskon, total yang dibayar, dan penyetuju diskon. Setiap barang menyimpan persen dan nilai diskonnya. Laporan omzet memakai total yang dibayar.
- Total di layar, struk, dan database harus sama persis.
- Nilai uang dibulatkan ke rupiah terdekat.

### 4.2 Transaksi

- Satu transaksi disimpan utuh atau tidak sama sekali.
- Stok tidak boleh minus. Kalau stok kurang, transaksi ditolak dengan pesan yang jelas. Satu-satunya pengecualian adalah penjualan offline: saat sinkron, penjualan itu selalu diterima walau stok jadi minus, lalu barangnya ditandai di Inventaris untuk dicek manajer stok.
- Setiap transaksi membawa `client_txn_id`, supaya pengiriman ulang tidak mencatat penjualan dua kali.
- Kasir dan cabang diambil dari akun yang login, bukan dari kiriman browser.
- Tanggal dan jam memakai waktu Indonesia Barat (Asia/Jakarta). Untuk penjualan biasa, server yang menentukan. Untuk penjualan offline, dipakai jam perangkat kasir saat transaksi terjadi.
- Metode bayar hanya Tunai dan QRIS. QRIS hanya dicatat, tanpa terhubung ke bank. Bayar Split tidak dipakai.

### 4.3 Shift dan kas

- Kasir harus membuka shift sebelum berjualan. Satu kasir hanya punya satu shift terbuka.
- Satu shift untuk satu orang dan satu laci. Kalau orang yang melayani berganti, shift ditutup dulu, lalu orang berikutnya membuka shift baru.
- Setiap penjualan terhubung ke shift kasirnya (`transactions.cash_session_id`).
- Saldo seharusnya = saldo awal + penjualan tunai + pemasukan kas kecil − pengeluaran kas kecil − refund tunai. Rumus di kode sekarang belum menghitung pemasukan kas kecil dan refund.
- Tutup shift memakai hitung buta: kasir mengisi jumlah uang fisik tanpa melihat saldo seharusnya. Selisih baru ditampilkan setelah disimpan.
- Selisih = uang fisik − saldo seharusnya. Selisih selalu dicatat di log audit, dan catatan wajib diisi kalau selisihnya tidak nol.

### 4.4 Refund

- Kasir memulai refund, lalu atasan menyetujui dengan PIN, sama seperti diskon. Admin dan pemilik bisa langsung memproses refund.
- Refund merujuk ke transaksi asal, bisa sebagian atau semua barang, dan wajib memakai alasan.
- Refund hanya bisa dilakukan paling lama 7 hari setelah transaksi asal.
- Jumlah yang dikembalikan tidak boleh melebihi jumlah yang dibeli.
- Nilainya memakai harga setelah diskon pada transaksi asal.
- Uang dikembalikan dengan metode bayar asal. Refund tunai diambil dari laci shift yang sedang buka dan masuk hitungan kas shift itu. Refund QRIS hanya dicatat, dan uangnya dikembalikan manual di luar aplikasi.
- Barang kembali ke stok, kecuali ditandai rusak. Layanan seperti fotokopi tidak punya stok, jadi tidak ada yang dikembalikan ke stok.

### 4.5 Cabang

- `branches.store_nbr` adalah satu-satunya kunci cabang. Nomor ini tidak bisa diubah setelah cabang dibuat.
- Pengguna, stok, transaksi, dan shift merujuk ke nomor itu dan dijaga database.
- Cabang tidak pernah dihapus, hanya dinonaktifkan. Cabang yang masih punya pengguna aktif tidak bisa dinonaktifkan.
- `branches.ml_store_nbr` menunjuk toko di data latih yang polanya dipakai untuk prediksi cabang itu.
- Tabel `stores` hanya berisi data latih AI. Fitur kasir tidak boleh memakainya.

### 4.6 Stok

- Setiap perubahan stok menghasilkan catatan di `stock_movements`. Catatan itu tidak diubah atau dihapus.
- Jenisnya: `IN` menambah, `OUT` dan `WASTE` mengurangi, `ADJUSTMENT` menetapkan jumlah baru.
- Stock opname dicatat sebagai `ADJUSTMENT`. Transfer dicatat sebagai `OUT` dan `IN` dalam satu penyimpanan.

### 4.7 AI

- AI hanya memberi saran. Keputusan restok tetap di tangan pengguna.
- Ada dua lapis saran restok:
  - **Demo portofolio:** model yang dilatih dari data supermarket publik (Kaggle, Corporación Favorita). Tampilan prediksi harus menyebutkan bahwa datanya bukan data toko.
  - **Toko sungguhan:** saran restok sederhana dari penjualan toko sendiri, misalnya rata-rata 4 minggu terakhir. Model dilatih ulang dari data toko setelah sekitar 6 bulan berjualan.
- Prediksi berjalan di proses latar belakang, tidak pernah saat kasir menunggu.
- Batch AI berjalan di Cloudflare Containers, dinyalakan Worker terjadwal setiap malam (paket Workers Paid, sekitar $5 per bulan). File model disimpan di Cloudflare R2, bukan di git. Saran restok sederhana dihitung langsung dari database, tanpa batch.
- Penjelasan ditulis sebagai kalimat yang bisa dibaca orang awam, bukan hanya angka.

### 4.8 Layanan dan antrian

- Setiap varian layanan, misalnya "Fotokopi A4 hitam-putih", adalah produk tanpa stok dengan satuannya sendiri (lembar, buku, foto, atau set). Menjual layanan tidak mengurangi stok apa pun.
- Pemakaian kertas dan tinta dicatat manajer stok lewat pergerakan stok.
- Pekerjaan yang perlu ditunggu (print, jilid, cetak foto) dibayar di depan, lalu masuk antrian cabang dengan status menunggu → dikerjakan → selesai → diambil.
- Antrian mencatat nama pelanggan (wajib) dan nomor HP (opsional).
- Kalau ada nomor HP, WhatsApp otomatis dikirim lewat Fonnte dua kali: saat pesanan dibuat (nomor antrian dan perkiraan selesai) dan saat selesai. Kalau Fonnte gagal, staf bisa mengirim manual lewat tombol. Fonnte memakai nomor WhatsApp biasa, jadi pesan dibatasi pada dua kejadian itu untuk mengurangi risiko nomor diblokir.

### 4.9 Situs Lisna dan perangkat toko

- InsightSphere adalah sumber utama produk, harga, promo, dan stok. Situs `lisna-website` membaca data itu dari InsightSphere. Sambungannya dibuat di tahap akhir, sebelum dipakai toko.
- Pesanan online (ambil di cabang, bayar lewat Midtrans, kupon, dan poin) tetap diurus di situs. Saat pesanan dibayar, situs mengirim barangnya ke InsightSphere supaya stok berkurang dan penjualannya masuk laporan sebagai saluran Online. Uangnya tidak masuk laci shift.
- Struk dicetak lewat fitur print di browser ke printer thermal 58 mm.
- Undangan pegawai ditampilkan sebagai tautan yang bisa dikirim lewat WhatsApp. Kalau pegawai punya email, undangan juga dikirim lewat Resend. Email baru bisa dikirim setelah domain toko diverifikasi di Resend. Saat ini situs Lisna juga belum punya domain terverifikasi.
- Kasir harus bisa tetap berjualan saat internet mati sebelum aplikasi dipakai toko. Untuk demo portofolio, fitur ini tidak wajib.

### 4.10 Kejujuran tampilan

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
| Batch AI | Cloudflare Containers (dijadwalkan Worker), file model di R2 | Belum dibuat |
| WhatsApp antrian | Fonnte | Belum dibuat |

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
| Kasir tidak boleh memberi diskon; admin, pemilik, dan manajer stok boleh (18 Des 2026) | Keputusan pemilik project |
| Diskon untuk pelanggan yang dilayani kasir disetujui atasan dengan PIN di layar kasir (18 Des 2026) | Penjualan tetap masuk shift kasir, jadi hitungan kas tetap benar, dan nama atasan tercatat |
| Portofolio dulu, lalu dipakai toko sungguhan (18 Des 2026) | Toko acuannya adalah Lisna Fotocopy Digital, usaha keluarga pemilik project |
| Jenis usaha: toko fotokopi dan ATK, dengan layanan dan antrian pekerjaan (18 Des 2026) | Sesuai toko acuan. Layanan dan Antrian tetap ada di produk |
| Diskon tanpa batas besar (18 Des 2026) | Hanya atasan yang bisa memberi atau menyetujui diskon, dan namanya tercatat |
| Refund dimulai kasir dan disetujui atasan dengan PIN, paling lama 7 hari, uang kembali lewat metode bayar asal (18 Des 2026) | Refund mengeluarkan uang dari laci, jadi perlu persetujuan seperti diskon |
| Satu shift untuk satu orang dan satu laci, dan tutup shift memakai hitung buta (18 Des 2026) | Selisih uang bisa ditelusuri ke satu orang, dan kasir tidak bisa menyesuaikan hitungannya |
| Metode bayar hanya Tunai dan QRIS (18 Des 2026) | Bayar Split membuat hitungan kas dan refund lebih rumit |
| InsightSphere jadi sumber utama produk, harga, promo, dan stok; situs Lisna membaca darinya (18 Des 2026) | Penjualan terjadi di kasir, jadi stok paling akurat di sana |
| Layanan dijual tanpa stok; bahan dicatat lewat pergerakan stok (18 Des 2026) | Resep bahan per layanan rumit dan mudah meleset karena kertas rusak |
| Pekerjaan antrian dibayar di depan (18 Des 2026) | Uang langsung masuk shift yang sedang buka |
| Jualan offline wajib sebelum dipakai toko, tidak untuk demo (18 Des 2026) | Internet di 10 cabang pasti sesekali mati |
| Struk untuk printer thermal 58 mm lewat browser (18 Des 2026) | Printer yang dipakai toko |
| Saran restok dua lapis: model Favorita untuk demo, data toko sendiri untuk toko (18 Des 2026) | Pola supermarket tidak mewakili toko fotokopi dan ATK |
| Undangan pegawai lewat tautan dan email Resend (18 Des 2026) | Pegawai toko terbiasa memakai WhatsApp, dan email tetap tersedia |
| Promo otomatis dengan model yang sama seperti situs Lisna (18 Des 2026) | InsightSphere jadi sumber utama promo, dan toko sudah memakai promo per cabang dan berjadwal |
| Pesanan online tetap diurus di situs; situs mengirim barang yang terjual ke InsightSphere (18 Des 2026) | Alur pesanan online di situs sudah lengkap, jadi tidak perlu dibangun ulang |
| Penjualan offline selalu diterima saat sinkron walau stok jadi minus, lalu ditandai (18 Des 2026) | Uangnya sudah diterima, jadi menolak penjualan justru membuat kas tidak cocok |
| WhatsApp antrian otomatis lewat Fonnte, saat pesanan dibuat dan saat selesai (18 Des 2026) | Rencana pemilik project. Jumlah pesan dibatasi untuk mengurangi risiko nomor diblokir |
| Batch AI di Cloudflare Containers (18 Des 2026) | Kode Python yang ada bisa dipakai tanpa ditulis ulang, sekitar $5 per bulan, dan tetap bisa dipakai saat toko berjalan |
| Repo acuan adalah `batakers/Insight-Sphere`; repo privat `batakers/InsightSphere` hanya referensi (18 Des 2026) | Repo privat itu versi lama dari Juni 2026 |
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

Urutan: layar sukses dan struk dulu, lalu diskon, lalu penjualan terhubung ke shift.

- [x] Layar sukses menampilkan total dan kembalian (atau kurang bayar) yang tercatat di server. Struk thermal 58 mm menampilkan barang, total, pembayaran, serta tanggal dan jam yang tercatat di server.
- [ ] Diskon ikut tercatat beserta nama pemberinya, dan kasir tidak bisa memberi diskon. Sekarang pelanggan membayar Rp 67.500 dan database mencatat Rp 75.000.
- [x] Tanggal transaksi memakai waktu Jakarta (WIB) dan ditentukan server, termasuk ringkasan "hari ini".
- [ ] Penjualan terhubung ke shift, dan kasir wajib membuka shift dulu. Sekarang semua transaksi tercatat tanpa shift.
- [ ] Sembunyikan Refund, Layanan, dan Antrian sampai benar-benar berfungsi. Hapus bayar Split, yang sekarang tercatat sebagai tunai penuh.

**Selesai kalau:** buka shift → jual dengan diskon → cetak struk → tutup shift menghasilkan selisih Rp 0.

### Tahap 2 — Halaman operasional tersambung

- [ ] Manajemen Kas: daftar shift, buka/tutup dengan hitung buta, kas kecil. Kasir mendapat akses ke shift miliknya.
- [ ] Riwayat Transaksi: semua cabang untuk admin dan pemilik, milik sendiri untuk kasir.
- [ ] Pergerakan Stok: daftar dan pencatatan.
- [ ] Manajemen Pengguna: daftar, undang, ubah, nonaktifkan, dengan pilihan cabang dari daftar. Undangan tampil sebagai tautan yang bisa disalin.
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

### Tahap 4 — Layanan, antrian, dan promo

- [ ] Layanan sebagai produk tanpa stok dengan satuannya (lembar, buku, foto, set), mengikuti daftar harga situs Lisna.
- [ ] Antrian pekerjaan: dibayar di depan, status menunggu → dikerjakan → selesai → diambil.
- [ ] WhatsApp otomatis lewat Fonnte saat pesanan dibuat dan saat selesai, dengan tombol kirim manual kalau gagal.
- [ ] Promo otomatis per produk, kategori, atau layanan, per cabang, dan berjadwal.

**Selesai kalau:** langkah 9 berjalan.

### Tahap 5 — Rapikan repo dan staging

- [ ] Hapus file sisa: `backend/test_data.json` (berisi token login lama), `frontend/app/page_old.tsx`, `insightsphere_kasir_v2.html`, `backend/domains/intelligence/artifacts_backup_20260418_214004/`.
- [ ] Hapus skrip migrasi lama di `backend/scripts/`: `alter_db.py`, `migrate_*.py`, `init_db_*.py`.
- [ ] Hapus kolom lama `transactions.branch_id` dan `cash_sessions.store_id`.
- [ ] Bersihkan `docker-compose.yml` dari folder yang tidak ada (`mlops`, `SuperMarket Analysis.csv`).
- [ ] Pindahkan file model AI (sekitar 27 MB) dari git ke Cloudflare R2. Perlu persetujuan pemilik dulu.
- [ ] Data contoh dan akun demo yang dibuat dengan satu perintah.
- [ ] Staging online, mengikuti bagian "Deploy staging" di README.

**Selesai kalau:** langkah 1–9 berjalan di staging.

### Tahap 6 — Saran restok dan AI

- [ ] Saran restok sederhana dari penjualan toko sendiri, misalnya rata-rata 4 minggu terakhir.
- [ ] Batch AI demo berjalan tiap malam di Cloudflare Containers, dan Prediksi Stok di staging terisi.
- [ ] Tampilan prediksi menyebutkan bahwa model demo memakai data supermarket publik.
- [ ] Penjelasan AI memakai data asli.
- [ ] Pengaturan AI tersimpan per cabang.
- [ ] MLOps menampilkan status pelatihan yang sebenarnya.

**Selesai kalau:** langkah 10 berjalan.

### Tahap 7 — Siap dipakai toko

- [ ] Kasir bisa berjualan saat offline lalu tersinkron otomatis, sesuai pengecualian stok minus di bagian 4.2.
- [ ] Situs Lisna membaca produk, harga, promo, dan stok dari InsightSphere.
- [ ] Situs Lisna mengirim penjualan online yang sudah dibayar ke InsightSphere.
- [ ] Undangan lewat email Resend aktif setelah domain toko diverifikasi.
- [ ] Data produk dan layanan asli toko dimasukkan.
- [ ] Hosting untuk toko diputuskan dan disiapkan (lihat bagian 9).
- [ ] Model dilatih ulang dari data toko setelah sekitar 6 bulan berjualan.

## 8. Cara membuktikan pekerjaan selesai

1. Test untuk perilaku barunya ditulis dan lulus.
2. Semua perintah di bagian "Test dan lint" README lulus.
3. Fiturnya dicoba di aplikasi yang berjalan, dan barisnya dicek di database.
4. Tabel status di bagian 3 dan centang di bagian 7 diperbarui.

Test yang hanya memeriksa isi dokumen atau teks kode tidak cukup sebagai bukti.

## 9. Yang masih perlu diputuskan

| Pertanyaan | Dibutuhkan sebelum | Usulan |
|---|---|---|
| Apakah sudah ada data di database staging? | Tahap 5 | Dicek sendiri tanpa mengubah apa pun. Kalau ada, jalankan pengecekan di lampiran dulu |
| Hosting apa yang dipakai saat toko memakai aplikasi? Paket gratis Render tertidur kalau tidak dipakai. | Tahap 7 | Diputuskan saat persiapan toko |
| Domain apa yang dipakai untuk email toko? | Tahap 7 | Sama dengan domain situs Lisna kalau nanti sudah ada |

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
