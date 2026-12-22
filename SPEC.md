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
| Kasir | `cashier` | Melayani cepat dan menutup shift dengan benar | Dashboard, Kasir, Riwayat Transaksi (miliknya sendiri), Pengaturan |
| Manajer stok | `inventory_manager` | Stok akurat di cabangnya | Dashboard, Inventaris, Pergerakan Stok, Prediksi Stok, Laporan, Pengaturan |
| Pemilik | `owner` | Melihat performa semua cabang | Semua, kecuali MLOps dan Manajemen Pengguna |
| Admin | `admin` | Mengelola pengguna, cabang, dan sistem | Semua |

- Kasir dan manajer stok hanya boleh membaca dan mengubah data cabangnya sendiri. Backend yang menegakkan aturan ini, bukan hanya tampilan.
- Tahap 2 menambah dua hal untuk kasir: riwayat transaksinya sendiri (sudah, 22 Des) dan buka/tutup shift (belum).
- **Mode Cermin:** admin bisa melihat aplikasi sebagai peran lain selama maksimal 30 menit. Mode ini hanya baca. Semua percobaan mengubah data ditolak dan dicatat.

## 3. Kondisi fitur

Status diperiksa pada 18 Desember 2026 dengan membaca kode dan menjalankan aplikasi.

- **Jalan:** datanya berasal dari database dan perubahannya tersimpan.
- **Bug:** tersambung ke database, tetapi hasilnya salah.
- **Mockup:** tampilannya ada, tetapi tidak tersambung. Tombol simpannya tidak menyimpan apa pun.

| Fitur | Status | Catatan |
|---|---|---|
| Login, 2FA, lupa PIN | Jalan | Dicoba 21 Des di aplikasi dengan backend dan database lokal (R3): masuk dengan username dan PIN di satu halaman `/login`, langkah kode 2FA (kode aplikasi, kode cadangan sekali pakai, dan waktu 5 menit), Lupa PIN, dan Atur PIN baru dari tautan. Yang tersisa: di lokal email tautan hanya dicatat di log karena SMTP belum diatur, jadi pengiriman email sungguhan belum dicoba. Belum ada cara bagi admin atau pemilik untuk mengatur ulang PIN pegawai yang tidak punya email. Ganti PIN dan aktivasi 2FA ada di halaman Profil sejak R9 (baris Profil) |
| Batas percobaan login dan IP di riwayat masuk | Jalan | Diperbaiki 21 Des di PR keamanan, lalu diperketat setelah review keamanan hari yang sama. Ada dua batas. Per IP browser: masuk 5 kali per menit, kode 2FA 10, lupa PIN 3, ganti PIN 5, matikan 2FA 5 (IPv6 dihitung per blok /64, alamat IPv4 dalam bentuk IPv6 dihitung sebagai IPv4). Per username: setelah 10 percobaan gagal dalam 15 menit (PIN salah, username tidak ada, akun nonaktif, kode 2FA salah, PIN salah saat ganti PIN, atau PIN/kode salah saat mematikan 2FA), masuk, kode 2FA, ganti PIN, dan matikan 2FA untuk username itu ditolak dari IP mana pun sampai 15 menit dengan pesan "Terlalu banyak percobaan masuk yang gagal". Masuk yang berhasil, termasuk langkah 2FA, mengosongkan hitungan username itu saja. Hitungan diambil dari tabel riwayat masuk (dengan indeks username dan waktu), jadi tetap berlaku setelah server dinyalakan ulang; percobaan saat terkunci dicatat (`too_many_attempts`) tetapi tidak memperpanjang kunci. Percobaan serentak untuk satu username diproses satu per satu di Postgres, jadi paling banyak 10 PIN yang diperiksa (review mengirim 60 PIN salah serentak dan 22 sempat diperiksa sebelum perbaikan ini). Admin atau pemilik bisa membuka kunci lewat `POST /auth/users/{id}/unlock-login` (tercatat di audit `LOGIN_UNLOCK`); tombolnya ada di panel akun halaman Pengguna (Tahap 2, dicoba 21 Des: audit `LOGIN_UNLOCK` tercatat). Jawaban untuk username yang tidak ada sekarang sama isi dan lamanya: sebelumnya username tak dikenal dijawab sekitar 13 ms dan akun asli sekitar 454 ms, jadi waktu jawab membocorkan akun mana yang ada; sekarang PIN tetap diperiksa bcrypt terhadap hash tiruan. Pesan gagal saat mematikan 2FA tidak lagi menyebut faktor mana yang salah. Backend hanya memakai IP browser yang dikirim server Next bersama rahasia `PROXY_SHARED_SECRET`; `X-Forwarded-For` dari siapa pun diabaikan, jadi IP di riwayat masuk dan audit Mode Cermin tidak bisa dipalsukan, dan rahasia proxy tidak pernah ikut redirect. Backend tetap menyala tanpa `PROXY_SHARED_SECRET`; rahasia yang kurang dari 32 karakter diabaikan seperti tidak ada. Selama itu backend memakai IP server Next, jadi batas per IP tetap dibagi semua pengguna (batas per username tetap jalan) sampai backend (Render) dan frontend (Vercel) memakai nilai yang sama dan cukup panjang. Di staging dan produksi backend mencatat satu pesan CRITICAL saat menyala kalau rahasianya belum bisa dipakai, server Next mencatat error sekali kalau rahasianya tidak diisi, dan backend mencatat peringatan (paling sering sekali per menit) kalau rahasia yang datang tidak cocok. Sisa: orang yang tahu sebuah username masih bisa menguncinya 15 menit dengan 10 PIN salah, sampai admin membukanya. PIN 4 angka masih bisa ditebak pelan-pelan, sekitar 960 tebakan per akun per hari, dan setiap kali pemilik akun berhasil masuk, penyerang mendapat 10 tebakan baru. Kalau frontend dijalankan sendiri tanpa platform atau reverse proxy yang menimpa `x-forwarded-for` dan `x-real-ip`, IP browser bisa dipalsukan sampai ke server Next. Uvicorn bawaan masih membaca `X-Forwarded-For` dari pengirim 127.0.0.1 dan ::1, jadi program lain di mesin backend yang sama bisa memalsukan IP; jangan set `FORWARDED_ALLOW_IPS=*` Sejak R9, PIN atau kode yang salah saat mengganti email dan PIN yang salah di langkah 2 aktivasi 2FA juga dihitung (`email_reauth_failed`, `2fa_setup_failed`), keduanya ditolak saat terkunci, dan dibatasi 5 kali per menit per IP. PIN atasan yang salah saat menyetujui diskon di layar kasir juga dihitung (`supervisor_approval_failed`) dengan batas yang sama, jadi 10 PIN salah di kasir mengunci akun atasan itu 15 menit, termasuk di halaman Masuk |
| Pembuatan admin, pemicu ML, dan path proxy tanpa izin | Jalan | Diperbaiki 21 Des di PR keamanan, dari review keamanan. Sebelumnya siapa pun, tanpa login, bisa membuat akun admin baru lewat `POST /auth/register-admin`; reviewer berhasil membuat admin dengan satu permintaan, lalu menghapusnya. Siapa pun juga bisa menjalankan batch ML lewat `POST /api/ml/run-daily-batch`. Proxy generik `/api/backend/*` bisa dipakai memanggil `/auth/refresh` dengan menulis `auth%2Frefresh`, sehingga token sesi yang seharusnya hanya ada di cookie httpOnly bisa terbaca JavaScript. Sekarang `register-admin` hanya bisa dipakai selama tabel pengguna masih kosong (admin pertama di instalasi baru) dan menjawab 403 setelah ada satu pengguna; batch ML hanya untuk admin; proxy generik mendekode path sebelum dicek, menolak slash atau backslash ter-encode dan segmen `.`/`..` dengan 400, dan membandingkan path terlarang tanpa beda huruf. Skrip `scripts/create_admin.py` dulu memakai username dan PIN 4 angka yang ditulis di kode dan diam-diam menjadikan user yang sudah ada admin; sekarang username diambil dari argumen, PIN ditanya dua kali lewat prompt tanpa ditampilkan, dan user yang sudah ada hanya dijadikan admin dengan `--promote`. Yang perlu dicek pemilik: daftar admin di database staging, karena admin yang mungkin dibuat orang lain lewat celah lama tidak terhapus otomatis |
| Undangan pengguna | Bug | Halaman menerima undangan tersambung, tetapi undangan belum bisa dikirim dari aplikasi. API undangan hanya mengirim tautan lewat email dan tidak mengembalikannya, jadi belum bisa dibagikan lewat WhatsApp |
| Master cabang | Jalan | Tampilan belum mengikuti aturan nomor cabang (bagian 4.5) |
| Checkout tunai dan QRIS | Bug | Lihat Tahap 1. Sejak R4 pilihan bayar hanya Tunai dan QRIS (Split dihapus), jadi total di layar sama dengan yang dicatat. Diskon dengan PIN atasan jalan sejak 22 Des, dari Kasir sampai struk (Tahap 1). Statusnya tetap Bug karena penjualan belum terhubung ke shift |
| Shift kasir | Bug | API buka dan tutup ada, tetapi belum ada layarnya dan penjualan tidak terhubung ke shift (Tahap 1). Daftar shift ada di Shift & kas |
| Refund | Mockup | Backend belum ada. Tombol dan modal Refund tidak lagi tampil di Kasir sejak R4; kodenya disimpan untuk Tahap 3 |
| Layanan dan Antrian di kasir | Mockup | Antrian menampilkan nama pelanggan fiktif. Tab Layanan, Antrian, dan Cek Stok tidak lagi tampil di Kasir sejak R4; kodenya disimpan untuk Tahap 4 |
| Daftar stok produk (Inventaris) | Jalan | R8: tabel barang × cabang, filter, dan panel barang dari `GET /inventory/stock/matrix`. Dicoba di aplikasi 21 Des dengan database lokal. Ubah stok dari Inventaris tidak tampil lagi karena jenis Keluar dan Opname malah menambah stok; pencatatan stok menyusul di Pergerakan Stok (Tahap 2) |
| Tambah dan ubah produk | Bug | Stok awal gagal disimpan; ubah produk menimpa harga modal jadi 80% harga jual. Tombol Barang baru dan Ubah barang tidak tampil sejak R8 sampai Tahap 2 |
| Opname, transfer, riwayat stok | Mockup | Opname dan transfer menampilkan "berhasil" tanpa menyimpan. Tidak tampil di Inventaris sejak R8 |
| Impor Excel dan tombol ekspor di Inventaris | Mockup | Tombol ekspor hanya menampilkan pesan sukses. Keduanya tidak tampil sejak R8 |
| Riwayat Transaksi | Jalan | Tahap 2: halaman Ritma membaca `GET /transactions/` (admin dan pemilik) dan `GET /transactions/mine` (kasir), satu hari per tampilan (lihat catatan di Tahap 2). Dicoba 22 Des dengan login admin, pemilik, dan kasir ke database lokal. Rincian barang, uang diterima dan kembalian, cetak ulang struk, refund, dan antrian menunggu backend |
| Manajemen Kas | Bug | Tahap 2: halaman Shift & kas Ritma membaca `GET /finance/cash-sessions` (lihat catatan di Tahap 2). Selisihnya belum menghitung penjualan tunai karena penjualan belum terhubung ke shift, dan halaman menulis itu. Dicoba 22 Des dengan login admin ke database lokal. Kas kecil, catatan, dan tanda sudah dicek menunggu backend |
| Pergerakan Stok | Mockup | API untuk mencatat ada, API untuk daftar belum |
| Manajemen Pengguna | Jalan | Tahap 2: halaman Pengguna Ritma tersambung ke `GET /auth/users` dan daftar cabang, dengan Ubah, Nonaktifkan, Aktifkan kembali, dan Buka kunci masuk (lihat catatan di Tahap 2). Dicoba 21 Des dengan login admin ke database lokal. Undangan, kolom Terakhir masuk, dan tanda terkunci menunggu backend |
| Dashboard | Jalan | Beranda Ritma (R6): kartu, heatmap cabang × 7 hari, omzet per jam, terlaris, dan "Perlu ditangani" dari API asli. Dicek 21 Des dengan data tetap dan database lokal, belum dicoba dengan login di aplikasi. Baris antrian dan kartu saran restok menyusul di Tahap 4 dan 6 |
| Pilihan cabang di sidebar | Mockup | Sejak R2 hanya label: "Semua cabang" untuk admin dan pemilik, nomor cabang sendiri untuk kasir dan manajer stok. Belum bisa memilih cabang (Tahap 2) |
| Laporan dan unduh CSV/XLSX | Jalan | Laporan Ritma (R7): kartu, omzet per hari, tabel per cabang, metode bayar, dan terlaris dari satu potret `GET /reporting/sales-overview`, dibanding periode lalu di posisi kalender yang sama. Laba kotor, tab Laba rugi dan Barang rusak, serta porsi layanan disembunyikan (lihat R7). Unduhan memakai N hari terakhir termasuk hari ini, belum periode kalender. Dicek 21 Des dengan login pemilik ke database lokal |
| Notifikasi | Jalan | Diperbarui tiap 30 detik. Tombol "Bagikan" dihapus 21 Des: jendelanya tiruan (kontak karangan, kirim dengan `setTimeout`) |
| Pengaturan Notifikasi dan AI | Mockup | Tab tiruan dan tombol "Simpan" yang tidak menyimpan sudah dihapus (Tahap 2, 22 Des). Belum ada tabel atau API pengaturan sama sekali, baik untuk toko, struk, notifikasi, AI, maupun WhatsApp |
| Profil: data diri, Ganti PIN, verifikasi 2 langkah, riwayat masuk | Jalan | Dicoba 21 Des di aplikasi dengan backend dan database lokal (R9), dengan akun uji yang dihapus lagi: data diri tersimpan di `users`, PIN baru cocok dengan `pin_hash`, 2FA aktif lalu mati lagi (`two_factor_enabled`, kunci, dan kode cadangan ikut kosong), dan riwayat masuk menampilkan baris `login_activities` dengan perangkat dari browser. Perbaikan review keamanan (ganti email dengan PIN, aktivasi 2FA dengan setup token dan PIN, sesi lain keluar setelah PIN atau 2FA berubah, kode TOTP sekali pakai) juga dicoba di aplikasi dengan database uji sementara (lihat Hasilnya R9). Foto profil dan "Persetujuan kamu hari ini" belum tampil karena API-nya belum ada. Kolom IP di riwayat menampilkan IP browser yang sebenarnya setelah `PROXY_SHARED_SECRET` diisi sama di server Next dan backend; tanpa itu yang tercatat alamat server Next |
| Prediksi Stok | Jalan | Kosong sampai batch AI dijalankan. Sejak 21 Des data contoh (baris supermarket, grafik mingguan, spanduk "Kritis", panel Info Model) hanya tampil kalau data demo dinyalakan; sebelumnya muncul setiap kali API belum punya prediksi. Stok saat ini dan keyakinan yang belum diketahui ditulis "—" (dulu 0 dan 80%) |
| Penjelasan AI, What-If, pelatihan di MLOps | Mockup | MLOps tetap kosong walau batch sudah jalan: backend menyimpan nama metrik huruf besar (MAE, WAPE), halaman mencari huruf kecil (accuracy, mape) |
| Penjualan saat offline | Mockup | API sinkronisasi ada, kasir belum memakainya |

**Aturan status:** status hanya boleh berubah jadi "Jalan" di PR yang sama dengan kodenya, setelah fiturnya dicoba di aplikasi dan barisnya dicek di database.

## 4. Aturan bisnis

### 4.1 Harga, diskon, dan total

- Harga diambil server dari tabel produk. Harga kiriman browser diabaikan.
- Kasir tidak boleh memberi diskon. Admin, pemilik, dan manajer stok boleh. Server yang menegakkan aturan ini, dan nama pemberi diskon tercatat di transaksi.
- Kalau yang melayani adalah kasir, atasan memasukkan username dan PIN-nya di layar kasir untuk menyetujui diskon. Penjualan tetap masuk shift kasir. Kalau yang login di kasir adalah admin atau pemilik, PIN tidak diminta.
- Yang boleh menyetujui hanya pengguna aktif dengan peran admin, pemilik, atau manajer stok. Manajer stok hanya untuk cabangnya sendiri.
- PIN dicek satu kali saat atasan menyetujui. Server lalu memberi kode persetujuan yang berlaku 5 menit, sekali pakai, dan hanya untuk kasir, cabang, dan isi keranjang itu. PIN tidak disimpan di browser.
- Salah PIN dibatasi 5 kali per menit, sama seperti login. Setiap percobaan, berhasil atau gagal, tercatat.
- Diskon butuh koneksi ke server. Saat offline, tombol diskon dinonaktifkan.
- Mengubah diskon, barang, atau jumlahnya setelah disetujui berarti meminta persetujuan baru. Tanpa aturan ini, persetujuan 50% untuk belanja Rp 50.000 bisa dipakai untuk belanja Rp 2 juta. Jadi atasan dipanggil setelah isi keranjang selesai. Hal yang sama berlaku kalau harga produknya berubah dalam 5 menit itu, karena totalnya tidak lagi sama dengan yang dilihat atasan.
- Tidak ada batas besar diskon untuk peran yang boleh memberi diskon. Diskon boleh sampai 100%.
- Diskon dikirim sebagai persen, per barang atau per transaksi. Server menghitung nilainya: diskon per barang dulu, lalu diskon transaksi dari sisanya.
- Promo berjalan otomatis tanpa PIN. Bentuknya potongan persen atau rupiah untuk produk, kategori, atau layanan, berlaku di semua cabang atau cabang tertentu, dengan jadwal mulai dan selesai (WIB), sama seperti model promo di situs Lisna. Promo dibuat admin atau pemilik. Diskon manual dihitung dari harga setelah promo.
- Transaksi menyimpan subtotal, total diskon, total yang dibayar, dan penyetuju diskon. Setiap barang menyimpan persen dan nilai diskonnya, ditambah bagiannya dari diskon transaksi, jadi jumlah semua barang sama dengan total yang dibayar. Laporan omzet, terlaris, dan laba memakai total yang dibayar.
- Total di layar, struk, dan database harus sama persis.
- Nilai uang dibulatkan ke rupiah terdekat.

### 4.2 Transaksi

- Satu transaksi disimpan utuh atau tidak sama sekali.
- Stok tidak boleh minus. Kalau stok kurang, transaksi ditolak dengan pesan yang jelas. Satu-satunya pengecualian adalah penjualan offline: saat sinkron, penjualan itu selalu diterima walau stok jadi minus, lalu barangnya ditandai di Inventaris untuk dicek manajer stok.
- Setiap transaksi membawa `client_txn_id`, supaya pengiriman ulang tidak mencatat penjualan dua kali. Kiriman ulang dengan cabang, metode bayar, dan jumlah per barang yang sama mengembalikan transaksi yang sudah tercatat. Id yang sama untuk penjualan lain ditolak (409 `TRANSAKSI_SUDAH_TERCATAT`) tanpa mencatat apa pun, dengan id dan total transaksi lama kalau cabangnya sama.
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
- Status stok satu barang di satu cabang (R8) memakai satu aturan di semua layar dan di backend (`determine_stock_status`, ringkasan stok):
  - habis (`OUT_OF_STOCK`): stok ≤ 0;
  - kritis (`CRITICAL`): stok ≤ minimum (`min_stock`);
  - pesan ulang (`LOW`): minimum < stok ≤ batas pesan (`reorder_point`), jadi tidak pernah terjadi kalau batas pesan ≤ minimum;
  - `OVERSTOCK`: stok ≥ maksimum dan di atas batas pesan;
  - selain itu aman (`SAFE`).
  - Cabang tanpa baris stok untuk barang itu tidak punya status ("—").
  - Sebelum review R8, `LOW` berarti stok ≤ 1,5 × minimum, jadi "stok rendah" di Laporan tidak sama dengan pesan ulang di Inventaris.
- "Stok kritis" di Beranda, angka menu Inventaris, dan Inventaris adalah jumlah baris stok yang habis atau kritis, hanya untuk barang aktif dan cabang aktif yang tidak dihapus. "Stok rendah" di Laporan adalah habis + kritis + pesan ulang dari baris yang sama.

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

### 4.11 Tampilan dan merek

Ini hasil redesign (Tahap 1R). Bagian yang belum diputuskan diberi tanda (usulan).

- Aplikasi memakai merek sendiri, bukan merek Lisna, supaya bisa dijual ke toko lain.
- **Nama: Ritma.** Diambil dari "ritme", yaitu irama harian toko: buka shift, berjualan, isi stok, tutup shift. Nama ini menggantikan "InsightSphere", yang sudah dipakai beberapa produk lain. Sebelum dipakai resmi, nama ini perlu dicek di PDKI (DJKI) dan dicek ketersediaan domainnya.
- **Gaya logo** mengikuti contoh "odd staple": huruf kecil yang tebal dan membulat, dengan satu tanda kecil yang bermakna. Logo harus tetap jelas di favicon 16 px, ikon aplikasi, sidebar, dan struk thermal 58 mm hitam-putih. Maknanya ada di bentuk, bukan di warna, supaya tidak hilang di cetakan satu warna.
- **Logo: "Ayunan"** (20 Des 2026), menggantikan "batang menyala". Lengan huruf r mengayun ke atas, dan bolanya menjadi titik huruf i: satu gerak, satu ketukan.
  - Batang grafik ditinggalkan karena bentuknya sama dengan ikon menu Laporan, ikon sinyal ponsel, dan logo analitik lain.
  - Huruf logo digambar sendiri dari batang berujung bulat, dengan tebal 30 pada tinggi-x 100, jadi tidak diketik dengan font. Palang t dibuat 22 supaya tidak tampak lebih tebal. Cincin a melewati garis dasar dan tinggi-x sebesar 1,5.
  - Sumber geometri ada di `docs/brand/sumber/ritma_logo.py`. File master ada di `docs/brand/logo/`, dan panduan lengkapnya di `docs/brand/panduan-logo.html`.
  - Versi warna:
    - utama: arang di latar terang, bola ikut arang;
    - di atas lime: arang;
    - di atas arang: huruf krem dan bola lime, dengan batang 7 % lebih tipis;
    - satu warna hitam untuk struk thermal, dan satu warna putih untuk foto.
  - Simbol "ri" dipakai untuk ikon aplikasi, favicon, dan avatar. Di bawah 32 px dipakai potongan kecil yang batangnya lebih tebal dan celahnya lebih lebar.
  - Versi bertumpuk (ubin ikon di atas kata) dipakai di layar Masuk, splash, dan media sosial. Simbol tidak ditaruh di samping kata, karena kata sudah memuatnya.
  - Ruang kosong di sekeliling logo minimal satu diameter bola. Ukuran minimum kata adalah 64 px di layar, 15 mm di cetakan, dan 14 mm di struk.
  - Kontras: krem di arang 12,2:1, lime dan arang 11,8:1. Lime di atas putih hanya 1,2:1, jadi lime tidak dipakai untuk teks, garis, atau bola di latar putih.
- **Nuansa:** seperti karya design agency, santai, tidak kaku atau korporat, dan condong ke selera Gen Z, tapi fungsi dan tujuan setiap layar tetap jelas.
  - **Gaya yang santai:** huruf judul besar dengan dua warna, sapaan dan teks yang ramai, tata letak bento (kartu beragam ukuran), lime sebagai aksen, ilustrasi dan animasi kecil, dan halaman kosong yang ramah.
  - **Tetap serius:** angka, tabel, tombol uang (Bayar, Refund, Tutup shift), dan pesan error tampil jelas tanpa hiasan.
  - Setiap layar menjawab satu pertanyaan, dan angka terpenting tampil paling besar.
  - Navigasi selalu punya label teks, dan status tidak hanya ditandai dengan warna.
- **Navigasi:** satu sidebar kiri berisi semua halaman yang dikelompokkan, ditambah bar atas untuk alat. Polanya diambil dari video referensi dashboard POS multi-toko (keputusan pemilik project, 19 Des 2026). Sidebar ini menggantikan menu pil di atas dan rel ikon yang disetujui 18 Des.
  - Sidebar, dari atas ke bawah: logo, pilihan cabang ("Semua cabang · 10 cabang"), menu per kelompok dengan label kecil, status sinkron cabang, dan profil. Menu profil berisi Profil dan Keluar.
  - Menu yang aktif tampil sebagai pil putih dengan ikon berlatar lime. Menu bisa membawa angka, misalnya Antrian 6 (arang) dan Inventaris 7 kritis (kuning).
  - Bar atas berisi pencarian (Ctrl K), mode gelap, bantuan, notifikasi, dan tombol lime "Buka kasir".
  - Kepala halaman: judul (di Beranda berupa sapaan "Selamat siang, Sari" berukuran 28 px, supaya tidak mengalahkan angka), lalu satu baris keterangan seperti tanggal dan status cabang. Status sinkron hanya ada di sidebar. Di kanan ada rentang waktu dan tombol halaman.
  - Filter daftar memakai tab berangka (misalnya Semua 1.284, Tunai 872), lalu satu baris filter: cari, cabang, kasir, dan tanggal.
  - Detail data yang dipilih tampil di panel kanan setinggi halaman. Panel ini berisi linimasa status, daftar barang, total, orang yang terlibat, dan tombol aksi.
  - Usulan gerak, untuk tahap kode:
    - Pil menu aktif bergeser ke menu baru.
    - Kartu halaman lama memudar dengan blur, lalu kartu halaman baru masuk bergantian.
    - Angka KPI menghitung naik.
    - Semua gerak dimatikan saat pengguna memilih kurangi gerak.
  - Di ponsel, sidebar berubah menjadi tombol yang membuka kisi semua halaman.
  - Halaman Kasir tetap layar penuh tanpa navigasi.
  - Kelompok di sidebar, disetujui pemilik project pada 18 Des 2026:

    | Kelompok | Halaman | Peran utama |
    |---|---|---|
    | Beranda | Dashboard | semua |
    | Penjualan | Kasir, Transaksi, Shift & kas, Antrian, Promo | kasir, pemilik |
    | Stok | Inventaris, Pergerakan stok, Saran restok | manajer stok, pemilik |
    | Laporan | Laporan, Penjelasan AI, MLOps (admin) | pemilik, admin |
    | Pengaturan | Pengguna (admin), Cabang, Pengaturan, Profil | admin; Profil untuk semua |

  - Setiap peran hanya melihat kelompok dan halaman yang boleh dibukanya (bagian 2).
    - Kasir melihat Beranda, Penjualan (Kasir, transaksinya sendiri, shiftnya), dan Profil.
    - Manajer stok melihat Beranda, Stok, dan Laporan.
  - Halaman kasir mengutamakan kecepatan: target sentuh besar dan pintasan keyboard.
  - **Tombol:**
    - Satu tombol besar arang per layar untuk aksi utama, misalnya Bayar.
    - "Buka kasir" di bar atas berwarna lime supaya tidak bersaing dengan tombol arang halaman (19 Des 2026).
    - Aksi yang berulang di banyak kartu memakai tombol bulat arang berikon, bukan pil bertulisan, supaya tidak bersaing dengan aksi utama.
    - Target sentuh minimal 44 px.
    - Lime tidak dipakai untuk tombol yang bersebelahan dengan chip lime, supaya tombol dan label tidak tertukar.
- **Gaya bahasa:** ringkas, dan "kamu" hanya dipakai saat aplikasi menyapa pengguna. Tidak memakai "Anda".
  - Contoh: "Shift ditutup. Selisih Rp 0.", "Belum ada penjualan hari ini", "Stok kamu menipis di 3 barang".
  - Pesan untuk pelanggan, seperti WhatsApp antrian dan struk, berbicara atas nama toko dengan sapaan "Kak" (usulan). Contoh: "Halo Kak Rina, pesanan A-012 sudah selesai dan siap diambil."
- **Palet** diambil persis dari gambar referensi "Health Records Dashboard" dengan mengukur nilai pikselnya, sesuai permintaan pemilik project, dan sudah disetujui (18 Des 2026). Kontras setiap pasangan sudah dicek dengan rumus WCAG.

  | Peran | Terang | Gelap |
  |---|---|---|
  | Latar aplikasi | `#FFFFFF` | `#141416` |
  | Kartu, tabel, panel kanan, sidebar, modal | `#FFFFFF` bergaris `#E4E4E8` | `#1C1C1F` bergaris `#2C2C31` |
  | Kotak di dalam kartu | `#FFFFFF` bergaris `#EBEBEE` | `#26262A` |
  | Kolom isian | `#FFFFFF` bergaris `#8E8E91` (3,3:1) | `#26262A` bergaris `#74747C` |
  | Pil: menu, tanggal, tombol bersegmen, chip, baris terpilih | `#EEEDF2` | `#2C2C31` |
  | Cincin tombol ikon dan tombol outline | `#E0E0E0` | `#3A3A40` |
  | Garis pemisah | `#EBEBEE` | `#2A2A2F` |
  | Teks utama | `#000000` | `#F2F2F4` |
  | Arang: tombol utama, menu aktif, batang grafik | `#2E2D33`, teks di atasnya `#FFFFFF` | `#ECECEF`, teks `#141416` |
  | Teks kedua | `#66666A` (4,9:1 di pil) | `#A2A2A9` |
  | Abu judul dua warna, hanya teks besar | `#8E8E91` (3,3:1) | `#7E7E85` |
  | Lime: aksen, item terpilih, kenaikan, status baik | `#D8FD68`, teks di atasnya `#2E2D33` (11,8:1) | `#D8FD68` |
  | Merah: masalah (bukan dari referensi) | teks `#C4272C` (5,7:1), latar `#FDECEC` | teks `#FF8E92`, latar `#3B1D20` |
  | Kuning tua: peringatan (bukan dari referensi) | teks `#8A5A00` (5,4:1), latar `#FEF3DC` | teks `#F0C266`, latar `#382C12` |

  - Hanya dua warna yang menyimpang dari referensi, dan keduanya karena terlalu pucat untuk teks. Abu label `#7A7A7A` (4,1:1) diganti `#66666A`. Abu judul `#9F9FA1` (2,6:1) diganti `#8E8E91`.
  - Semua komponen berlatar putih dengan garis tepi tipis (keputusan pemilik project, 20 Des 2026). Ini menggantikan kartu `#FAFAFA` dari referensi. Ada satu kartu sorotan lime per halaman, dan judul kartu diberi penanda kotak kecil lime. Ini menggantikan percobaan sebelumnya yang memakai abu-abu kehijauan (`#F3F4EF`) dan lime `#D4F45A`.
  - Status "baik" memakai chip lime dengan teks arang (13:1), tanpa hijau terpisah. Status selalu disertai teks, tidak hanya warna.
- **Huruf:**
  - **Bricolage Grotesque** untuk judul halaman dan sapaan. Logo tidak memakai font, karena hurufnya digambar sendiri.
  - **Geist** untuk semua teks UI, angka, dan tabel. Angka memakai lebar seragam (`tabular-nums`) supaya kolom uang rata.
  - **Geist Mono** untuk kode seperti SKU dan nomor transaksi (usulan).
  - Ketiganya gratis (lisensi OFL).
- Lime hanya dipakai sebagai isian di belakang teks gelap: chip, item terpilih, dan batang yang dipilih pengguna. Periode yang belum selesai tidak diberi lime. Teks atau garis tipis berwarna lime di atas putih tidak terbaca, jadi tidak dipakai.
- Merah khusus untuk masalah dan peringatan.
- **Aturan angka dan grafik dashboard** (hasil audit dengan skill dashboard-design, disetujui 20 Des 2026):
  - Hari yang sedang berjalan dibandingkan dengan "biasa" pada jam yang sama, yaitu median omzet sampai jam itu pada 4 hari sejenis terakhir. Hari yang baru setengah jalan tidak boleh dibandingkan dengan omzet sehari penuh.
  - Batang grafik berwarna abu muda `#EEEDF2` dengan tutup arang 3 px, dan tingginya sebanding dengan nilainya. Periode yang belum selesai (jam berjalan, hari ini) dan perkiraan model digambar bergaris putus-putus tanpa isi. Pembanding (kemarin, rata-rata bulan lalu) berupa garis putus-putus abu.
  - Heatmap memakai tingkat: abu untuk sehat, kuning untuk 70–84%, dan merah untuk di bawah 70%. Tingkat merah juga diberi tanda ▾, supaya tidak hanya dibedakan warna.
  - Satu angka hanya tampil sekali sebagai klaim. Kalau tampil di tempat lain, nilainya harus sama.
  - Tidak ada kalimat di layar dashboard. Penjelasan diletakkan di tooltip, dan yang tampil hanya nama, angka, satuan, serta pembanding satu-dua kata. Teks bantuan formulir dan halaman kosong boleh berupa kalimat.
  - Masalah ditandai di datanya. Daftar "Perlu ditangani" berisi masalah yang tidak punya tempat lain, dan tiap barisnya punya satu tombol kerja (Cek, Telepon, Kabari, Lihat).
  - Cabang ditandai "Sepi transaksi" kalau sedang buka menurut jam bukanya dan tidak ada transaksi selama 60 menit atau lebih (usulan, R6).
  - Dasar yang kecil tidak boleh berteriak. Persen tidak dihitung dari dasar di bawah 5 transaksi, dan omzet dengan "biasa" di bawah Rp 50.000 tidak diberi warna kuning atau merah (R6).
  - Selisih kas ditampilkan sebagai jumlah selisih mutlak semua shift, jadi kurang dan lebih tidak saling menghapus. Kartu merah kalau ada satu shift saja yang selisih (R6).
  - Data contoh di semua papan memakai satu set angka yang saling cocok, dengan tanggal mengikuti kalender 2026 (18 Des 2026 jatuh hari Jumat). Kecocokannya dicek dengan skrip, bukan dengan mata.
- Bentuk mengikuti referensi dashboard dan POS yang dikirim pemilik project:
  - sudut kartu besar;
  - tombol, menu, input, dan chip berbentuk pil;
  - tombol ikon bulat;
  - ikon garis tipis (Lucide).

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
| `sales` | `transactions`, `transaction_items`, `discount_approvals` |
| `finance` | `cash_sessions`, `petty_cash_transactions` |
| `reporting`, `notification` | `report_exports`, `notifications` |
| `observability` | `audit_events`, `etl_job_logs`, `dead_letter_queue` |
| `intelligence`, `dataset` | `ai_prediction_logs`, `ai_model_metrics`, `ml_feature_store`, `stores`, `sales_transactions` |

Daftar endpoint tidak ditulis di sini supaya tidak usang. Lihat `http://localhost:8000/docs` saat backend berjalan.

**Tampilan:** aturan warna, huruf, dan jarak berasal dari file token di `frontend/src/app/lib/` (misalnya `colors.ts`, `typography.ts`). Nilai warna terang dan gelap, ukuran huruf, dan sudut ada di `frontend/src/styles/theme.css`. Semua teks lewat `i18n.tsx` dalam bahasa Indonesia dan Inggris.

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
| Persetujuan diskon terikat pada isi keranjang: barang, jumlah, atau diskon berubah berarti minta persetujuan baru (21 Des 2026) | Supaya persetujuan untuk belanja kecil tidak bisa dipakai untuk belanja besar |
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
| Redesign seluruh UI/UX sebelum melanjutkan sisa Tahap 1 (18 Des 2026) | Keputusan pemilik project |
| Aplikasi memakai merek sendiri, bukan merek Lisna; palet lime, hitam arang, dan abu-abu muda (18 Des 2026) | Supaya aplikasinya bisa dijual ke toko lain dengan mereknya sendiri |
| Navigasi: sidebar kiri dan bar atas (19 Des 2026), menggantikan menu pil dan rel ikon (18 Des) | Mengikuti video referensi dashboard yang dipilih pemilik project |
| Huruf: Bricolage Grotesque untuk judul dan logo, Geist untuk teks UI dan angka (18 Des 2026) | Kepribadian Gen Z dibawa huruf judul, sedangkan data tetap jelas dan kolom angka rata |
| Nama merek: Ritma, dengan logo bergaya "odd staple" (18 Des 2026) | InsightSphere, Laci, Rapi, Beres, Inventra, Tilla, Nera, dan Tara sudah dipakai produk lain. Ritma pendek, tidak norak, dan tidak mengikat produk ke satu jenis toko. |
| Logo "Ayunan" menggantikan "batang menyala", dan huruf logo digambar sendiri (20 Des 2026) | Audit logo lama: batang grafiknya sama dengan ikon Laporan dan logo analitik lain, hurufnya sama dengan judul halaman, dan makna "menyala" hilang di struk satu warna |
| Aturan angka dan grafik dashboard dari audit skill dashboard-design (20 Des 2026), lihat 4.11 | Audit menemukan Bekasi Timur merah 58% karena hari yang baru setengah jalan dibandingkan dengan omzet sehari penuh, batang tertinggi di grafik per jam terpotong sama tinggi, dan semua nama hari memakai kalender 2025 |
| Larangan lime di `colors.ts` serta larangan `font-extrabold` dan `font-mono` di aturan ESLint dicabut di R1, dan test `hardcode-*` yang terkait disesuaikan (20 Des 2026) | Keputusan pemilik project. Desain Ritma memakai lime sebagai aksen, Bricolage 800 untuk judul, dan Geist Mono untuk kode. Larangan lain tetap berlaku |
| Halaman yang masih mockup tetap tampil di menu sidebar sampai tersambung (20 Des 2026) | Keputusan pemilik project. Isi palsu di dalam halamannya tetap mengikuti 4.10, dan tombol palsunya dihapus di Tahap 2 |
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

Urutan: layar sukses dan struk dulu (selesai), lalu redesign UI/UX (Tahap 1R), lalu diskon, lalu penjualan terhubung ke shift.

- [x] Layar sukses menampilkan total dan kembalian (atau kurang bayar) yang tercatat di server. Struk thermal 58 mm menampilkan barang, total, pembayaran, serta tanggal dan jam yang tercatat di server.
- [x] Diskon ikut tercatat beserta nama pemberinya, dan kasir tidak bisa memberi diskon.
  - [x] Backend (21 Des 2026): `POST /transactions/discount-approvals` memeriksa PIN atasan dan memberi kode sekali pakai, dan `POST /transactions/` menghitung serta mencatat diskon. Diskon dari kasir tanpa kode ditolak. Dicoba ke backend yang berjalan dengan salinan database lokal: belanja Rp 98.000 dengan diskon 10% untuk satu barang dan 5% untuk transaksi tercatat Rp 84.550 beserta nama atasannya, dan stok berkurang.
  - [x] Tampilan (22 Des 2026): tombol "Minta diskon · PIN atasan" di Kasir, jendela diskon (papan `MintaDiskon`), serta baris diskon di pesanan, layar sukses, dan struk.
    - Diskon diisi untuk seluruh pesanan atau per barang, tidak keduanya sekaligus. Admin, pemilik, dan manajer stok yang login sendiri melihat "Beri diskon" tanpa bagian PIN.
    - Username, PIN, dan kode persetujuan hanya ada di memori. Barang, jumlah, atau harga yang berubah dan waktu 5 menit yang lewat langsung melepas diskon dengan keterangan di dekat total; isian terakhirnya tetap ada saat diminta lagi. Kalau server menolak kodenya saat bayar, penjualan tidak disimpan dan kasir diminta meminta persetujuan lagi.
    - Bayar ulang setelah koneksi putus ikut membandingkan persen diskon, sama seperti server.
    - Beda dari papan: petunjuk "5× salah, tunggu 1 menit" diganti pesan saat batas tercapai, karena batas sebenarnya 10 PIN salah per akun (terkunci 15 menit) dan 5 percobaan per menit per IP. Subtotal hanya tampil kalau ada diskon.
    - Dicoba 22 Des di aplikasi dengan login kasir ke database lokal. Diskon 12,5% untuk satu barang dibayar tunai (Rp 80.500 jadi Rp 71.125) dan diskon 5% untuk pesanan dibayar QRIS (Rp 80.500 jadi Rp 76.475). Keduanya tercatat di `transactions` dan `transaction_items` beserta penyetujunya, kodenya terpakai, dan stok berkurang. PIN salah, akun kasir sebagai penyetuju, keranjang yang berubah, dan kode kedaluwarsa ditolak tanpa transaksi. Layar dicek di lebar 375, 768, dan 1366 px, serta mode gelap di HP. Belum dicoba di HP sungguhan, dan "Beri diskon" tanpa PIN belum dicoba di aplikasi.
- [x] Chip kategori di Kasir terlihat lagi dan kolom cari kembali setinggi 48 px (22 Des 2026). Sebelumnya keduanya menyusut (chip sampai 0 px, kolom cari 24 px) begitu daftar barang lebih panjang dari layar. Dicek di aplikasi di lebar 375, 768, dan 1366 px.
- [x] Tanggal transaksi memakai waktu Jakarta (WIB) dan ditentukan server, termasuk ringkasan "hari ini".
- [ ] Penjualan terhubung ke shift, dan kasir wajib membuka shift dulu. Sekarang semua transaksi tercatat tanpa shift.
- [x] Sembunyikan Refund, Layanan, dan Antrian sampai benar-benar berfungsi. Hapus bayar Split, yang sekarang tercatat sebagai tunai penuh.

**Selesai kalau:** buka shift → jual dengan diskon → cetak struk → tutup shift menghasilkan selisih Rp 0.

### Tahap 1R — Redesign UI/UX

Dikerjakan sebelum sisa Tahap 1. Desain disepakati dulu, baru kodenya dikerjakan.

- [x] Peta semua halaman: 12 halaman utama, 6 halaman akun, kerangka navigasi, dan layar baru dari keputusan bagian 4.
- [x] Pedoman merek (bagian 4.11): nama Ritma, logo, huruf, palet, dan gaya bahasa.
  - [x] Logo "Ayunan" beserta kitnya di `docs/brand/`: master SVG, PNG, favicon dan ikon web, papan presentasi, dan panduan logo (20 Des 2026).
  - [x] Logo baru dipasang di canvas desain (20 Des 2026): sidebar, header Kasir, panel lima halaman akun (hiasan batang diganti simbol "ri" besar), dan baris "dibuat dengan ritma" di pratinjau struk.
  - [ ] Logo baru dipasang di aplikasi: favicon, sidebar, halaman Masuk, dan struk.
  - [ ] Nama dan logo dicek di PDKI.
- [x] Kerangka navigasi: lima kelompok halaman (bagian 4.11). Menu atas berbentuk pil dan rel ikon diganti sidebar dan bar atas pada 19 Des 2026.
- [x] Token: warna, huruf, sudut, jarak, bayangan, dalam mode terang dan gelap (disetujui 20 Des 2026). Semuanya ada di papan "Token desain" di canvas.
  - Warna jadi 29 token bernama, misalnya `bg.panel`, `text.secondary`, `action.ink`, dan `danger.text`. Mode gelap memakai latar #141416 dan panel #1C1C1F, bukan hitam pekat. Tombol utama berbalik jadi terang (#ECECEF) dengan teks gelap. Lime tidak berubah, dan cincin fokus di mode gelap memakai lime.
  - Semua 28 pasangan warna yang dipakai lolos kontras di kedua mode: teks biasa minimal 4,5 : 1, sedangkan teks besar, garis input, fokus, dan grafik minimal 3 : 1.
  - Token baru `border.input` (#8E8E91 terang, #74747C gelap) membuat garis input mencapai 3 : 1. Garis kartu dan tombol tetap tipis.
  - Keputusan pemilik project (20 Des 2026): semua komponen di mode terang berlatar putih, termasuk sidebar, kartu, tabel, panel kanan, modal, kotak di dalam kartu, dan kolom isian. Pemisahnya garis tipis: `border.panel` (#E4E4E8) untuk kartu dan panel, satu garis di kanan sidebar, `border.divider` (#EBEBEE) untuk kotak di dalam kartu, dan `border.input` untuk kolom isian. Abu hanya dipakai untuk penanda keadaan: pil dan tombol bersegmen, baris terpilih, tile ikon, sel heatmap, dan kolom terkunci. Mode gelap tidak berubah. Sudah diterapkan ke semua papan di canvas.
  - Huruf: 11 gaya, dari `display.xl` 40 px sampai `micro` 11 px. Di HP, input memakai 16 px.
  - Sudut: 4, 8, 12, 16, 24, 28 px, dan bulat penuh. Nilai lama 14, 18, 20, dan 22 px disatukan. Jarak memakai kelipatan 4, ditambah 2 dan 6 untuk dalam komponen. Target sentuh 44 px.
  - Pembeda utama adalah garis, bukan bayangan. Tiga tingkat bayangan hanya untuk menu aktif, popover, dan modal.
  - Gerak: 120, 200, dan 320 ms, pil menu 360/550 ms, kartu bergantian 45 ms, dan angka naik 950 ms. Semua gerak mati saat pengguna memilih kurangi gerak.
  - Saat masuk ke kode, nilai di `src/app/lib/` (`colors`, `typography`, `radii`, `spacing`, `elevation`, `motion`) diganti dengan token ini. Sebelum R1, `colors.ts` memakai indigo dan melarang lime. Pemilik project setuju larangan itu dicabut di R1 (20 Des 2026), dan sudah dicabut.
- [ ] Desain per halaman, termasuk layar baru: PIN atasan, buka/tutup shift, refund, layanan dan antrian, promo, saran restok. Semua contoh tampilan ada di canvas desain "Ritma — Dashboard pemilik" di claude.ai (https://claude.ai/artifact/BP3suPA12SN1mU1aXikcRv), yang baru bisa dibuka pemilik project.
  - [x] Dashboard pemilik, dengan tata letak Monitor grid (18 Des 2026).
  - [x] Kasir layar penuh (18 Des 2026). Kartu produk bertempat foto dengan tombol bulat arang "+" (44 px). Barang yang sudah di keranjang menampilkan tombol − / + berukuran 44 px di baris sendiri.
  - [x] Minta diskon dengan PIN atasan, buka shift, tutup shift dengan hitung buta (dua langkah), serta sukses bayar dengan pratinjau struk 58 mm (18 Des 2026).
    - Struk mencetak nama toko, bukan Ritma, ditambah baris kecil "dibuat dengan ritma" di bawahnya.
    - Di layar sukses, kembalian tampil paling besar. Panel pesanan memuat antrian ditunggu, promo otomatis, tombol "Minta diskon · PIN atasan", dan bayar Tunai/QRIS. Chip antrian hari ini ada di bawah.
  - [x] Grup Penjualan: Riwayat transaksi, Shift & kas, Antrian, Promo (18 Des 2026). Keempatnya kini memakai sidebar dan bar atas (lihat kerangka baru di bawah).
    - Riwayat transaksi: tabel dan detail berdampingan. Transaksi berdiskon dan refund diberi tanda di tabel. Refund butuh PIN atasan.
    - Shift & kas: semua shift hari ini dalam satu tabel, dan shift yang selisih ada paling atas. Panel detail berisi rincian hitung buta dan catatan kasir. Kas kecil tampil per catatan.
    - Antrian: papan per cabang dengan kolom Menunggu, Dikerjakan, dan Siap diambil. Antrian yang sudah diambil ada di tab Diambil. Antrian yang lewat janji diberi tanda merah dan tombol untuk mengabari pelanggan lewat WA.
    - Promo: daftar promo berjalan, terjadwal, dan selesai, lengkap dengan jumlah pemakaian dan total potongan. Formulir promo baru: persen atau nominal; untuk barang, kategori, atau layanan; semua cabang atau cabang pilihan; waktu mulai dan selesai dalam WIB. Ada pratinjau harga di kasir.
  - [x] Grup Stok: Inventaris, Pergerakan stok, Saran restok (18 Des 2026). Ketiganya kini memakai sidebar dan bar atas.
    - Status stok per cabang ada tiga: habis (stok 0, merah), kritis (stok ≤ minimum, kuning), dan pesan ulang (stok ≤ batas pesan, abu-abu). Warnanya makin kuat makin mendesak. Kuning untuk kritis sama dengan kartu Stok kritis di dashboard.
    - Inventaris: tabel barang × 10 cabang, diurutkan dari yang paling kritis. Barang yang dipilih tampil di panel kanan: foto, SKU, harga jual dan modal, minimum dan batas pesan, total stok, pergerakan terakhir, saran restok, serta tombol Transfer, Opname, dan Ubah barang. Layanan dibuka lewat tombol Layanan karena tidak punya stok. Usulan: manajer stok hanya melihat satu kolom, yaitu cabangnya sendiri.
    - Pergerakan stok: pilihan untuk menampilkan catatan staf atau penjualan dari kasir. Ada filter Masuk, Transfer, Pemakaian, Rusak, dan Opname. Tiap baris menampilkan jumlah, sisa stok, dan siapa yang mencatat. Formulir "Catat pergerakan" menampilkan pratinjau stok kedua cabang sebelum disimpan.
    - Saran restok: urutan berdasarkan perkiraan kapan barang habis, dihitung dari penjualan 4 minggu terakhir. Usulan rumus saran beli: 2 minggu penjualan + minimum − stok sekarang, dibulatkan per dus. Panel detail berisi grafik penjualan per minggu, hitungan saran beli, jumlah beli yang bisa diubah, dan pilihan transfer dari cabang yang stoknya cukup. Usulan: tombol "Unduh daftar belanja" untuk barang yang dipilih, dan pilihan "Model AI · data contoh" untuk saran versi demo.
  - Dashboard pemilik: baris stok kritis sekarang menyebut barang yang sudah habis (Buku Gambar A4, Cempaka Putih) agar sama dengan layar Kasir.
  - [x] Kerangka baru dari video referensi, yaitu sidebar dan bar atas, dibuat sebagai komponen bersama di canvas (disetujui 19 Des 2026).
    - Contoh pertama: Beranda dan Riwayat transaksi.
    - Beranda: sapaan dengan status cabang dan empat kartu angka berikon dan pembanding. Kartu "Cabang di bawah biasa" dilebur ke heatmap dan daftar "Perlu ditangani". Saran restok tampil sebagai kartu lime, dan tiap baris "Perlu ditangani" punya tombol kerja (audit 20 Des 2026).
    - Riwayat transaksi: kartu angka diganti tab berangka dan satu baris keterangan. Detail pindah ke panel kanan dengan linimasa bayar → antrian → siap diambil.
    - Semua halaman Penjualan dan Stok sudah dipindah ke kerangka ini (disetujui 19 Des 2026). Kasir tetap layar penuh.
    - Pola yang sama di tiap halaman: judul dan satu baris keterangan menggantikan kartu angka, lalu tab berangka, baris filter, dan panel kanan dengan tombol tutup. Angka tab berwarna merah kalau menandai masalah, misalnya Ada selisih dan Lewat janji.
    - Shift & kas: panel kanan berisi linimasa shift (dibuka → kas kecil → ditutup → menunggu dicek) dan rincian hitung buta. Kas kecil jadi tabel di bawah daftar shift.
    - Antrian: tab Aktif, Lewat janji, Diambil, dan Semua. Panel kanan berisi linimasa antrian, pekerjaan, total, orang, serta tombol "Kabari lewat WA" dan "Tandai selesai".
    - Promo dan Pergerakan stok: formulir pindah ke panel kanan. Tombol "Promo baru" dan "Catat pergerakan" ada di kepala halaman.
    - Inventaris: tabel 10 cabang dipadatkan agar muat di samping panel kanan. Tidak ada lagi sel tabel yang digabung.
    - Komponen lama (menu atas, rel Penjualan, rel Stok) sudah dihapus dari canvas (19 Des 2026).
  - [x] Grup Laporan: Laporan, Penjelasan AI, dan MLOps (disetujui 20 Des 2026).
    - Sidebar punya varian admin: menu MLOps dan Pengguna muncul, dan profilnya berganti ke akun admin.
    - Laporan: tab Penjualan, Laba rugi, dan Barang rusak, sesuai jenis unduhan yang sudah ada di backend. Filter periode, cabang, dan pembanding. Isinya empat kartu (omzet, laba kotor, transaksi, rata-rata per transaksi), grafik omzet per hari dengan garis rata-rata bulan lalu, tabel per cabang, porsi metode bayar serta layanan dan barang, dan daftar terlaris. Panel kanan untuk unduh CSV/XLSX dan riwayat unduhan. Tab stok dan "kirim otomatis" dihapus karena tidak punya data.
    - Penjelasan AI: daftar perkiraan 7 hari per kelompok barang dan cabang. Panel kanan berisi faktor pendorong dari model dengan nama yang mudah dibaca, pembagian ke barang menurut penjualan 30 hari, dan perbandingan dengan saran restok toko. Label "Model demo · data Favorita" selalu tampil. Simulasi What-If serta tab Bandingkan dan Global dihapus karena tidak punya backend.
    - MLOps (admin): akurasi per jangka (WAPE, R², MAE, bias) dari validasi saat pelatihan, daftar batch malam dengan status dan pemicu, dan panel kanan berisi langkah batch, versi model, serta progres data toko untuk latih ulang. Tombol promote dan rollback dihapus.
    - Butuh API baru: omzet per cabang dan terlaris per periode, penjelasan per kelompok barang, riwayat batch malam, dan tombol "Jalankan sekarang". Usulan: nama faktor model diterjemahkan ke kalimat biasa di backend, karena sekarang tertulis "Faktor dominan: 'rolling_14d_sales'".
  - [x] Grup Pengaturan: Pengguna, Cabang, Pengaturan, dan Profil (disetujui 20 Des 2026).
    - Pengguna (admin): daftar akun dengan peran, cabang, 2FA, waktu terakhir masuk, dan status, ditambah tab Aktif, Undangan, dan Nonaktif. Tombol "Lihat sebagai" memakai Mode Cermin yang sudah ada. Panel kanan untuk undangan berisi status, tautan yang bisa disalin atau dikirim lewat WhatsApp, email (belum terkirim sampai domain Resend terverifikasi), dan halaman yang bisa dibuka pegawai itu.
    - Cabang: tabel nomor, nama dan alamat, kode, jam buka, jumlah pegawai, acuan AI, dan status. Panel kanan untuk mengubah cabang: nomor terkunci, acuan AI bisa dipilih, riwayat perubahan, dan tombol nonaktifkan yang mati selama masih ada pegawai aktif.
    - Pengaturan: tab Toko & struk, WhatsApp, Notifikasi, AI, dan Hak akses. Toko & struk berisi nama toko, nama di struk, kalimat penutup, pilihan isi struk, dan pratinjau struk 58 mm di panel kanan. Aturan tetap (WIB, pembulatan rupiah, Tunai dan QRIS) tampil tanpa bisa diubah. Lencana "admin level", kode sistem, matriks akses yang ditulis tetap, daftar sesi palsu, dan zona bahaya dihapus.
    - Profil jadi halaman sendiri, karena sekarang /profil dialihkan ke Pengaturan. Isinya data diri, username terkunci, PIN untuk masuk dan menyetujui diskon atau refund, verifikasi 2 langkah, riwayat masuk, dan persetujuan hari ini. Panel kanan memandu aktivasi 2FA: pindai kode QR, masukkan kode, lalu simpan 10 kode cadangan. "Ganti Password" diganti "Ganti PIN" karena login memakai PIN. Metrik kinerja, pencapaian, dan log aktivitas palsu dihapus.
    - Butuh API baru: undangan yang mengembalikan tautannya, waktu terakhir masuk di daftar pengguna, riwayat perubahan cabang dari `audit_events`, `ml_store_nbr` di formulir cabang, tabel dan API pengaturan, serta persetujuan per atasan. Sebelum 2FA boleh diaktifkan, layar masuk harus mendukung langkah kode 2FA (didesain bersama halaman Login).
  - [x] Layar masuk: Masuk, kode 2FA, Lupa PIN, Atur PIN baru, dan Terima undangan (disetujui 20 Des 2026).
    - Satu halaman Masuk untuk semua peran dengan username dan PIN 4–6 angka. Halaman ini menggantikan pilihan portal pemilik, kasir, dan admin, yang sekarang hanya berbeda warna. Di kiri ada panel merek arang dengan nama toko. Di layar sempit panel itu mengecil dan pindah ke atas formulir.
    - Kode 2FA: 6 angka dari aplikasi authenticator, atau kode cadangan, dengan sisa waktu dari batas 5 menit setelah PIN benar. Layar ini menutup bug akun terkunci setelah 2FA diaktifkan.
    - Lupa PIN memakai API yang sudah ada. Tautan di email berlaku 1 jam, dan pesannya tidak memberi tahu apakah email itu terdaftar. Pegawai yang tidak punya email meminta admin atau pemilik mengatur ulang PIN-nya.
    - Atur PIN baru adalah halaman tujuan tautan email. Halaman ini belum ada di kode.
    - Terima undangan menampilkan nama, peran, cabang, dan batas waktu undangan, lalu meminta username dan PIN.
    - Usulan: kasir yang belum membuka shift langsung diarahkan ke Buka shift setelah masuk.
    - Butuh: proxy untuk `/auth/login/verify-2fa` dan reset PIN, halaman `/reset-password/{token}`, API bagi admin atau pemilik untuk mengatur ulang PIN pegawai, dan nama cabang di pratinjau undangan.
  - [x] Audit dashboard dengan skill dashboard-design, lalu perbaikan di canvas (disetujui 20 Des 2026). Aturannya ada di 4.11.
    - Beranda:
      - Bekasi Timur 81% (biasa Rp 1,01 jt sampai 14.30) dan Pulogadung 84%.
      - Grafik per jam memakai batang pucat dengan garis putus-putus omzet kemarin. Batang tertinggi tidak lagi terpotong.
      - Omzet tidak diulang di atas grafik.
      - "Perlu ditangani" berisi 4 baris bertombol kerja. Stok kritis cukup di kartu angka dan kartu lime "Beli 45 rim".
      - Di HP, ikon baris dan jam yang belum lewat disembunyikan.
    - Semua papan: nama hari mengikuti kalender 2026, dengan 50 label digeser.
    - Laporan:
      - Data harian disesuaikan supaya Sabtu ramai dan Minggu sepi. Puncaknya Sab 12 Des, dan totalnya tetap Rp 470,5 jt.
      - Batang pucat, dan hari ini bergaris putus-putus.
    - Penjelasan AI:
      - Paragraf penjelasan dihapus, karena faktor pendorong sudah menjelaskan.
      - Catatan Favorita pindah ke tooltip chip "Model demo".
      - Nama kategori Favorita berbahasa Inggris dihapus.
      - Batang perkiraan bergaris putus-putus.
    - Saran restok: "Alasan" diganti hitungan "18 × 2 minggu + min 10 − sisa 2 = 44 → 45 rim · dus isi 5".
    - MLOps: kartu "Latih ulang" tidak lagi lime.
    - Cabang: catatan di bawah tabel pindah ke tooltip kolom "Acuan AI".
    - Kasir: chip antrian sekarang sama dengan papan Antrian (A-029 dan A-030 siap diambil, A-032 dikerjakan).
  - [x] Keadaan layar untuk semua papan data: memuat, data lama, gagal tersambung, toko baru tanpa data, dan data sangat sedikit. Papan "Keadaan layar" di canvas (20 Des 2026) juga memuat daftar kosong.
    - Memuat: kerangka abu seukuran isi akhirnya, tanpa angka nol.
    - Data lama: angka sebelumnya tetap tampil tapi redup sampai data baru datang. Jawaban lama yang datang terlambat diabaikan.
    - Gagal tersambung: satu catatan untuk seluruh halaman, berisi jam data terakhir dan tombol Coba lagi. Status di sidebar ikut berubah.
    - Toko baru: kerangka halaman tetap tampil, dan daftar "Perlu ditangani" diganti langkah memulai. Halaman tidak pernah menampilkan "semua aman" kalau datanya belum ada.
    - Data sedikit: tidak ada persen untuk angka di bawah 5. Pembanding ditulis abu, misalnya "kemarin 1", dan hari tanpa data bergaris putus-putus.
    - Daftar kosong: satu kalimat pendek dan satu tombol. Hasil filter yang kosong punya tombol Hapus filter.
  - [x] Tampilan HP dan tablet: sidebar menjadi tombol yang membuka kisi semua halaman (bagian 4.11). Papannya ada di canvas: Menu semua halaman (HP), Beranda HP, Transaksi HP, dan Beranda tablet. Dipasang di kode lewat R2.
  - [ ] Usulan: pembanding untuk akurasi MLOps (WAPE), misalnya model sebelumnya atau target. Pilihannya bergantung pada data yang disimpan backend.
- [x] Urutan penerapan ke kode (disusun 20 Des 2026).
  - Satu PR untuk satu bagian.
  - Tampilan hanya dibuat kalau endpoint dan skema responsnya sudah ada (AGENTS.md), dan fitur yang belum jadi disembunyikan (4.10). Karena itu, papan yang datanya belum ada dipasang bersama PR yang menyambungkannya di tahap lain (tabel di bawah).
  - Sampai saat itu, halaman lama tetap jalan, tapi sudah memakai token (R1) dan kerangka (R2) yang baru.
  - Dua butir desain di atas dikerjakan di canvas dulu: tampilan HP dan tablet sebelum R2, dan keadaan layar sebelum R4.
  - [x] **R1. Token dan huruf.**
    - Nilai di `src/app/lib/` (`colors`, `typography`, `radii`, `spacing`, `elevation`, `motion`) diganti token Ritma mode terang dan gelap dari papan "Token desain".
    - Huruf Bricolage Grotesque, Geist, dan Geist Mono dipasang lewat `next/font`, menggantikan Inter dan Fira Code.
    - Larangan lime di `colors.ts`, serta larangan `font-extrabold` dan `font-mono` di aturan ESLint `design-system/no-banned-tokens`, dicabut (disetujui pemilik project 20 Des 2026, bagian 6). Larangan lain di aturan itu tetap berlaku. Test `hardcode-*` disesuaikan, tidak dihapus.
    - Tata letak halaman belum berubah.
    - Selesai kalau semua ini terpenuhi:
      - typecheck, lint, dan test lulus;
      - semua pasangan warna yang dipakai lolos kontras;
      - tangkapan layar tiga halaman di mode terang dan gelap sudah dilihat.
    - Hasilnya (20 Des 2026):
      - 29 warna menjadi variabel CSS `--ritma-*` di `src/styles/theme.css`, dengan nilai gelap di `.dark`, lalu menjadi warna Tailwind dengan nama token: `bg.panel` → `bg-bg-panel`, `text.secondary` → `text-text-secondary`, `danger.text` → `text-danger-text`. Kelasnya berganti sendiri di mode gelap tanpa `dark:`. Nilai hex yang sama ada di `COLOR_TOKENS` (`colors.ts`) untuk grafik, dan test `tests/ui/ritma-tokens.test.mjs` menjaga keduanya sama. Nama shadcn (`--primary`, `--border`, `--ring`, ...) diarahkan ke token Ritma.
      - Ukuran huruf menjadi kelas `text-display-lg`, `text-body`, `text-caption`, dan seterusnya. `cn()` di `utils.ts` sudah mengenal nama ini, sehingga ukuran huruf tidak terbuang saat digabung dengan warna teks.
      - Ketiga huruf dimuat sebagai font variabel, jadi `font-bold` di komponen lama memakai tebal asli, bukan tebal palsu dari browser. Bricolage memakai sumbu ukuran optik (opsz 12–96) seperti di papan.
      - `T.h1` tetap 24 px (display.md), karena juga dipakai untuk judul kartu dan modal. Halaman yang didesain ulang memakai `T.pageTitle` (36 px, display.lg).
      - Test menghitung kontras semua pasangan warna papan di mode terang dan gelap. Ikon risiko di `WhatIfSimulator` diganti dari teks putih ke `text-danger-bg`, karena putih di atas merah mode gelap hanya 2,2 : 1.
      - Keluarga warna lama di `C` dipetakan: `primary` → arang, `success` → chip lime (di mode gelap jadi chip abu bertulisan terang, karena kelas teksnya juga dipakai di atas panel gelap), `destructive` → danger, `warning` → warning, `neutral`, `info`, `ai`, dan `inventoryAccent` → netral. Warna peran: pemilik arang, kasir lime, admin dan manajer stok netral. Kode baru memakai `C.ink`, `C.lime`, `C.danger`, dan `RITMA`.
      - Bayangan `E.sm` dan cahaya berwarna menjadi datar. Hanya `shadow-e1`, `shadow-e2`, dan `shadow-e3`, dan di mode gelap e.2 dan e.3 berganti garis `border.control`.
      - `rounded-lg` dan `rounded-xl` tetap 12 px, karena komponen lama memakai `rounded-lg` sebagai 12 px. Token `R.sm` sekarang benar-benar 8 px dan `R.xs` 4 px. Tombol dan chip di `R_COMPONENT` berbentuk pil, dan kartu 24 px.
      - Tidak ada test `hardcode-*` yang memuat palet atau huruf lama, jadi tidak ada yang perlu diubah.
      - Sekitar 4.900 kelas warna mentah di komponen (`bg-slate-*`, `text-indigo-*`) belum diganti. Halaman masih tampak indigo sampai didesain ulang di PR berikutnya.
  - [x] **R2. Kerangka sidebar dan bar atas.**
    - `Sidebar.tsx` dan `Header.tsx` mengikuti komponen Sidebar dan Topbar di canvas.
      - Sidebar: logo "Ayunan", kelompok menu per peran (tabel di 4.11), status sinkron, dan profil.
      - Bar atas: pencarian Ctrl K, mode gelap, notifikasi, dan tombol "Buka kasir".
    - Favicon dan ikon web diambil dari `docs/brand/web/`.
    - Menu hanya untuk halaman yang sudah punya route, termasuk halaman yang masih mockup (bagian 6). Antrian, Promo, Saran restok, dan Cabang muncul di tahap yang membuatnya. Sampai Tahap 6, menu Saran restok membuka Prediksi stok.
    - Pilihan cabang tampil sebagai label "Semua cabang" sampai Tahap 2 membuatnya berfungsi.
    - Di ponsel, menu menjadi kisi halaman sesuai papan tampilan HP.
    - Test untuk route policy dan menu per peran.
    - Hasilnya (20 Des 2026):
      - Tiga lebar layar. Di bawah 768 px (HP), bar atas berisi logo, tombol lime "Kasir", notifikasi, dan tombol menu arang. Dari 768 sampai 1023 px (tablet), bar atas ditambah kolom cari, dan tombolnya bertulisan "Buka kasir". Mulai 1024 px, sidebar 248 px tampil dengan bar atas berisi cari (Ctrl K), mode gelap, bantuan, notifikasi, dan "Buka kasir".
      - Tombol menu membuka menu layar penuh seperti papan HP: cari halaman, label cabang, kisi halaman dalam tiga kelompok (Profil di akhir), status koneksi, dan profil dengan tombol mode gelap, bantuan, menu akun, dan keluar. Menu ini dialog sungguhan: fokus tertahan di dalam, Esc menutup, fokus kembali ke tombol menu, dan halaman di belakang tidak ikut menggulir. Menu tertutup sendiri setiap halaman berganti, termasuk saat Profil dipilih dari menu akun.
      - Isi menu diambil dari `routes.tsx` lewat `src/app/lib/nav-menu.ts`, jadi aturan peran tetap satu sumber dan tidak dilonggarkan. Kasir melihat Beranda, Kasir, dan Pengaturan. Manajer stok melihat Beranda, Stok, Laporan, dan Pengaturan. Pemilik melihat semua kecuali MLOps dan Pengguna. Admin melihat semua. "Buka kasir" hanya untuk peran yang boleh membuka Kasir. Pencarian Ctrl K memakai aturan yang sama: halaman dan aksi cepat (tambah produk, buka kasir, laporan, prediksi) yang tidak boleh dibuka suatu peran tidak tampil.
      - Antrian, Promo, dan Cabang belum tampil karena belum punya route. Menu Saran restok membuka Prediksi stok. Kasir tetap layar penuh tanpa kerangka.
      - Angka di menu hanya dari data asli. Inventaris memakai jumlah barang kritis dan habis dari `GET /inventory/stock/summary`, sama dengan kartu di Beranda, dan tidak tampil di mode demo. Angka notifikasi dari API notifikasi yang sudah ada. Status sinkron cabang belum punya data, jadi kartu status hanya menampilkan koneksi internet perangkat (tersambung atau tidak).
      - Label cabang tidak bisa diklik sampai Tahap 2. Kasir atau manajer stok yang akunnya belum punya cabang melihat "Cabang belum diatur", bukan "Semua cabang". Nama cabang fiktif dari dropdown lama dihapus.
      - Menu akun "…" menampung fitur lama yang tidak punya tempat di papan: pilihan bahasa (dulu tombol di header), "Lihat sebagai" untuk Mode Cermin (dulu kotak di sidebar, sekarang hanya untuk admin karena peran lain memang ditolak), dan ciutkan sidebar (dulu tombol di bawah sidebar). Isinya juga Profil dan Keluar. Banner Mode Cermin tetap di atas bar atas. Esc yang menutup menu, dialog, atau pencarian Ctrl K tidak ikut mengakhiri Mode Cermin. Set peran `impersonators` yang tidak terpakai dihapus dari `constants.ts`. Breadcrumbs tidak lagi tampil di bar atas karena menu aktif sudah menunjukkan posisi.
      - Logo "Ayunan" digambar dari file master (`RitmaLogo`), dengan versi krem dan lime di mode gelap. Favicon, ikon Apple, ikon PWA, dan manifest diambil dari `docs/brand/web/`. Judul tab menjadi "Ritma". Logo di halaman Masuk dan struk menyusul di R3 dan R4.
      - Dasar tampilan HP: `viewport` dengan `viewport-fit=cover` dan `interactive-widget=resizes-content`, tanpa larangan zoom. Warna bar browser `#FFFFFF` terang dan `#141416` gelap, ikut berganti saat tombol mode gelap ditekan. Tinggi kerangka memakai 100dvh. Bar atas, isi halaman, dan menu memakai jarak aman layar berponi di atas, bawah, kiri, dan kanan (HP miring), dan Kasir layar penuh memakai keempatnya. Isian minimal 16 px di layar sentuh. Tombol memakai `touch-action: manipulation`, tanpa kilatan abu saat disentuh, dan mengecil sedikit selama 120 ms saat ditekan. Tombol dan tautan di sidebar, bar atas, panel notifikasi, dan menu layar penuh minimal 44 px. Tombol hapus notifikasi selalu tampil di layar sentuh dan hanya disembunyikan sampai disorot di perangkat yang bisa hover.
  - [x] **R3. Layar masuk.**
    - Satu halaman `/login` untuk semua peran, menggantikan `/login/select` dan `/login/[role]`. `routes.tsx` dan `route-policy.test.mjs` ikut diubah.
    - Langkah kode 2FA memakai `POST /auth/login/verify-2fa`, sehingga akun yang mengaktifkan 2FA tidak terkunci lagi.
    - Lupa PIN memakai `POST /auth/forgot-password`. Halaman baru `/reset-password/[token]` memakai `POST /auth/reset-password/{token}`.
    - Terima undangan memakai `GET /auth/invite-preview/{token}` dan `POST /auth/accept-invite/{token}`.
    - Butuh: proxy frontend untuk verify-2fa dan reset PIN, serta nama cabang di pratinjau undangan.
    - Baris "Login, 2FA, lupa PIN" di bagian 3 diubah jadi Jalan setelah dicoba di aplikasi.
    - Hasilnya (21 Des 2026):
      - Semua peran masuk lewat satu halaman `/login` dengan username dan PIN 4–6 angka. Alamat lama `/login/select`, `/login/owner`, `/login/cashier`, `/login/admin`, dan `/login/inventory_manager` dialihkan permanen (308) ke `/login`, dan query-nya ikut. Pengalihan ini dipasang di `next.config.mjs`, karena `app/loading.tsx` membuat pengalihan di dalam halaman hanya bisa menjawab 200. Halaman lama `app/login/select` dan `app/login/[role]` dihapus, jadi alamat lain di bawah `/login` (kecuali `/login/forgot-password`) sekarang benar-benar menjawab 404, bukan 200. `PortalTemplate` dan pilihan warna per portal dihapus. `routes.tsx` tidak berubah karena tidak memuat halaman masuk.
      - Kelima layar memakai satu kerangka (`AuthScreen`): panel merek arang dengan logo krem, simbol "ri" besar, dan bola lime di kiri, lalu formulir di kanan. Di bawah 1024 px panel mengecil ke atas formulir. Panel ini memakai mode gelap di dalamnya, jadi logo, teks, dan cincin fokusnya mengikuti versi "di atas arang". Tombol mode gelap dan bahasa ada di panel. Keempat jarak aman layar dipasang.
      - Akun yang mengaktifkan 2FA lanjut ke langkah kode lewat proxy baru `/api/auth/login/verify-2fa`. Langkah ini menerima 6 angka dari aplikasi atau kode cadangan 8 karakter, dan menampilkan sisa waktu 5 menit yang dihitung sejak jawaban PIN diterima. Kode salah tetap di langkah kode dengan pesan. Kalau waktunya habis, atau server menolak challenge-nya, layar kembali ke langkah PIN dengan pesan "Waktu verifikasi habis". Login biasa dan langkah 2FA sama-sama memakai `completeSignIn`. Cookie sesi dipasang begitu backend memberi token. Kalau profil gagal diambil sesudahnya, jawabannya tetap sukses dengan `user: null`, lalu browser mengambil profil sendiri. Jadi kode cadangan yang sudah terpakai tidak hilang sia-sia karena permintaan profil gagal.
      - Lupa PIN memakai proxy baru `/api/auth/forgot-password`. Pesannya sama untuk email terdaftar dan tidak terdaftar. "Kirim ulang" baru aktif lagi setelah 60 detik.
      - Halaman baru `/reset-password/[token]` (publik) memakai proxy `/api/auth/reset-password/[token]`. Pesan sukses baru muncul setelah server menyimpan. Tautan yang tidak dikenal, sudah dipakai, atau kedaluwarsa masing-masing punya pesan sendiri dan tombol "Minta tautan baru".
      - Terima undangan menampilkan nama, peran, cabang, dan batas waktu dalam WIB, lalu meminta username dan PIN dua kali. Backend menambah `branch_name` di `GET /auth/invite-preview/{token}` dari `branches` lewat `store_nbr`. Nilainya null kalau undangan tanpa cabang atau cabangnya sudah dihapus (test di `tests/domains/test_identity.py`). Saat memuat, layar menampilkan kerangka abu. Kalau gagal tersambung, ada tombol "Coba lagi".
      - Error dari server dipetakan ke pesan sendiri di `src/app/lib/sign-in.ts`, bukan teks mentah backend, dan diumumkan lewat `role="alert"`. Kolom PIN dan kode berupa kotak per angka, dengan satu `<input>` sungguhan di atasnya: `inputmode="numeric"` dan `autocomplete` `current-password`, `one-time-code`, atau `new-password`. Kolom username memakai `autocapitalize="none"` dan tanpa koreksi otomatis. Semua teks ada di `i18n.tsx` (ID dan EN), dan kunci `auth.*` lama yang tidak terpakai dihapus.
      - Hydration error di tombol mode gelap layar masuk diperbaiki. Ikon Matahari atau Bulan baru dipilih setelah hidrasi (`useHydrated`).
      - Perbaikan keamanan dari review (backend, test di `tests/domains/test_auth_session_guards.py`):
        - Token challenge 2FA tidak bisa lagi dipakai sebagai sesi. Sebelumnya token itu diterima di `/auth/me` dan endpoint lain, dan `/auth/refresh` bahkan menukarnya dengan token sesi 7 hari, jadi orang yang hanya tahu PIN bisa melewati 2FA. Sekarang token sesi baru membawa `type: "access"`, dan token yang punya `purpose` atau `type` lain ditolak 401. Token sesi lama tanpa `type` tetap diterima, jadi tidak ada yang tiba-tiba keluar. `/auth/login/verify-2fa` tetap menerima challenge-nya.
        - Akun yang dinonaktifkan atau dihapus tidak bisa masuk lagi. Login dengan PIN benar dijawab sama dengan PIN salah ("Username atau PIN salah") dan dicatat sebagai `user_inactive` di riwayat masuk. Sesi yang sudah ada ikut ditolak 401 di semua endpoint, karena setiap permintaan sekarang mengecek usernya masih aktif. Akun yang dinonaktifkan di tengah langkah 2FA dijawab seperti challenge kedaluwarsa, jadi layar kembali ke langkah PIN. Lupa PIN juga tidak mengirim tautan ke akun yang dihapus.
      - Dari papan yang belum dipasang: nama toko dan jumlah cabang di panel merek (belum ada API publik pengaturan toko), serta nama akun dan jam berakhir tautan di Atur PIN baru (belum ada API untuk membaca token reset). Petunjuk "5× salah, tunggu 1 menit" diganti pesan saat batas tercapai, karena batas itu ternyata dibagi semua pengguna (lihat baris "Batas percobaan login" di bagian 3). Kalimat yang menyebut WhatsApp, halaman Pengguna, dan PIN untuk diskon dan refund juga belum dipakai, karena fiturnya belum ada. Subjudul kode 2FA tidak menyebut "Ritma", karena aplikasi authenticator masih menampilkan `APP_NAME` backend ("InsightSphere").
  - [x] **R4. Kasir layar penuh dan sukses bayar.**
    - Tampilan baru untuk alur yang sudah jalan: katalog, keranjang, bayar Tunai/QRIS, sukses bayar, dan struk dengan logo hitam.
    - Butir Tahap 1 "Sembunyikan Refund, Layanan, dan Antrian; hapus bayar Split" ikut dikerjakan di sini.
    - Hasilnya (21 Des 2026, dicoba di aplikasi: penjualan Tunai dan QRIS tercatat sama dengan struk, pembayaran ulang dengan isi berbeda ditolak 409, dan penanda bayar tertunda tetap ada setelah halaman dimuat ulang):
      - Kasir tampil dari tepi ke tepi seperti papan "Kasir": kepala berisi tombol kembali, simbol "ri", judul, dan nama cabang dari `GET /branches`. Chip shift tidak tampil karena penjualan belum terhubung ke shift.
      - Cari atau scan barcode (F1). Enter menambah barang yang SKU-nya sama persis, atau satu-satunya barang yang cocok. Chip kategori memakai lime untuk yang dipilih.
      - Kartu produk punya tempat foto, nama, stok asli cabang, harga, dan tombol bulat arang "+" 44 px. Barang di pesanan menampilkan − / + di baris sendiri, dan "+" berhenti di jumlah stok. Stok 0 tampil "Habis" tanpa bisa ditambah. Tag "Sisa N" kuning muncul kalau stok sampai batas minimum cabang (`min_stock`).
      - Panel "Pesanan" di kanan (mulai 1024 px) berisi barang dengan jumlah × harga, total, Tunai atau QRIS, uang diterima dengan tombol "Uang pas" dan dua jumlah bulat, kembalian, lalu satu tombol arang "Bayar Rp …" (F2). Di HP dan tablet, bar pesanan di bawah membuka lembar pesanan dengan jarak aman layar.
      - F2 saat Tunai dan uang belum diisi memindahkan fokus ke kolom uang dan menampilkan kekurangannya.
      - Uang diterima paling banyak total + Rp 1.000.000. Ketikan yang melewatinya diabaikan dan nilai sebelumnya tetap, jadi barcode yang tidak sengaja di-scan ke kolom uang tidak menghasilkan kembalian triliunan. Batas ini dipilih daripada 100 × total, karena belanja kecil (fotokopi Rp 200 dibayar Rp 100.000) wajar melewati 100 × total. Menghapus angka selalu boleh.
      - Pesanan yang ditahan hanya bisa dipulihkan ke keranjang kosong. Saat dipulihkan, jumlah dipotong ke stok sekarang dengan catatan "Ditahan N, stok tinggal M" di barisnya, dan barang yang habis tidak ikut dipulihkan (disebut di satu catatan).
      - Kalau hasil bayar tidak pasti (timeout, jaringan putus, 5xx), Bayar berikutnya mengirim `client_txn_id` yang sama, juga kalau pesanan sudah diubah, dan catatan "Hasil pembayaran tadi belum jelas" tetap tampil di dekat Bayar sampai server menjawab. Kalau server menjawab 409 karena penjualan lama sudah tercatat, catatannya menjadi "Pembayaran sebelumnya sudah tersimpan: Rp X (kode)" dengan tombol "Lihat di Riwayat" (untuk peran yang boleh membukanya) dan "Mulai transaksi baru", yang melepas id lama.
      - Id yang tertunda disimpan di perangkat (localStorage) per pengguna dan cabang, beserta sidik pesanan dan jam mulainya. Id ini ditulis sebelum permintaan dikirim, jadi tetap ada kalau halaman dimuat ulang di tengah permintaan atau kasir masuk lagi, dan catatannya tampil lagi dengan jam mulainya. Id dilepas hanya setelah jawaban pasti dari server (tercatat atau ditolak) atau lewat "Mulai transaksi baru". Pengguna atau cabang lain tidak melihatnya.
      - Baris promo belum tampil, karena backend belum mengirim promo. Baris diskon menyusul di Tahap 1 (22 Des). Isian diskon dan harga bebas di keranjang disembunyikan, karena server mengabaikannya dan totalnya jadi beda dengan yang tercatat.
      - Gagal bayar tampil sekali di atas tombol Bayar, bukan sebagai toast, dan hilang saat pesanan diubah.
      - Keadaan layar: kerangka abu saat katalog dimuat, satu kalimat dan satu tombol untuk katalog kosong, hasil cari kosong (Hapus filter), dan katalog gagal dimuat (Coba lagi). Kalau katalog lama masih ada, catatan kuning menyebut jam datanya. Tanpa internet, catatan merah memberi tahu bahwa penjualan belum bisa disimpan.
      - Layar sukses bayar muncul setelah server mencatat transaksi. Kembalian tampil paling besar (40 px) dan dihitung dari total server; QRIS menampilkan totalnya, dan uang yang kurang tampil merah sebagai "Kurang bayar". "Transaksi baru" hanya tombol, tanpa pintasan F5, karena F5 adalah muat ulang browser.
      - Pratinjau struk 58 mm memakai HTML yang sama dengan yang dicetak, dan tidak masuk urutan Tab. Cetakan tetap memakai `@page { margin: 0 }` dengan badan 48 mm, karena `size: 58mm auto` bukan CSS yang sah dan `size: 58mm` saja membuat halaman persegi. Struk mencetak nama toko kalau sudah ada pengaturannya; sampai tabel pengaturan ada (bagian 9) judulnya "Struk penjualan". Di bawahnya nama cabang, tanggal, jam, dan nama kasir, nomor transaksi 8 karakter, lalu baris kecil "dibuat dengan" dan logo hitam selebar 14 mm.
      - Bayar Split dihapus dari tampilan, tipe, dan teks. Backend masih menerima teks metode bayar apa pun; pembatasan di server belum dibuat.
      - Refund, Layanan, Antrian, dan Cek Stok tidak lagi tampil di Kasir. Kodenya disimpan untuk Tahap 3 dan 4.
      - Judul tab "Kasir | Ritma". Semua teks Kasir ada dalam bahasa Indonesia dan Inggris, dan warnanya memakai token Ritma.
      - Test baru di `tests/integration/pos-kasir.test.mjs` dan `tests/integration/pos-pending-checkout.test.mjs`, ditambah test struk dan sukses bayar. Di backend, test `client_txn_id` yang dipakai ulang ada di `tests/domains/test_checkout_integrity.py`.
  - [x] **R5. API ringkasan untuk Beranda** (backend). Isinya:
    - omzet dan transaksi hari ini per jam, ditambah kemarin sampai jam yang sama;
    - omzet per cabang untuk 7 hari, dengan "biasa" berupa median omzet sampai jam yang sama pada 4 hari sejenis terakhir (4.11);
    - barang terlaris hari ini;
    - jam transaksi terakhir per cabang, untuk tanda sepi transaksi.

    Test ditulis lebih dulu, memakai data tetap yang jawabannya dihitung terpisah, termasuk batas hari WIB.
    - Hasilnya (20 Des 2026):
      - Endpoint `GET /dashboard/beranda`. Aksesnya sama dengan `/dashboard/overview`: admin dan owner melihat semua cabang atau memilih `store_nbr`, role cabang hanya cabangnya sendiri. Parameter `as_of` mengatur waktu acuan untuk test. Kalau kosong, dipakai waktu sekarang, dan waktu tanpa zona dianggap WIB.
      - `as_of` hanya boleh di tahun 2000 sampai 2100 dan paling lambat 1 hari setelah sekarang. Di luar itu jawabannya 422 dengan pesan yang menyebut batasnya.
      - Respons berisi angka mentah; formatnya diatur frontend.
        - `hourly`: `buckets` per jam (`hour`, `revenue`, `transactions`, `yesterday_revenue`, dan `is_partial` untuk jam berjalan), `today_total`, `today_transactions`, `yesterday_same_time_total`, dan `change_vs_yesterday`. Jam pertama adalah jam buka paling awal, atau lebih pagi kalau sudah ada transaksi, jadi jumlah semua jam sama dengan totalnya. Jam berjalan selalu ada, juga sebelum cabang buka.
        - `branches_7d`: `dates` (6 hari tertutup dan hari ini), lalu per cabang aktif `today_revenue`, `last_sale_at` (jam transaksi terakhir hari ini, null kalau belum ada), dan `days` (`revenue`, `usual`, `ratio`, `reference_days`, `is_today`), ditambah `today_total` semua cabang.
        - `top_products_today`: 5 barang dengan omzet terbesar hari ini (`product_id`, `name`, `revenue`, `quantity`, dan `share_of_top`, yaitu omzetnya dibagi omzet barang nomor 1).
      - Omzet barang terlaris dihitung dari subtotal per barang. Kalau PR diskon di Tahap 1 sudah mencatat diskon, hitungan ini harus ikut memperhitungkannya.
      - Nilai `usual` adalah median omzet pada hari yang sama di 4 minggu sebelumnya. Hari yang sudah tutup memakai omzet sehari penuh, sedangkan hari ini memakai omzet sampai jam dan menit yang sama. Karena nilainya 4, mediannya adalah rata-rata dua nilai tengah.
      - `usual` dan `ratio` bernilai null kalau kurang dari 4 hari pembanding punya transaksi. `ratio` juga null kalau `usual` 0. UI menampilkan "—", bukan 0.
      - Kemarin hanya dihitung sampai jam dan menit `as_of`, dan transaksi hari ini sesudah `as_of` tidak dihitung.
      - Cabang nonaktif dan cabang yang sudah dihapus tidak ikut. Jadi kalau cabang dinonaktifkan pada hari ia sudah berjualan, total di `/dashboard/beranda` bisa berbeda dari `/dashboard/overview` dan `/transactions/summary`.
      - Semua angka hari ini (per jam, per cabang, total, dan jam transaksi terakhir) diambil dari satu query, jadi tidak bisa saling beda walau ada checkout di tengah permintaan. Barang terlaris diambil dari query sendiri.
      - Ada empat query agregat (cabang, omzet hari tertutup per cabang per tanggal selama 34 hari, omzet per cabang per jam untuk kemarin dan hari ini, terlaris), dan jumlahnya tidak bertambah walaupun cabang bertambah. Test ada di `tests/domains/test_dashboard_beranda.py`, dan `tests/integration/test_dashboard_beranda_postgres.py` mengecek query yang sama di Postgres.
  - [x] **R6. Beranda.**
    - Kartu angka:
      - omzet dan transaksi dari R5;
      - selisih kas dari `GET /finance/cash-sessions`;
      - stok kritis dari `GET /inventory/stock/summary`.
    - Heatmap cabang × 7 hari, grafik omzet per jam, terlaris, dan "Perlu ditangani" untuk selisih kas dan sepi transaksi.
    - Kartu, heatmap, grafik, dan daftar dicek dengan test terhadap jawaban yang sama.
    - Hasilnya (21 Des 2026):
      - Beranda dibangun ulang sesuai papan desktop, tablet, HP, dan "Keadaan layar". Semua angka dari data asli: `GET /dashboard/beranda`, `GET /branches` (jam buka dan telepon), `GET /finance/cash-sessions`, dan `GET /inventory/stock/summary`. Data contoh hanya muncul di mode demo, bersama chip "Data contoh".
      - Semua aturan ada di `src/app/lib/beranda-view.ts`, berupa fungsi murni. Komponen di `src/app/components/beranda/` hanya memformat dan menata. Waktu acuannya `as_of` dari API, bukan jam perangkat.
      - Kepala halaman: sapaan menurut jam WIB, lalu tanggal dengan nama hari asli, jam, dan "N dari M cabang buka". Bagian terakhir hanya tampil kalau semua cabang punya jam buka. Pilihan Hari ini / 7 hari / Bulan ini tidak dipasang, karena API hanya melayani hari ini. "Unduh laporan" membuka Laporan.
      - Omzet dan Transaksi dibanding kemarin pada jam yang sama. R5 ditambah `yesterday_same_time_transactions`, dihitung dari query per jam yang sama, jadi semua angka hari ini tetap dari satu query. Kalau transaksi kemarin di bawah 5, persen diganti "kemarin N" berwarna abu.
      - Selisih kas memakai shift yang ditutup hari ini (WIB), dibulatkan ke rupiah. Angka utamanya jumlah selisih mutlak, jadi kurang Rp 45.000 dan lebih Rp 45.000 tampil Rp 90.000, bukan Rp 0. Rincian kurang dan lebih ada di tooltip dan dibacakan pembaca layar. Kartu merah kalau ada shift yang selisih, dengan keterangan "N dari M shift · cabang". Kartu ini hanya untuk admin dan pemilik, sama dengan halaman Shift & kas.
      - Daftar shift diambil per 200, paling banyak 5 halaman, dari shift yang mulai dalam 2 hari terakhir. Shift yang tutup hari ini bisa mulai kemarin, misalnya shift malam. Kalau batas halaman tercapai, kartu menulis "data kas belum lengkap", dan "Perlu ditangani" tidak menyatakan aman.
      - Stok kritis = kritis + habis, dari query yang sama dengan angka menu Inventaris, jadi angkanya selalu sama.
      - Tingkat heatmap ditentukan dari persen yang sudah dibulatkan, jadi sel "85%" selalu abu. Hari tanpa penjualan dan tanpa pembanding tampil "—" bergaris putus-putus, bukan 0 %. Di HP, heatmap menjadi enam kotak per cabang dan chip hari ini, dan tingkat merah ditandai ▾.
      - Sel yang tidak bisa dinilai tampil abu tua tanpa kuning atau merah, dengan label pembaca layar yang menyebut alasannya:
        - cabang sudah berjualan tapi belum punya 4 hari pembanding: "baru";
        - biasa sampai jam ini Rp 0 tapi hari ini ada penjualan: omzetnya, misalnya "Rp 14 rb";
        - biasa di bawah Rp 50.000 (batas uang, `minUsualRupiah`): persennya tetap tampil, tapi abu, dan cabang itu tidak masuk "Omzet rendah". Contohnya cabang yang pagi-pagi belum berjualan dengan biasa Rp 8.000 tidak tampil merah 0 %. Batas ini berlaku untuk semua sel heatmap.
      - Uang di Beranda tampil dalam juta dengan 2 desimal mulai Rp 1 juta ("Rp 18,42 jt"). Di bawah itu tampil rupiah penuh ("Rp 25.500"), jadi tidak pernah "Rp 0,00 jt" atau "Rp 0,01 jt".
      - Tinggi batang per jam sebanding dengan jam tertinggi hari ini atau kemarin, jadi tidak ada yang terpotong. Jam yang belum lewat hanya digambar di desktop, sampai jam tutup paling akhir.
      - "Perlu ditangani" punya tiga jenis baris, masing-masing dengan satu tombol:
        - selisih kas per shift → Cek (Shift & kas);
        - sepi transaksi → Telepon kalau cabang punya nomor, kalau tidak Lihat (Riwayat transaksi);
        - omzet rendah, yaitu hari ini di bawah 85 % dari biasa dan biasa minimal Rp 50.000 → Lihat (Laporan). Cabang yang sudah punya baris sepi yang tampil tidak diulang di sini.
      - Baris hanya tampil kalau peran boleh membuka tujuan tombolnya. Kalau baris sepi sebuah cabang tidak tampil karena tidak ada tombol yang boleh dibuka, cabang itu tetap bisa masuk "Omzet rendah", jadi tidak hilang dari daftar.
      - Kalau tidak ada masalah dan semua data terjawab, tampil satu kalimat tenang. Kalau data kas atau jam buka cabang tidak terjawab, atau daftar shift terpotong, daftar menulis data mana yang tidak tersedia, misalnya "Data kas tidak tersedia." Beranda tidak pernah menyatakan aman dalam keadaan itu, dan tidak menampilkan kerangka abu yang tidak pernah selesai.
      - Usulan: cabang dianggap sepi kalau sedang buka menurut jam buka di data cabang, dan tidak ada transaksi 60 menit atau lebih sejak jam buka atau sejak transaksi terakhir. Cabang tanpa jam buka tidak dinilai. Untuk cabang yang buka sampai lewat tengah malam (misalnya 16.00-02.00), antara 00.00 dan jam tutup tidak dinilai, karena data hari ini belum punya penjualan sebelum tengah malam.
      - Keadaan layar: kerangka abu saat memuat, angka lama redup saat Coba lagi berjalan, dan satu catatan untuk seluruh halaman. Hanya panel yang datanya gagal dimuat yang diberi tanda: kalau data kas gagal, kartu Selisih kas menulis "per 14.12", sedangkan Omzet dan Transaksi tetap memakai pembanding kemarin. Kalau data Beranda sendiri yang gagal, catatan menyebut jam data terakhir.
      - Jendela data Beranda hanya 35 hari. Kalau jendela itu kosong, Beranda bertanya ke `GET /transactions/?limit=1` (admin dan pemilik, satu baris terbaru). Langkah "Mulai pakai Ritma" (cabang, barang, penjualan pertama) hanya tampil kalau jawabannya kosong, artinya toko memang belum pernah berjualan. Kalau ada penjualan lama, atau perannya tidak boleh bertanya, tampil tata letak biasa dengan "—" dan kalimat "Belum ada penjualan dalam 5 minggu terakhir", bukan langkah memulai dan bukan "semua aman".
      - Teks Inggris memakai bentuk tunggal untuk angka 1, misalnya "1 shift closed" dan "1 of 1 branch open".
      - Kartu AI lama, lencana "Live AI Engine", tabel konsolidasi, dan isi tetap lain dihapus dari Beranda. Komponen lamanya (`KPICards`, `TopProductsChart`, dan lain-lain) masih ada karena dijaga test `hardcode-*`. Baris Antrian (Tahap 4) dan kartu lime Saran restok (Tahap 6) belum dipasang.
      - Test: `tests/ui/beranda-view.test.mjs` memakai data tetap 10 cabang (`beranda-fixture.mjs`) dengan jawaban yang dihitung tangan untuk kartu, heatmap, grafik, terlaris, dan "Perlu ditangani". Kasus tambahannya: data sedikit, toko baru, selisih kas yang saling menghapus, cabang yang buka lewat tengah malam, uang di bawah Rp 5.000 dan di bawah Rp 1 juta, toko yang hanya punya penjualan lama, manajer stok yang baris sepinya tidak tampil, batas uang Rp 50.000, tanda data lama per sumber, dan daftar shift yang terpotong. `beranda-demo.test.mjs` mengecek data contoh saling cocok. Backend: `yesterday_same_time_transactions` dites di SQLite dan Postgres.
      - Belum dikerjakan: langkah "Undang kasir" di papan toko baru, karena jumlah pegawai belum tersedia di API untuk pemilik; status sinkron di sidebar belum ikut berubah saat gagal tersambung. Beranda belum dicoba dengan login di aplikasi yang berjalan. Tampilannya dicek lewat halaman pratinjau sementara dengan data tetap di lebar HP, tablet, desktop, dan mode gelap, dan endpoint dicek terhadap database lokal.
  - [x] **R7. Laporan.**
    - Data tetap di halaman sekarang diganti data asli atau dihapus: grafik bulanan, donat kategori, terlaris, tab stok, dan "kirim otomatis".
    - Omzet per hari dan metode bayar memakai `GET /transactions/summary` yang sudah ada.
    - Butuh API: omzet per cabang dan terlaris per periode.
    - Hasilnya (21 Des 2026):
      - API baru `GET /reporting/sales-overview` (`period` week, month, quarter, atau year; `store_nbr`; `as_of`). Isinya satu potret periode berjalan: jendela waktu, total, omzet per cabang (omzet, transaksi, rata-rata per transaksi, dan angka yang sama untuk pembanding), seri per hari (per bulan untuk year) dengan hari ini atau bulan ini ditandai belum selesai, omzet per metode bayar, dan 5 barang terlaris. Aksesnya sama dengan `/transactions/summary`: role cabang hanya cabangnya. Batas `as_of` sama dengan R5, di luar itu 422.
      - Satu potret: total, baris cabang, seri, dan metode bayar dijumlah dari satu query periode berjalan, jadi selalu cocok satu sama lain, dan transaksi sesudah `as_of` tidak dihitung di mana pun. Halaman tidak lagi memanggil `/transactions/summary` dan tidak mengirim `as_of`. Server memakai jam sekarang miliknya, lalu kepala halaman menampilkan jam itu. `/transactions/summary` tidak diubah, karena dipakai halaman lain. Ada empat query, dan jumlahnya tidak bertambah walaupun cabang bertambah.
      - Aturan pembanding: periode sebelumnya yang sejenis, pada posisi kalender yang sama dan jam yang sama, dengan batas hari WIB. Minggu memakai hari yang sama dalam minggu; minggu dimulai Senin. Bulan, kuartal, dan tahun memakai bulan ke-n yang sama di dalam periode dan tanggal yang sama. Contoh: 1–18 Des sampai 14.30 dibandingkan dengan 1–18 Nov sampai 14.30; kuartal 4 sampai 18 Des dengan 1 Jul–18 Sep; 31 Des 2025 dengan seluruh 2024 sampai 31 Des 14.30; 1 Mar 2025 dengan 1 Jan–1 Mar 2024. Kalau tanggal itu tidak ada di bulan pembanding (31 Mar dengan Februari, 29 Feb 2028 dengan 2027), dipakai hari terakhir bulan itu, dihitung sehari penuh. Aturan ini ditulis dua kali, di backend (`sales_windows`) dan frontend (`periodWindows`), dan keduanya dicek sama lewat `frontend/tests/ui/fixtures/period-windows.json` (868 baris).
      - Total dijumlah dari semua cabang yang berjualan, termasuk cabang nonaktif (ditandai "nonaktif" di tabel). "N cabang" di kepala halaman hanya menghitung cabang aktif dari data yang dimuat, bukan dari filter. Kalau hanya satu cabang, yang ditulis namanya.
      - Halaman memakai data asli saja: kartu Omzet, Transaksi, dan Per transaksi; grafik omzet per hari (per bulan untuk Tahun) dengan garis rata-rata periode lalu; tabel per cabang urut omzet; metode bayar Tunai, QRIS, dan Lainnya; serta Terlaris. Pilihan periode Minggu ini, Bulan ini, Kuartal, dan Tahun. Admin dan pemilik bisa memilih cabang dari `GET /branches`.
      - Angka uang memakai `formatRupiahKpi` seperti kartu Beranda, jadi jumlah yang sama tampil sama di kedua halaman ("Rp 85.500", "Rp 1,32 jt"). Angka di kartu tidak pernah dipotong dengan "…"; kalau tidak muat, baris pindah di spasi.
      - Persen dibulatkan dulu ke satu desimal, baru warnanya ditentukan, jadi warna dan tulisan selalu sama: "±0%" abu tanpa panah, dan "−10%" merah. Turun 10% atau lebih berwarna merah (usulan). Dasar di bawah 5 transaksi ditulis abu ("Nov Rp 6.000"), dan tanpa data ditulis "—". Porsi metode bayar ditulis ">99%" dan "<1%", tidak pernah "100%" di samping metode lain. Segmen metode bayar memakai arang dan dua abu yang masing-masing paling sedikit 3 : 1 terhadap kartu di mode terang dan gelap, tanpa lime.
      - Grafik: batang yang ada omzetnya paling sedikit setinggi 2 px. "Rata-rata … per hari penuh" baru tampil setelah ada hari selesai yang berjualan. Chip "Hari ini" menempel tepat di atas batang hari ini kalau tidak menutupi batang lain; kalau tidak muat, chip pindah ke subjudul kartu. Angka pasti tiap batang bisa dibuka dengan ketuk, atau dengan Tab lalu panah kiri dan kanan, tidak hanya lewat tooltip.
      - Keadaan muat memakai reducer yang dites: jawaban permintaan lama diabaikan dan dibatalkan, catatan gagal hilang begitu permintaan baru berhasil, dan permintaan yang lewat 30 detik ditulis "terlalu lama dimuat", bukan "tidak tersambung".
      - Unduh laporan tetap ada, karena `/reporting/export` membuat file dari data asli: Penjualan, Laba rugi (omzet dikurangi kas kecil, belum dikurangi modal barang), dan Barang rusak. "N hari" berarti N tanggal termasuk hari ini (7, 30, 90, atau 365), sama di backend dan panel, dan panel menuliskan tanggalnya karena rentang ini bukan periode kalender halaman. Pesan "Terunduh" muncul setelah server mengirim file. Riwayat diambil dari `/reporting/history`, tanpa tombol unduh lagi karena file tidak disimpan.
      - Disembunyikan:
        - Laba kotor (kartu dan kolom), karena `transaction_items` tidak menyimpan harga modal saat barang terjual. Menghitungnya dari harga modal hari ini akan mengubah laba bulan lalu setiap kali harga modal diganti. Perlu kolom modal per baris penjualan dulu. `/reporting/dashboard-stats` masih menghitung margin dengan cara itu dan tidak dipakai lagi oleh halaman ini.
        - Tab Laba rugi dan Barang rusak, karena baru ada unduhannya, belum ada API untuk tampilan.
        - Layanan dan barang, karena layanan baru ada di Tahap 4.
        - Menu Bandingkan, karena hanya ada satu pembanding, dan pembanding itu sudah ditulis di keterangan kepala halaman.
        - Perkiraan jumlah baris dan Unduh lagi di panel unduh, karena belum ada API-nya.
      - Test `hardcode-followup-p3` diubah, tidak dihapus: tinggi grafik Laporan sekarang `CHART_HEIGHT.sm` (200 px) mengikuti papan, bukan 320 px. Test `hardcode-p4` dan `ui-ux-phase2` juga disesuaikan dengan berkas baru.
      - Dicek 21 Des: halaman dibuka dengan login pemilik ke database lokal, dan total Desember sama dengan SQL (Rp 1.320.500, 9 transaksi, rata-rata Rp 61,8 rb per hari penuh, Tunai 99% dan QRIS 1%). Tampilan juga dicek dengan data tetap di lebar HP, tablet, desktop, dan mode gelap.
      - Belum dikerjakan: Laporan tidak punya data demo, jadi di mode demo halaman tetap membaca API. Unduhan Laba rugi dan Barang rusak mengambil tanggal lewat `date()` di database dari kolom waktu ber-zona, jadi batas harinya belum dipastikan WIB.
      - Test ada di `tests/domains/test_reporting_sales_overview.py`, `tests/domains/test_reporting_period_parity.py`, `tests/integration/test_reporting_sales_overview_postgres.py`, `tests/ui/laporan-view.test.mjs`, dan `tests/ui/laporan-page.test.mjs`.
  - [x] **R8. Inventaris.**
    - Tabel barang × 10 cabang dan panel barang memakai API stok yang sudah ada.
    - Tombol palsu (ekspor, opname, transfer) disembunyikan sampai tahapnya.
    - Hasilnya (21 Des 2026):
      - Endpoint baru `GET /inventory/stock/matrix`, karena `/inventory/stock` dipotong per baris stok tanpa urutan tetap dan tidak membawa harga modal atau supplier. Isinya:
        - `branches`: cabang aktif dalam cakupan (`store_nbr`, `name`), urut nomor.
        - `products`: barang aktif urut nama, dengan `product_id`, `sku`, `name`, `category`, `unit`, `price` (harga kasir), `cost_price` (0 berarti belum diisi), `supplier`, `image_url`, dan `stocks` (`store_nbr`, `current_stock`, `min_stock`, `reorder_point`). Cabang tanpa baris stok tidak ikut di `stocks`.
        - Dua query, berapa pun jumlah cabang dan barangnya. Query barang hanya mengambil kolom yang dipakai dan jawabannya dibangun sebagai dict biasa, tanpa objek ORM.
        - Hanya untuk admin, pemilik, dan manajer stok, karena membawa harga modal dan supplier. Kasir ditolak 403. Admin dan pemilik melihat semua cabang atau memilih `store_nbr`. Manajer stok hanya cabangnya; cabang lain dan akun tanpa cabang ditolak 403.
        - Diukur pada 3.000 barang × 10 cabang di Postgres lokal: dari 1,8 detik menjadi 0,5 detik di service, dengan jawaban sekitar 2,7 MB yang menjadi sekitar 0,18 MB setelah gzip.
      - Status sel mengikuti 4.6: habis = stok ≤ 0, kritis = stok ≤ minimum, pesan ulang = minimum < stok ≤ batas pesan, selain itu aman. Sel tanpa baris stok tampil "—". `determine_stock_status` dan ringkasan stok memakai aturan yang sama, termasuk `LOW` = pesan ulang.
      - Sel habis dan kritis tidak hanya ditandai warna: keduanya memakai ▾ seperti tingkat merah heatmap Beranda, dan sel habis diberi lingkaran garis. Pesan ulang berupa pil abu, aman berupa angka biasa. Keterangan warna memakai contoh pil yang sama.
      - `GET /inventory/stock/summary` kini hanya menghitung barang aktif di cabang aktif yang tidak dihapus, sama dengan matriks. Sebelumnya barang yang dihapus dan cabang nonaktif ikut dihitung. Jadi jumlah sel habis + kritis di Inventaris selalu sama dengan kartu Stok kritis di Beranda dan angka menu Inventaris. Kalau angka menu yang tersimpan berbeda dari matriks yang baru datang, halaman meminta ringkasan baru.
      - Ringkasan stok dihitung dengan satu query agregat (`SUM(CASE …)`), tidak lagi memuat semua baris. Pada 3.000 × 10 baris waktunya turun dari 1,4 detik menjadi 0,09 detik dengan angka yang sama.
      - Backend mengompres jawaban di atas sekitar 1 KB dengan gzip. Proxy Next membuka kompresnya sendiri dan tidak meneruskan `Content-Encoding`, jadi JSON dan unduhan laporan tetap utuh di browser.
      - Unduhan XLSX di Laporan ternyata selalu gagal (500) karena `openpyxl` belum tercantum sebagai dependency backend. `openpyxl` sekarang ada di `requirements.txt` dan `constraints.txt`, dan test unduhan XLSX tidak lagi dilewati.
      - Matriks dimuat ulang saat jendela kembali aktif (paling cepat 1 menit sekali) dan setiap 5 menit, bukan setiap menit.
      - Kepala halaman: jumlah barang dan kategori, lalu nilai stok harga modal (Σ stok × harga modal, rumus yang sama dengan ringkasan). Aturannya:
        - semua barang yang punya stok sudah punya harga modal: "nilai stok Rp X harga modal";
        - baru sebagian: nilainya tetap tampil dengan "N dari M barang". Mengetuk atau memilih bagian itu dengan keyboard membuka keterangan bahwa hanya barang berharga modal yang dihitung, jadi keterangan itu juga terbaca di layar sentuh;
        - belum ada sama sekali: tidak tampil.
        - Harga modal dari form ubah produk lama bisa berupa 80 % harga jual (bagian 3), dan angka itu tidak bisa dibedakan dari harga modal asli.
      - Tab Semua dan Perlu restok (barang dengan minimal satu sel habis, kritis, atau pesan ulang), cari nama atau SKU, Kategori dari data, dan urutan Paling kritis atau Nama A–Z. Tab bisa dipindah dengan panah, Home, dan End. Pencarian memakai teks yang sudah diubah ke huruf kecil sekali saat data datang dan satu `Intl.Collator`, dan daftar mengikuti ketikan selangkah di belakang supaya tetap lancar dengan ribuan barang. Paling kritis berarti sel terburuk lebih dulu (habis, kritis, pesan ulang, aman, tanpa stok), lalu stok terkecil dibanding minimumnya, lalu jumlah sel bermasalah, lalu nama. Keterangan warna ikut menyebut jumlah sel habis, kritis, dan pesan ulang.
      - Kolom Total menjumlahkan cabang yang punya baris stok, dan tampil "—" kalau tidak ada. Total tidak tampil kalau hanya ada satu kolom cabang (manajer stok). Halaman berisi 20 barang dan dipotong di browser, karena seluruh matriks datang dalam satu jawaban.
      - Panel barang hanya berisi data asli: nama, SKU, kategori, supplier, foto kalau ada, chip "Kritis di …" per keadaan, harga jual, harga modal ("—" dan "belum diisi"), minimum dan batas pesan (rentang kalau beda per cabang), total dengan nilai modalnya, dan stok per cabang. Mulai 1280 px panel ada di kanan tabel. Di bawahnya panel menjadi lembar: dari kanan di tablet, layar penuh di HP.
      - Disembunyikan sampai tahapnya:
        - Impor Excel, ekspor, Opname, dan Transfer (Tahap 3);
        - tab Layanan (Tahap 4) dan kartu saran restok (Tahap 6);
        - pergerakan terakhir di panel, karena API daftar pergerakan belum ada;
        - Barang baru dan Ubah barang (Tahap 2), karena stok awal tidak tersimpan (`POST /inventory/stock` tidak ada) dan harga modal ditimpa 80 % harga jual;
        - tombol ubah stok lama, karena jenis Keluar dan Opname malah menambah stok (jumlahnya selalu dikirim positif).
        - Kodenya disimpan untuk tahap itu.
      - Manajer stok hanya melihat kolom cabangnya. Backend yang membatasi, dan tampilan ikut menyaring, juga di mode demo. Manajer stok yang akunnya belum punya cabang tidak meminta data sama sekali dan langsung melihat "Belum ada cabang aktif untuk akun ini"; jawaban 403 juga ditampilkan begitu, bukan "Tidak tersambung ke server".
      - Mode Cermin sebagai manajer stok: Inventaris menulis "Belum ada cabang aktif untuk akun ini", karena akun admin tidak punya cabang, sedangkan angka menu tetap menghitung semua cabang dari token admin. Ini diterima sampai Mode Cermin bisa memilih cabang.
      - HP dan tablet:
        - Di bawah 768 px tabel menjadi daftar barang dengan total dan chip cabang bermasalah, satu chip per keadaan (paling banyak tiga). Lebih dari dua cabang ditulis "N cabang". Barang dibuka sebagai lembar layar penuh dengan jarak aman layar.
        - Di tablet tabel bergeser ke samping di dalam kartu dengan kolom Barang tetap. Halaman sendiri tidak pernah bergeser ke samping.
        - Tombol, tab, isian, dan pilihan minimal 44 px, isian 16 px di layar sentuh, dan hover hanya di perangkat yang bisa hover. Kategori dan Urut memakai pilihan bawaan perangkat. Di HP kolom cari memenuhi satu baris, lalu Kategori dan Urut berdampingan kalau muat dan turun ke baris berikutnya kalau tidak. Nama kategori yang panjang dipotong, tidak melebarkan halaman.
      - Keadaan layar:
        - kerangka abu saat memuat;
        - angka lama redup saat Coba lagi berjalan;
        - satu catatan untuk seluruh halaman: "Tidak tersambung ke server. Stok di bawah dari pukul 14.12." dengan Coba lagi;
        - toko tanpa barang: "Belum ada barang di toko ini.", tanpa tombol karena tambah barang baru dibuat di Tahap 2;
        - akun tanpa cabang aktif;
        - hasil filter kosong dengan Hapus filter, dan Perlu restok kosong dengan Lihat semua.
      - Data contoh (mode demo): 12 barang × 10 cabang dengan 3 habis, 4 kritis, dan nilai Rp 48,50 jt, sama dengan kartu Beranda contoh.
      - Test:
        - Backend: `tests/domains/test_inventory_matrix.py` memakai data tetap 3 cabang aktif, 1 cabang nonaktif, 1 cabang aktif yang dihapus, 6 barang aktif, 1 barang nonaktif, dan 1 barang aktif yang dihapus. Isinya status sel, ringkasan yang sama dengan matriks per status termasuk `low`, ringkasan nol untuk cabang nonaktif atau dihapus, stok minus dalam nilai modal, aturan `LOW`, kasir ditolak, peran cabang, 403, tepat 2 query untuk matriks, dan 1 query untuk ringkasan. `tests/integration/test_inventory_matrix_postgres.py` mengecek query yang sama di Postgres. `tests/test_gzip_responses.py` mengecek gzip dan unduhan CSV serta XLSX.
        - Frontend: `tests/ui/inventaris-view.test.mjs` memakai `inventaris-fixture.mjs` dengan jawaban hitungan tangan untuk status sel, tanda ▾, total, stok minus, Perlu restok, cari, kategori, urutan, nilai modal, jumlah yang sama dengan ringkasan, peran cabang, akun tanpa cabang dan 403, tombol panah di tab, halaman, dan keadaan kosong. `tests/integration/backend-proxy-gzip.test.mjs` mengecek proxy membuka gzip dan tidak meneruskan `Content-Encoding`. `inventaris-demo.test.mjs` mengecek data contoh cocok dengan Beranda. `inventaris-page.test.mjs` mengecek tombol palsu tidak ada, data lewat client, token warna, teks ID dan EN, dan target 44 px.
      - Dicoba di aplikasi dengan database lokal sebagai admin, di lebar 375, 768, 1024, dan 1440 px serta mode gelap. Angkanya sama dengan tabel `inventory` (1 habis, 3 kritis, 2 pesan ulang) dan dengan angka menu. Masuknya memakai token uji yang dibuat lokal, bukan layar Masuk. Catatan gagal tersambung sudah terlihat; tampilan redup saat Coba lagi belum terlihat langsung.
      - Belum dikerjakan:
        - Aksi Ctrl K "Tambah produk baru" masih ada dan hanya membuka Inventaris. Aksi ini dihapus atau disambungkan di Tahap 2.
        - `GET /inventory/products` masih terbuka untuk kasir dan membawa harga modal dan supplier. Harga modal perlu disembunyikan dari kasir di PR tersendiri.
  - [x] **R9. Profil.**
    - Profil menjadi halaman sendiri di `/profil`, tidak lagi dialihkan ke Pengaturan.
    - Ganti PIN memperbaiki form yang sekarang meminta 8 karakter. Backend sudah menerima 4–6 angka.
    - Aktivasi 2FA memakai `/auth/2fa/setup/init`, `/auth/2fa/setup/verify`, dan `/auth/2fa/disable`, termasuk kode cadangan. Ini sekaligus menutup tombol 2FA palsu di Tahap 2. PR ini dikerjakan setelah R3.
    - Riwayat masuk memakai `GET /auth/login-history`.
    - "Persetujuan hari ini" menunggu API persetujuan per atasan.
    - Hasilnya (21 Des 2026, dicoba di aplikasi dengan backend dan database lokal memakai akun uji yang dihapus lagi):
      - `/profil` sekarang halaman sendiri untuk semua peran. Route `profile` ditambahkan ke `routes.tsx` (semua peran), dan test route serta menu R2 ikut diubah. Profil tetap bukan item kelompok menu: menu akun, baris profil di sidebar, ubin terakhir menu HP, dan aksi cepat Ctrl K "Data diri" dan "Keamanan akun" yang membukanya.
      - Kepala halaman berisi judul, nama · peran · cabang (nama cabang dari `GET /branches`, "Semua cabang" untuk admin dan pemilik), dan tombol Keluar yang memakai logout yang sudah ada.
      - Data diri: nama lengkap, username terkunci, email untuk tautan lupa PIN, dan No. HP/WhatsApp lewat `PATCH /auth/me` yang sudah ada. Hanya isian yang berubah yang dikirim. "Data diri tersimpan" baru tampil setelah server menjawab, lalu nama di sidebar ikut berganti.
      - Backend `PATCH /auth/me` diperketat (test di `tests/domains/test_identity_self_profile.py`):
        - nama tidak boleh kosong dan paling banyak 100 karakter;
        - email harus berbentuk email;
        - nomor HP 8–15 angka, boleh dengan spasi, +, dan -;
        - email atau HP yang dikosongkan disimpan null. Sebelumnya string kosong kedua menabrak kolom email yang unik dan menghasilkan error 500.
        - Peran, cabang, username, status, dan 2FA tetap tidak bisa diubah sendiri walau dikirim.
      - Ganti PIN: PIN sekarang, lalu PIN baru dua kali, 4–6 angka dengan keyboard angka (`autocomplete` current-password dan new-password), lewat `/api/auth/change-password`. Daftar syarat di bawahnya: 4–6 angka, kedua PIN sama, dan beda dari PIN sekarang. Backend sekarang menolak PIN baru yang bukan 4–6 angka (422), karena layar masuk hanya punya keyboard angka.
      - Form "Ganti Password" lama di Pengaturan (meminta 8 karakter), daftar sesi contoh, dan wizard 2FA kedua di sana dihapus. Tab Keamanan di Pengaturan sekarang hanya tautan ke Profil.
      - Verifikasi 2 langkah: statusnya dari `GET /auth/me`. "Aktifkan" membuka lembar 3 langkah:
        1. kode QR dari `/auth/2fa/setup/init`, dan kuncinya per 4 huruf dengan tombol Salin;
        2. kode 6 angka ke `/auth/2fa/setup/verify`;
        3. 10 kode cadangan dengan "Salin semua" dan "Unduh .txt". Lembar ini baru bisa ditutup setelah "Saya sudah menyimpan kode ini" dicentang; tombol tutup dan Esc tidak berlaku sebelum itu.
      - "Matikan" meminta PIN dan satu kode, dari aplikasi atau kode cadangan, ke `/auth/2fa/disable`.
      - Kunci 2FA dan kode cadangan hanya ada di state lembar itu. Keduanya tidak ditulis ke console, tidak disimpan di browser, tidak masuk cache React Query (pemanggilannya bukan `useMutation`), dan hilang saat lembar ditutup. Kunci dibuang begitu 2FA aktif. File .txt dibuat di browser, dan alamat sementaranya langsung dilepas.
      - Riwayat masuk: 5 percobaan terakhir dari `GET /auth/login-history`.
        - Waktu dalam WIB, misalnya "Jum 18 Des 07.52".
        - Perangkat dibaca sederhana dari user agent, misalnya "Chrome · Windows".
        - IP hanya dua bagian depan (103.147.•.•), dan IPv6 dua grup depan.
        - Hasil dalam kata: Berhasil, PIN salah, Kode 2FA salah, PIN benar lanjut kode 2FA, Akun nonaktif, atau Gagal.
        - Proxy masuk dan langkah 2FA sekarang meneruskan user agent browser. Sebelumnya backend hanya melihat fetch dari server Next, jadi semua baris tercatat tanpa perangkat. Proxy riwayat hanya meneruskan `limit` berupa angka 1–100.
      - Pesan error dari server dipetakan ke kalimat sendiri di `src/app/lib/profil-view.ts`, bukan teks mentah backend: PIN sekarang salah, PIN baru sama, kode salah, email sudah dipakai, Mode Cermin hanya untuk melihat, sesi berakhir, dan tidak tersambung.
      - Keadaan layar: kerangka abu saat memuat, satu catatan merah dengan "Coba lagi" untuk seluruh halaman, riwayat lama yang redup kalau muat ulangnya gagal, dan satu kalimat untuk riwayat yang kosong. Profil dan riwayat dimuat ulang setiap halaman dibuka.
      - HP dan tablet: satu kolom. Lembar Ganti PIN dan 2FA memenuhi layar di bawah 1024 px dengan jarak aman di keempat sisi, lalu menjadi panel kanan mulai 1024 px. Isian 16 px di layar sentuh, tombol minimal 44 px, keyboard angka untuk PIN dan kode, dan `autocomplete="one-time-code"` untuk kode. Riwayat masuk berupa daftar di HP dan tabel mulai 768 px. Fokus kembali ke tombol pembuka saat lembar ditutup.
      - Disembunyikan sampai API-nya ada (4.10):
        - "Persetujuan kamu hari ini": menunggu API persetujuan per atasan;
        - "Ganti foto": belum ada API unggah foto, jadi yang tampil huruf depan nama;
        - "diubah 1 Des" di baris PIN: belum ada kolom waktu ganti PIN;
        - kalimat "untuk menyetujui diskon atau refund" di baris PIN: diskon sudah ada sejak 22 Des, refund belum (Tahap 3).
      - Perbaikan dari review keamanan (21 Des 2026). Batas percobaan dan pesan error yang sama untuk PIN dan kode datang dari PR keamanan #23 (`fix/login-rate-limit`), yang sudah digabung:
        - Ganti email: `PATCH /auth/me` meminta PIN sekarang (`current_pin`), ditambah kode dari aplikasi atau kode cadangan kalau 2FA aktif, sebelum email berubah atau dikosongkan. Gagal karena apa pun dijawab sama (401). Keduanya tidak disimpan. Alamat lama mendapat email pemberitahuan lewat jalur yang sama dengan Lupa PIN (di lokal hanya dicatat di log). Di Profil, mengganti email membuka lembar PIN dulu. Sebelumnya pencuri sesi bisa mengganti email lalu memakai Lupa PIN.
        - Lanjutan: alamat baru belum dikonfirmasi lewat tautan sebelum dipakai untuk Lupa PIN.
        - Aktivasi 2FA: `init` memberi setup token bertanda tangan (`purpose` "2fa_setup", berisi kunci, berlaku 10 menit). `verify` hanya memakai kunci dari token itu, untuk akun yang sama, ditambah PIN; kunci kiriman browser diabaikan. Token itu tidak bisa dipakai sebagai sesi. Langkah 2 di Profil meminta kode dan PIN. Sebelumnya `verify` tanpa `init`, dengan kunci pilihan sendiri, diterima.
        - Sesi: access token membawa `ver` (= kolom baru `users.token_version`). Ganti PIN, atur PIN baru dari tautan, serta menyalakan dan mematikan 2FA menaikkan versinya, jadi sesi lain dan `/auth/refresh` dengan token lama ditolak 401. Sesi yang mengubah mendapat token baru: proxy Next memasangnya sebagai cookie dan tidak meneruskannya ke browser (`src/app/lib/session-renewal.ts`). Token tanpa `ver` dihitung 0, jadi tidak ada yang keluar saat rilis. Layar menulis "Perangkat lain akan keluar."
        - Kode TOTP sekali pakai: langkah waktu kode terakhir disimpan di `users.last_totp_step`, dan kode di langkah itu atau sebelumnya ditolak untuk langkah 2FA saat masuk, mematikan 2FA, dan ganti email. Kode cadangan tetap sekali pakai.
        - Validasi: `full_name: null` ditolak, `position` paling banyak 100 karakter, `avatar_url` hanya `https:` (paling panjang 2048) atau gambar PNG, JPEG, WebP, atau GIF kecil sebagai data URL (paling panjang 200.000 karakter, SVG ditolak). PIN baru 4–6 angka juga di Atur PIN baru, akun baru, dan Terima undangan.
        - Email disimpan huruf kecil dan dicari tanpa beda huruf besar. Revisi Alembic `d9e8f7a6b5c4` menambah `token_version`, `last_totp_step`, dan indeks unik `lower(email)`. Kalau ada email kembar yang hanya beda huruf besar, migrasi berhenti tanpa mengubah apa pun (cek dengan query di lampiran "Cek email kembar"). Revisi ini ada di atas revisi PR keamanan #23 (`b8c9d0e1f2a3`, indeks riwayat masuk), jadi tetap satu head.
        - Dicoba 21 Des di aplikasi dengan database uji sementara (dihapus lagi): ganti email meminta PIN (PIN salah ditolak, email tersimpan huruf kecil, alamat lama mendapat pemberitahuan di log email), langkah 2 aktivasi 2FA meminta PIN, dan setelah 2FA aktif, PIN diganti, dan 2FA mati, sesi yang mengubah tetap masuk sementara `token_version` naik. Tab Profil di Pengaturan tampil tanpa isian.
        - Tab "Profil & Akun" di Pengaturan sekarang hanya menampilkan data diri dengan tautan ke Profil, jadi hanya ada satu form. Form lamanya mengirim semua isian sekaligus, gagal untuk email ber-domain `.local` atau `.test`, dan menampilkan "[object Object]" untuk error 422. Test `hardcode-p1` disesuaikan satu baris (nama dari akun yang masuk, bukan input tersembunyi), tidak dihapus. Pesan error `auth-client` sekarang membaca daftar error 422.
        - Lainnya: alamat sementara file "Unduh .txt" dilepas sedetik kemudian (satu-satunya `setTimeout` di Profil), judul riwayat menyebut jumlah baris yang tampil, dan batas `limit` proxy riwayat dipindah ke `src/app/lib/login-history-limit.ts` dengan test.
      - Catatan:
        - Kolom IP di riwayat masuk menampilkan IP browser yang sebenarnya setelah `PROXY_SHARED_SECRET` diisi sama di server Next dan backend (PR #23). Tanpa itu yang tercatat alamat server Next (127.0.•.• di lokal).
        - Setelah digabung dengan PR #23: PIN atau kode yang salah saat mengganti email (`email_reauth_failed`) dan PIN yang salah di langkah 2 aktivasi 2FA (`2fa_setup_failed`) ikut dihitung di batas 10 percobaan gagal per username, keduanya ditolak 429 saat terkunci (dengan kunci advisory yang sama), dan `PATCH /auth/me` serta `/auth/2fa/setup/verify` dibatasi 5 kali per menit per IP. Kode yang salah saat aktivasi tidak dihitung, jadi salah ketik saat memasang 2FA tidak mengunci akun. Mematikan 2FA memakai jawaban umum dari PR #23 (kedua faktor selalu diperiksa) ditambah kode TOTP sekali pakai dan token sesi baru dari R9. Riwayat masuk menulis kegagalan ini dalam kata ("PIN salah", "PIN atau kode salah", "Terkunci sementara"), dan Profil menampilkan pesan sendiri untuk 429.
        - Proxy `/api/auth/*` memakai `backendFetch()` dari PR #23 (IP browser, rahasia proxy, dan User-Agent ikut), dan proxy ganti PIN serta 2FA tetap memasang cookie sesi baru (`session-renewal.ts`).
        - Test: `tests/ui/r9-profil.test.mjs` untuk aturan murni (perangkat, IP, hasil, waktu WIB, PIN, kunci per 4 huruf, langkah 2FA, konfirmasi ganti email, pesan error, `limit` riwayat) dan sumber (kunci dan kode tidak disimpan atau dicatat, sukses hanya setelah server menjawab, cookie sesi diperbarui). Backend: `tests/domains/test_identity_self_profile.py`, `tests/domains/test_account_security.py`, dan `tests/integration/test_alembic_session_version.py` (PostgreSQL).
  - Papan yang dipasang di tahap lain, bersama PR yang menyambungkan datanya:

    | Papan atau bagian papan | Dipasang di |
    |---|---|
    | Minta diskon | Tahap 1, PR diskon |
    | Buka shift, Tutup shift | Tahap 1, PR penjualan terhubung ke shift |
    | Shift & kas, Riwayat transaksi, Pergerakan stok (daftar dan catat), Pengguna, Cabang | Tahap 2 |
    | Panel refund di Riwayat transaksi, Opname dan Transfer di Inventaris dan Pergerakan stok, impor Excel | Tahap 3 |
    | Antrian, Promo, chip antrian dan tab Layanan di Kasir, baris "Lewat janji" di Beranda, porsi layanan di Laporan | Tahap 4 |
    | Saran restok (menggantikan Prediksi stok), kartu saran restok di Beranda dan Inventaris, Penjelasan AI, MLOps | Tahap 6 |
    | Pengaturan | Tombol palsu dihapus di Tahap 2. Isinya menunggu tabel dan API pengaturan (bagian 9) |
  - Sisa desain lama (dicek 21 Des 2026 lewat kode dan aplikasi yang berjalan):
    - Diperbaiki di PR yang sama dengan catatan ini: garis loading di atas layar (dulu indigo), kotak memuat (`Skeletons.tsx`, juga saat Laporan dimuat), layar memuat global (`app/loading.tsx`), halaman 404, 403, dan error (gaya Ritma lewat `src/app/lib/status-page-ui.ts`, tanpa baris "InsightSphere — Sistem Aktif" dan klaim "data tetap aman"), dan spanduk Mode Cermin (token peringatan Ritma). Tombol "Bagikan" di notifikasi dihapus, dan data contoh Prediksi Stok dipindah ke `prediksi-stok-demo.ts` (lihat tabel bagian 3). Test: `tests/ui/sisa-desain-lama.test.mjs`.
    - Masih desain lama, karena halamannya dibangun ulang saat disambungkan (tabel di atas): Pergerakan Stok (Tahap 2), kerangka, tab Cabang, dan tab Keluar di Pengaturan, Prediksi Stok, MLOps, dan Penjelasan AI (Tahap 6). Ciri lamanya: tombol dan angka indigo, kalimat di bawah judul, dan "Rp 0" berwarna merah atau kuning. Manajemen Pengguna, Manajemen Kas, dan Riwayat Transaksi sudah dibangun ulang dalam desain Ritma (catatan di Tahap 2).
    - Token lama yang hanya dipakai halaman-halaman itu: `buttons.ts`, `forms.ts`, `data.ts` (`TABLE`, `BADGE`), `containers.ts`, `feedback.ts`, `TABS` di `nav.ts`, tooltip di `charts.ts`, dan cincin fokus di `a11y.ts`. Ganti per halaman saat diredesign; jangan dipakai di komponen Ritma.
    - Komponen lama yang tidak tampil: `ExportShareModal` (jendela Bagikan tiruan), modal opname, transfer, impor, dan ubah stok di `components/inventory/`, serta Refund, Layanan, Antrian, dan Cek Stok di `components/pos/` (dibangun ulang di Tahap 3 dan 4). Yang tidak dipakai di mana pun dan bisa dihapus: `PageHeader`, `KPICards`, `FilterBar`, `Breadcrumbs`, `LowStockAlert`, `UserProfilePage`, dan `app/page_old.tsx`.

### Tahap 2 — Halaman operasional tersambung

- [ ] Manajemen Kas: daftar shift, buka/tutup dengan hitung buta, kas kecil. Kasir mendapat akses ke shift miliknya.
  - Kemajuan (22 Des 2026, halaman Shift & kas). Dicoba di aplikasi dengan login admin ke database lokal: 5 shift di 2 cabang (kurang, lebih, pas, shift malam, dan yang lupa ditutup) tampil sama dengan tabel `cash_sessions`; tab, cari, cabang, tanggal, hari tanpa shift, server mati, dan Coba lagi berjalan. Lebar HP, tablet, 1280, dan 1366 px tidak bergeser ke samping. Lulus test, typecheck, lint, dan build. Belum dicoba dengan login pemilik dan di HP sungguhan.
    - Sudah dibangun, hanya dengan data asli:
      - Satu hari (WIB) per tampilan, bawaan hari ini, dengan pilihan tanggal dan tombol "Hari ini". Shift malam tampil di kedua harinya, dan shift yang lupa ditutup tampil setiap hari sampai ditutup. Jam dari hari lain diberi tanggalnya.
      - Tab Semua, Buka, Ditutup, dan Ada selisih dengan jumlah; cari kasir; pilihan Cabang. Urutan: selisih terbesar dulu, lalu yang ditutup, lalu yang masih buka.
      - Kolom Cabang, Kasir, Jam, Seharusnya, Dihitung, Selisih, Status. Shift yang buka bertanda "—" karena server baru menghitung seharusnya saat ditutup. Saat panel terbuka di desktop, cabang pindah ke bawah nama kasir dan Status disembunyikan supaya tabel tetap muat.
      - Panel shift: linimasa dibuka lalu ditutup atau masih buka, dan hitungan kas awal, penjualan tunai dan kas kecil (satu angka: seharusnya dikurangi kas awal), seharusnya, uang dihitung, dan selisih. HP memakai lembar dari bawah, tablet dari kanan.
      - Peringatan bahwa penjualan belum tercatat ke shift, tampil kalau ada shift yang ditutup.
      - Data diambil per 200, paling banyak 10 halaman, dari shift yang mulai sampai 30 hari sebelum tanggal pilihan. Kalau batas tercapai, halaman menulis bahwa daftar mungkin belum lengkap. Hari ini dimuat ulang tiap menit.
    - Buka dan tutup shift menyusul di Tahap 1 bersama penjualan yang terhubung ke shift. Sebelum itu, setiap shift yang ditutup akan tampak selisih.
    - Menunggu backend, jadi tidak tampil:
      - daftar kas kecil (sekarang hanya bisa mencatat), dan rincian penjualan tunai, kas kecil, dan refund per shift;
      - catatan selisih dan "Tandai sudah dicek";
      - filter tanggal dan status di `GET /finance/cash-sessions`;
      - kasir hanya melihat shiftnya sendiri. API sekarang memberi kasir semua shift di cabangnya, jadi halaman tetap untuk admin dan pemilik.
    - Test: `tests/ui/shift-kas-view.test.mjs` (aturan) dan `tests/ui/shift-kas-page.test.mjs` (sumber). Test `hardcode-followup-p1`, `hardcode-followup-p4-styling`, `hardcode-p4`, dan `filter-select-standardization` disesuaikan dengan berkas baru, tidak dihapus.
- [x] Riwayat Transaksi: semua cabang untuk admin dan pemilik, milik sendiri untuk kasir.
  - Hasilnya (22 Des 2026). Dicoba di aplikasi dengan database lokal: 24 transaksi uji di 2 cabang (dihapus lagi sesudahnya) sama baris demi baris dengan tabel `transactions`, begitu juga jumlah, omzet, dan diskonnya. Kasir hanya melihat miliknya (11 dari 24) dan halamannya hanya memanggil `/transactions/mine`. Tab, cari nomor, cabang, halaman, tanggal, hari tanpa transaksi, server mati, Coba lagi, dan mode gelap berjalan. Lebar HP, tablet, 1280, dan 1366 px tidak bergeser ke samping. Belum dicoba di HP sungguhan.
    - Sudah dibangun, hanya dengan data asli:
      - Satu hari (WIB) per tampilan, bawaan hari ini, dengan pilihan tanggal dan tombol "Hari ini". Baris keterangan menulis jumlah transaksi, cabang, omzet, dan diskon hari itu.
      - Tab Semua, Tunai, QRIS, dan Dengan diskon dengan jumlah; cari nomor transaksi (8 huruf seperti di struk, boleh sebagian); pilihan Cabang dan Kasir. 10 baris per halaman, yang terbaru di atas.
      - Kolom Waktu, No., Cabang, Kasir, Metode, Total, Tanda. Tanda menulis "Diskon 10%" hanya kalau persen itu menjelaskan seluruh diskon, selain itu nominalnya, dengan nama penyetuju. Di tablet dan saat panel terbuka, cabang pindah ke bawah nama kasir dan tanda ke bawah total.
      - Panel transaksi: lunas dan metodenya, subtotal, diskon, total, kasir, dan penyetuju diskon. HP memakai lembar dari bawah, tablet dari kanan.
      - Kasir membuka halaman ini dari menu Penjualan, tanpa kolom dan pilihan Cabang dan Kasir. Beranda kasir tidak memanggil `GET /transactions/` karena API itu untuk admin dan pemilik.
      - Data diambil per 500, paling banyak 10 halaman. Kalau batas tercapai, halaman menulisnya dan tidak menampilkan omzet, karena jumlahnya akan kurang. Hari ini dimuat ulang tiap menit.
    - Tombol unduh CSV halaman lama dihapus karena tidak ada di papan desain; unduhan ada di Laporan.
    - Menunggu backend, jadi tidak tampil:
      - rincian barang per transaksi (daftar belum memuatnya dan belum ada API detail);
      - uang diterima dan kembalian (belum disimpan), dan cetak ulang struk yang butuh keduanya;
      - refund: tab, tanda, dan panel (Tahap 3); tanda dan linimasa antrian serta nama pelanggan (Tahap 4);
      - jumlah total dan filter cabang, metode, dan nomor di server. Sekarang disaring di browser dari data satu hari.
    - Test: `tests/ui/riwayat-view.test.mjs` (aturan) dan `tests/ui/riwayat-page.test.mjs` (sumber). Test `hardcode-p2`, `hardcode-p4`, `hardcode-followup-p4-styling`, `ritma-shell`, dan `pengguna-view` disesuaikan, tidak dihapus.
- [ ] Pergerakan Stok: daftar dan pencatatan.
- [ ] Manajemen Pengguna: daftar, undang, ubah, nonaktifkan, dengan pilihan cabang dari daftar. Undangan tampil sebagai tautan yang bisa disalin. Tombol "Buka kunci masuk" memakai `POST /auth/users/{id}/unlock-login` (API sudah ada sejak PR keamanan 21 Des).
  - Kemajuan (21 Des 2026, PR halaman Pengguna). Dicoba di aplikasi dengan login admin ke database lokal: jumlah akun, peran, 2FA, dan nama cabang sama dengan tabel `users`; Ubah nomor HP tersimpan; Nonaktifkan lalu Aktifkan kembali mengubah `is_active`; Buka kunci masuk mencatat `LOGIN_UNLOCK`; akun sendiri tanpa tombol Nonaktifkan. Lebar HP (lembar dari bawah) dan tablet (lembar dari kanan) tidak bergeser ke samping.
    - Sudah dibangun, hanya dengan data asli:
      - Halaman Pengguna dalam desain Ritma (papan Pengguna, dan pola HP dari papan Transaksi HP). Datanya `GET /auth/users` (semua akun dalam satu permintaan, batas 500; kalau tepat 500, baris ringkasan menulis "menampilkan 500 akun pertama") dan daftar cabang aktif dan nonaktif, supaya akun di cabang yang sudah tutup tetap punya nama.
      - Tab Semua, Aktif, dan Nonaktif dengan jumlah. Cari nama atau username, Peran, dan Cabang (hanya cabang yang dipakai akun). 8 akun per halaman. Urutan: aktif dulu, lalu admin, pemilik, manajer stok, kasir, lalu nama.
      - Kolom Nama (huruf depan, nama, `@username`), Peran, Cabang ("Semua cabang" untuk admin dan pemilik, "Cabang N" kalau namanya tidak ada), 2FA, dan Status. Akun nonaktif ditulis abu.
      - Baris ringkasan: "N akun aktif · N manajer stok, N kasir". Peran tanpa akun aktif tidak ditulis.
      - Panel akun: nama, username, peran dan cabang, status, 2FA, email, nomor HP, dan "Yang bisa X buka". Isinya diambil dari menu (`buildNavMenu` dari `routes.tsx`) ditambah Profil, dengan "Hanya data <cabang>" untuk kasir dan manajer stok.
      - Aksi di panel: Ubah (form di panel: nama, peran, cabang, email, nomor HP, lewat `PATCH /auth/users/{id}` dengan isian yang berubah saja), Nonaktifkan (dengan langkah konfirmasi, lewat `DELETE`), Aktifkan kembali (`PATCH` dengan `is_active: true`), dan Buka kunci masuk (`POST /auth/users/{id}/unlock-login`, lewat proxy baru `app/api/auth/users/[id]/unlock-login` yang hanya meneruskan id berbentuk UUID).
      - Aturan form: admin dan pemilik tanpa cabang, kasir dan manajer stok wajib memilih cabang aktif. Akun admin sendiri tidak bisa diubah perannya atau dinonaktifkan (server juga menolak).
      - Pesan berhasil hanya tampil setelah server menjawab. Error server dipetakan ke kalimat sendiri lewat `describeAuthError` dan `classifyUserError`. Daftar dimuat ulang setelah setiap perubahan.
      - "Lihat sebagai" di kepala halaman memakai Mode Cermin dengan pilihan dan aturan yang sama dengan menu akun (admin saja), ditambah satu kalimat bantuan di bawah tabel.
      - HP dan tablet: di bawah 768 px tabel menjadi daftar akun dan tab menjadi pil pilihan. Detail menjadi lembar dari bawah di HP dengan tinggi dari `MODAL.maxHeight.md` (85vh), dan lembar dari kanan di tablet. Panel ada di kanan tabel mulai 1280 px. Target sentuh 44 px, dan isian di form Ubah memakai keyboard email dan telepon.
      - Keadaan layar: kerangka abu, satu catatan gagal dengan Coba lagi, kosong (belum ada akun, tidak ada yang cocok dengan Hapus filter, dan tab kosong dengan Lihat semua). Data contoh hanya tampil di mode demo, dan di mode demo aksi tidak tampil.
      - Test: `tests/ui/pengguna-view.test.mjs` (jumlah tab, filter, halaman, nama cabang, halaman per peran, aturan akun sendiri, form Ubah, error, baris ringkasan) dan `tests/ui/pengguna-page.test.mjs`. Test `hardcode-followup-p4-styling` dan `hardcode-p4` sekarang ikut membaca file di `components/pengguna/`. `filter-select-standardization` disesuaikan dengan desain baru: status menjadi tab, Peran dan Cabang menjadi pil pilihan seperti Inventaris.
    - Menunggu backend, jadi disembunyikan (4.10):
      - tab Undangan, tombol Undang pegawai, dan panel undangan: menunggu undangan yang mengembalikan tautannya (PR backend 4);
      - kolom Terakhir masuk dan tanda akun terkunci: API pengguna belum punya `last_login_at` dan status kunci.
- [ ] Tambah produk beserta stok awal, dan harga modal diisi pengguna.
- [ ] Cabang di tampilan: nomor terkunci saat ubah, pilihan toko acuan AI, nama cabang di dashboard, pilihan cabang di header berfungsi.
- [x] Hapus tombol palsu: "Simpan" di Pengaturan (22 Des 2026), ekspor di Inventaris (sudah tidak tampil sejak R8). Tombol 2FA di Profil sudah tersambung sungguhan di R9.
  - Dihapus dari Pengaturan: tab Notifikasi, AI, dan Hak akses (saklar dan tombolnya tidak melakukan apa-apa, matriks aksesnya ditulis tetap), lencana "Admin Lvl 4", "System Hash", "Region US-EAST-1", dan waktu sesi karangan di tab Keluar. Tautan "Atur Notifikasi" di lonceng juga dihapus. Pengguna dikelola di halaman Pengguna.
  - Tersisa: Profil & Akun, Cabang (dulu "Info Toko"), Keamanan, dan Keluar. Tab Cabang hanya untuk admin dan pemilik, karena server menolak perubahan cabang dari peran lain.
  - Test: `tests/ui/pengaturan-tanpa-palsu.test.mjs`. Test `ui-ux-phase4`, `ritma-shell`, dan `hardcode-followup-p2-token` disesuaikan, tidak dihapus.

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
| Kapan Pengaturan (toko dan struk, WhatsApp, notifikasi) mendapat tabel dan API? | Setelah Tahap 2 | PR sendiri setelah Tahap 2, karena struk dan WhatsApp sudah dipakai sejak Tahap 1 dan 4 |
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


## Lampiran — Cek email kembar sebelum revisi `d9e8f7a6b5c4`

Revisi Alembic `d9e8f7a6b5c4` (review keamanan R9) menyimpan email dengan huruf kecil dan membuat indeks unik `lower(email)`. Kalau ada dua akun yang emailnya hanya beda huruf besar atau spasi di ujung, migrasi berhenti tanpa mengubah apa pun. Query ini hanya membaca:

```sql
-- Email yang dipakai lebih dari satu akun bila huruf besar dan spasi diabaikan.
SELECT NULLIF(lower(btrim(email)), '') AS email_sama, array_agg(username) AS akun
FROM users
WHERE NULLIF(lower(btrim(email)), '') IS NOT NULL
GROUP BY 1
HAVING count(*) > 1;
```

Kalau hasilnya tidak kosong, ganti atau kosongkan email salah satu akun di tiap baris (lewat halaman Pengguna atau SQL), lalu ulangi migrasi.
