# SPEC InsightSphere

Satu-satunya acuan tujuan, cakupan, aturan bisnis, dan keputusan project ini.
Kalau dokumen lain atau komentar kode bertentangan dengan file ini, file ini yang berlaku.

- **Tugas dan urutannya:** [`TASKS.md`](TASKS.md)
- **Aturan tampilan dan merek Ritma:** [`DESIGN.md`](DESIGN.md)
- **Laporan kerja dan hasil uji:** di PR masing-masing. Catatan lengkap Tahap 1R (R1–R9) juga ada di riwayat git file ini (`git show 3452d1b:SPEC.md`).
- **Diperbarui:** 22 Desember 2026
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
4. Kasir menjual beberapa barang ATK, satu di antaranya dengan diskon yang disetujui atasan lewat PIN, lalu memberi struk.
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
| Kasir | `cashier` | Melayani cepat dan menutup shift dengan benar | Dashboard, Kasir, Riwayat Transaksi dan Shift & kas (miliknya sendiri), Antrian, Pengaturan |
| Manajer stok | `inventory_manager` | Stok akurat di cabangnya | Dashboard, Antrian, Inventaris, Pergerakan Stok, Saran Restok, Laporan, Pengaturan |
| Pemilik | `owner` | Melihat performa semua cabang | Semua, kecuali MLOps dan Manajemen Pengguna |
| Admin | `admin` | Mengelola pengguna, cabang, dan sistem | Semua |

- Kasir dan manajer stok hanya boleh membaca dan mengubah data cabangnya sendiri. Backend yang menegakkan aturan ini, bukan hanya tampilan.
- Kasir hanya melihat transaksi dan shift miliknya sendiri. Laporan dan unduhannya ditolak untuk kasir.
- Diskon, refund, dan pembukaan kunci masuk hanya untuk peran yang disebut di bagian 4.
- **Mode Cermin:** admin bisa melihat aplikasi sebagai peran lain selama maksimal 30 menit. Mode ini hanya baca. Semua percobaan mengubah data ditolak, dan paling banyak 50 di antaranya dicatat per sesi. Mode ini berakhir saat PIN, 2FA, peran, atau status akunnya berubah.

## 3. Kondisi fitur

- **Jalan:** datanya berasal dari database dan perubahannya tersimpan.
- **Sebagian:** yang tampil jalan, tetapi ada bagian yang belum dibuat.
- **Bug:** tersambung ke database, tetapi hasilnya salah.
- **Mockup:** tampilannya ada, tetapi tidak tersambung.
- **Belum ada:** tidak tampil di aplikasi.

| Fitur | Status | Yang belum |
|---|---|---|
| Login, 2FA, lupa PIN | Jalan | Email sungguhan belum dicoba (T7-04) |
| Batas percobaan login | Jalan | Aturannya di 4.12 |
| Profil | Jalan | Foto, waktu ganti PIN, persetujuan hari ini (K-05) |
| Beranda | Jalan | |
| Kasir: tunai, QRIS, diskon, struk digital dan cetak | Jalan | |
| Buka dan tutup shift | Jalan | |
| Shift & kas | Jalan | |
| Riwayat Transaksi | Jalan | |
| Inventaris: daftar stok | Jalan | |
| Tambah dan ubah barang | Jalan | Foto barang belum bisa diunggah |
| Pergerakan Stok, termasuk transfer | Jalan | |
| Stock opname | Jalan | |
| Impor barang dari Excel | Jalan | |
| Ekspor daftar barang | Jalan | |
| Pengguna | Jalan | Email undangan sungguhan (T7-04) |
| Cabang | Jalan | |
| Laporan dan unduhan | Jalan | Laba kotor (K-02), tab Laba rugi dan Barang rusak (K-03) |
| Notifikasi | Jalan | |
| Pengaturan toko dan struk | Jalan | |
| Pengaturan WhatsApp | Jalan | |
| Pengaturan AI | Belum ada | Tahap 6 |
| Refund | Jalan | |
| Layanan | Jalan | |
| Promo | Jalan | |
| Antrian | Jalan | WhatsApp otomatis menunggu token Fonnte dari pemilik |
| Saran restok | Jalan | |
| Penjelasan AI | Jalan | |
| MLOps | Jalan | |
| Penjualan saat offline | Belum ada | API sinkronisasi ada, kasir belum memakainya (T7-01) |

**Aturan status:** status hanya boleh berubah jadi "Jalan" di PR yang sama dengan kodenya, setelah fiturnya dicoba di aplikasi dan barisnya dicek di database.

## 4. Aturan bisnis

### 4.1 Harga, diskon, dan total

- Harga diambil server dari tabel produk. Harga kiriman browser diabaikan.
- Kasir tidak boleh memberi diskon. Admin, pemilik, dan manajer stok boleh. Server yang menegakkan aturan ini, dan nama pemberi diskon tercatat di transaksi.
- Kalau yang melayani adalah kasir, atasan memasukkan username dan PIN persetujuannya di layar kasir untuk menyetujui diskon. Penjualan tetap masuk shift kasir. Kalau yang login di kasir adalah admin atau pemilik, PIN tidak diminta.
- Yang boleh menyetujui hanya pengguna aktif dengan peran admin, pemilik, atau manajer stok. Manajer stok hanya untuk cabangnya sendiri.
- **PIN persetujuan** terpisah dari PIN masuk, karena diketik di perangkat kasir. PIN masuk tidak berlaku di layar kasir, dan PIN persetujuan tidak bisa dipakai masuk. Atasan membuatnya di Profil dengan mengonfirmasi PIN masuk: 6 angka, tidak mudah ditebak, dan beda dari PIN masuk.
- Setiap kali PIN persetujuan dipakai, atasannya mendapat notifikasi berisi jumlah, cabang, kasir, dan jamnya. PIN yang benar tetapi tidak menghasilkan persetujuan, misalnya di cabang lain atau karena refundnya gagal, juga dikabarkan.
- PIN dicek satu kali saat atasan menyetujui. Server lalu memberi kode persetujuan yang berlaku 5 menit, sekali pakai, dan hanya untuk kasir, cabang, dan isi keranjang itu. PIN tidak disimpan di browser.
- Percobaan dibatasi 5 kali per menit per akun kasir, dan akun yang berkali-kali salah dikunci dari persetujuan (4.12). Setiap percobaan, berhasil atau gagal, tercatat.
- Diskon butuh koneksi ke server. Saat offline, tombol diskon dinonaktifkan.
- Mengubah diskon, barang, atau jumlahnya setelah disetujui berarti meminta persetujuan baru. Tanpa aturan ini, persetujuan 50% untuk belanja Rp 50.000 bisa dipakai untuk belanja Rp 2 juta. Jadi atasan dipanggil setelah isi keranjang selesai. Hal yang sama berlaku kalau harga produknya berubah dalam 5 menit itu, karena totalnya tidak lagi sama dengan yang dilihat atasan.
- Tidak ada batas besar diskon untuk peran yang boleh memberi diskon. Diskon boleh sampai 100%.
- Diskon dikirim sebagai persen, per barang atau per transaksi. Server menghitung nilainya: diskon per barang dulu, lalu diskon transaksi dari sisanya.
- Promo berjalan otomatis tanpa PIN. Bentuknya potongan persen atau rupiah untuk produk, kategori, atau layanan, berlaku di semua cabang atau cabang tertentu, dengan jadwal mulai dan selesai (WIB), sama seperti model promo di situs Lisna. Promo dibuat admin atau pemilik. Potongannya dihitung per satuan dan dibulatkan ke rupiah, paling banyak seharga barangnya, dan untuk layanan bertingkat dihitung dari harga tingkatnya. Diskon manual dihitung dari harga setelah promo.
- Transaksi menyimpan subtotal, total promo, total diskon, total yang dibayar, dan penyetuju diskon. Setiap barang menyimpan promo yang dipakai dan potongannya, persen dan nilai diskonnya, ditambah bagiannya dari diskon transaksi, jadi jumlah semua barang sama dengan total yang dibayar. Laporan omzet, terlaris, dan laba memakai total yang dibayar.
- Total di layar, struk, dan database harus sama persis.
- Nilai uang dibulatkan ke rupiah terdekat.

### 4.2 Transaksi

- Satu transaksi disimpan utuh atau tidak sama sekali.
- Stok tidak boleh minus. Kalau stok kurang, transaksi ditolak dengan pesan yang jelas. Satu-satunya pengecualian adalah penjualan offline: saat sinkron, penjualan itu selalu diterima walau stok jadi minus, lalu barangnya ditandai di Inventaris untuk dicek manajer stok.
- Setiap transaksi membawa `client_txn_id`, supaya pengiriman ulang tidak mencatat penjualan dua kali. Kiriman ulang dengan cabang, metode bayar, dan jumlah per barang yang sama mengembalikan transaksi yang sudah tercatat. Id yang sama untuk penjualan lain ditolak (409 `TRANSAKSI_SUDAH_TERCATAT`) tanpa mencatat apa pun, dengan id dan total transaksi lama kalau cabangnya sama.
- Kasir dan cabang diambil dari akun yang login, bukan dari kiriman browser.
- Tanggal dan jam memakai waktu Indonesia Barat (Asia/Jakarta). Untuk penjualan biasa, server yang menentukan. Untuk penjualan offline, dipakai jam perangkat kasir saat transaksi terjadi.
- API penjualan offline ditutup sampai Tahap 7 membangunnya, dengan batas umur dan jam penjualan yang diperiksa server.
- Satu penjualan paling banyak 200 baris, dan satu barang hanya di satu baris.
- Metode bayar hanya Tunai dan QRIS, dan server menolak yang lain. QRIS hanya dicatat, tanpa terhubung ke bank. Bayar Split tidak dipakai.
- Kalau hasil bayar tidak pasti (jaringan putus, server error), bayar berikutnya mengirim `client_txn_id` yang sama, juga setelah halaman dimuat ulang. Id itu dilepas hanya setelah jawaban pasti dari server atau lewat "Mulai transaksi baru".
- Uang diterima paling banyak total + Rp 1.000.000, supaya barcode yang tidak sengaja di-scan ke kolom uang tidak menghasilkan kembalian yang salah.
- Uang diterima dan kembalian disimpan untuk penjualan tunai. Kurang dari total berarti kurang bayar; kosong berarti tidak tercatat, dan tidak pernah ditebak.
- Pesanan yang belum dibayar dan yang ditahan disimpan di perangkat itu, per pengguna dan cabang. Uang diterima dan data pelanggan ikut kosong saat pesanannya dikosongkan atau ditahan.
- Riwayat transaksi disaring, dihitung, dan dibagi per halaman di server. Admin dan pemilik melihat semua penjualan; yang lain hanya miliknya sendiri, tanpa uang dari laci yang belum dihitung (4.3). Struk cetak ulang memakai angka yang tersimpan, bukan harga sekarang.
- Setiap baris penjualan menyimpan harga modal barang saat terjual (T3-07). Nilai kosong berarti harga modalnya belum diisi saat itu.

### 4.3 Shift dan kas

- Siapa pun yang berjualan, termasuk admin dan pemilik, harus membuka shift atas namanya sendiri di cabang itu. Satu orang hanya punya satu shift terbuka.
- Satu shift untuk satu orang dan satu laci. Kalau orang yang melayani berganti, shift ditutup dulu, lalu orang berikutnya membuka shift baru.
- Setiap penjualan terhubung ke shift kasirnya (`transactions.cash_session_id`).
- Saldo seharusnya = saldo awal + penjualan tunai + pemasukan kas kecil − pengeluaran kas kecil − refund tunai.
- Tutup shift memakai hitung buta: kasir mengisi jumlah uang fisik tanpa melihat saldo seharusnya. Selisih baru ditampilkan setelah disimpan.
- Selisih = uang fisik − saldo seharusnya. Selisih selalu dicatat di log audit, dan catatan wajib diisi kalau ada yang harus dijelaskan.
- Tutup shift dua langkah: simpan hitungan, lalu tutup. Hitungan batal kalau setelahnya ada penjualan atau kas kecil, dan laci dihitung lagi.
- Laci boleh dihitung ulang, dan setiap hitungan tercatat di log audit. Yang harus dijelaskan adalah kekurangan terbesar dan kelebihan terbesar dari semua hitungan di shift itu, dan catatan hanya tidak wajib kalau semuanya cocok. Keduanya dicatat terpisah dan sama-sama tampil di "Ada selisih" dan Beranda, jadi hitungan yang disamakan, meleset satu rupiah, atau sengaja diketik terlalu besar tidak menutupinya. Kalau ada kekurangan, audit mencatatnya sebagai kekurangan.
- Kalau laci dihitung lebih dari sekali, rincian shift menampilkan jumlah uang dan selisih di hitungan pertama dan terakhir, supaya salah hitung bisa dibedakan dari uang kurang.
- Uang shift yang masih buka (penjualan tunai dan saldo seharusnya) hanya dikirim ke admin dan pemilik. Yang lain melihatnya setelah laci dihitung.
- Sampai laci itu dihitung, Riwayat Transaksi tidak menulis jumlah uangnya, dan Laporan serta unduhan manajer stok tidak menulis metode bayarnya. Unduhan dan Pergerakan Stok manajer stok juga tidak menulis nomor transaksinya, termasuk penjualan yang di-refund sejak laci itu dibuka. Rincian satu penjualan tetap bisa dibuka dengan nomor struknya, untuk cetak ulang dan refund.
- Kasir melihat angka penjualan cabang di Beranda setelah lacinya sendiri dihitung.
- Kasir hanya melihat shiftnya sendiri, dan manajer stok melihat shift cabangnya. Menghitung, menutup, dan mencatat kas kecil hanya boleh orang yang bershift, admin, dan pemilik. Admin dan pemilik boleh semua shift, dan hanya mereka yang bisa menandai shift yang sudah ditutup sebagai sudah dicek.
- Kas kecil dicatat dalam rupiah bulat, dengan keperluan dan nama pencatat dari akun yang masuk, dan hanya ke shift yang masih buka.

### 4.4 Refund

- Kasir memulai refund, lalu atasan menyetujui dengan PIN persetujuan, sama seperti diskon. Admin dan pemilik bisa langsung memproses refund.
- Di dialog diskon dan refund, PIN atasan diketik lagi setelah setiap percobaan yang gagal dan setiap perubahan isinya.
- Kasir memulai refund dengan mengetik nomor transaksi di struk, juga untuk penjualan kasir lain, tetapi hanya di cabangnya. Tanpa nomor itu kasir tidak bisa me-refund. Admin dan pemilik memulainya dari Riwayat Transaksi.
- Yang boleh menyetujui sama dengan diskon: admin, pemilik, dan manajer stok di cabangnya.
- Refund merujuk ke transaksi asal, bisa sebagian atau semua barang, dan boleh beberapa kali sampai jumlah yang dibeli habis, paling banyak 50 kali dan 2.000 baris per penjualan. Alasannya wajib: rusak, salah barang, tidak jadi, atau lainnya dengan catatan.
- Refund hanya bisa dilakukan paling lama 7 hari setelah transaksi asal.
- Jumlah yang dikembalikan tidak boleh melebihi jumlah yang dibeli.
- Nilainya memakai harga setelah diskon pada transaksi asal.
- Uang dikembalikan dengan metode bayar asal. Refund tunai diambil dari laci shift orang yang memprosesnya dan masuk hitungan kas shift itu; tanpa shift terbuka, refund tunai ditolak. Refund QRIS hanya dicatat, dan uangnya dikembalikan manual di luar aplikasi.
- Barang kembali ke stok, kecuali ditandai rusak. Layanan seperti fotokopi tidak punya stok, jadi tidak ada yang dikembalikan ke stok.
- Refund mengurangi omzet di hari refund dilakukan, bukan di hari penjualannya, jadi laporan yang sudah lewat tidak berubah.
- Tukar barang dilakukan sebagai refund, lalu penjualan baru.

### 4.5 Cabang

- `branches.store_nbr` adalah satu-satunya kunci cabang. Nomor ini tidak bisa diubah setelah cabang dibuat.
- Pengguna, stok, transaksi, dan shift merujuk ke nomor itu dan dijaga database.
- Paling banyak 50 cabang yang buka (demo 10), juga saat cabang lama diaktifkan lagi. Cabang tidak pernah dihapus, hanya dinonaktifkan. Cabang yang masih punya pengguna aktif tidak bisa dinonaktifkan.
- `branches.ml_store_nbr` menunjuk toko di data latih yang polanya dipakai untuk prediksi cabang itu.
- Admin dan pemilik memilih satu cabang atau semua cabang di sidebar, dan semua halaman operasional mengikutinya, termasuk angka ringkasannya. Kasir memakai cabang shift yang sedang buka; tanpa shift, satu cabang harus dipilih dulu.
- Tabel `stores` hanya berisi data latih AI. Fitur kasir tidak boleh memakainya.

### 4.6 Stok

- Setiap perubahan stok menghasilkan catatan di `stock_movements`. Catatan itu tidak diubah atau dihapus.
- Setiap catatan menyimpan sisa stok, sumbernya (staf atau kasir), dan akun yang mencatat. Penjualan kasir menghasilkan catatan `OUT`, dan refund menghasilkan `IN`, dalam penyimpanan yang sama dengan transaksinya.
- Yang boleh mencatat pergerakan dan melihat daftarnya hanya admin, pemilik, dan manajer stok (cabangnya sendiri).
- Pengguna mengisi jumlah tanpa tanda, dan server yang menentukan tambah atau kurang dari jenisnya. Pemakaian dan rusak yang melebihi stok ditolak.
- Jenisnya: `IN` menambah, `OUT` dan `WASTE` mengurangi, `ADJUSTMENT` menetapkan jumlah baru.
- Stock opname dicatat sebagai `ADJUSTMENT`. Transfer dicatat sebagai `OUT` dan `IN` dalam satu penyimpanan.
- Stock opname memakai lembar hitung per cabang dan kategori. Stok menurut sistem disembunyikan sampai jumlahnya diisi, selisihnya diperiksa sebelum disimpan, dan barang yang stoknya berubah selama dihitung harus dihitung ulang.
- Setiap barang yang dihitung dicatat, juga kalau cocok. Barang yang tidak diisi tidak berubah. Satu akun mencatat paling banyak 20.000 hasil hitung per hari (demo 5.000).
- Semua yang mengubah stok beberapa barang sekaligus mengunci barisnya urut `product_id`, supaya tidak saling menunggu.
- Transfer langsung memindahkan stok saat disimpan. Manajer stok hanya mengirim dari cabangnya sendiri, dan di cabang tujuan ia hanya melihat jumlah stok barang yang dikirim.
- Barang hanya bisa ditransfer ke cabang yang sudah menjualnya. Di daftar, satu transfer tampil sebagai satu baris; di tampilan satu cabang hanya bagian cabang itu.
- Impor Excel hanya menambah barang baru. SKU yang sudah ada dan baris yang salah dilaporkan tanpa mengubah apa pun, sedangkan baris yang benar tetap disimpan.
- Berkas impor diperiksa dulu, lalu disimpan setelah pengguna melihat hasilnya. Aturan tiap baris sama dengan form Barang baru, paling banyak 5.000 baris, 50.000 stok awal, dan 8 MB baris gagal beserta judul kolomnya. Baris yang gagal masuk `dead_letter_queue` dan bisa diunduh untuk diperbaiki, dari 5 impor terakhir tiap akun dan paling lama 30 hari; sesudah itu terhapus otomatis.
- Ekspor berisi semua barang aktif dan stoknya sekarang, dengan kolom yang sama seperti template impor.
- Harga paling besar Rp 1.000.000.000. Foto barang dan foto profil hanya boleh dari host yang terdaftar di `IMAGE_HOSTS`, dan browser menolak memuat gambar dari host lain.
- Barang boleh punya satu barcode kemasan. Barcode tidak boleh kembar, dan scan mencocokkan barcode lebih dulu, lalu SKU. Barang yang dihapus melepas barcode-nya.
- Di HP dan tablet, Kasir bisa scan lewat kamera. Hasilnya harus sama persis dengan barcode atau SKU, dan barang yang masih di depan kamera dihitung sekali. Kamera hanya jalan lewat https. Setiap hasil scan dijawab di atas gambar kamera dengan nama barang dan jumlahnya di pesanan, ditambah bunyi yang berbeda kalau barangnya tidak masuk.
- Kasir memuat semua barang aktif di cabangnya, berapa pun jumlahnya. Barang yang dihapus tidak pernah tampil di daftar stok.
- Status stok satu barang di satu cabang (R8) memakai satu aturan di semua layar dan di backend (`determine_stock_status`, ringkasan stok):
  - habis (`OUT_OF_STOCK`): stok ≤ 0;
  - kritis (`CRITICAL`): stok ≤ minimum (`min_stock`);
  - pesan ulang (`LOW`): minimum < stok ≤ batas pesan (`reorder_point`), jadi tidak pernah terjadi kalau batas pesan ≤ minimum;
  - `OVERSTOCK`: stok ≥ maksimum dan di atas batas pesan;
  - selain itu aman (`SAFE`).
  - Cabang tanpa baris stok untuk barang itu tidak punya status ("—").
- "Stok kritis" di Beranda, angka menu Inventaris, dan Inventaris adalah jumlah baris stok yang habis atau kritis, hanya untuk barang aktif dan cabang aktif yang tidak dihapus. "Stok rendah" di Laporan adalah habis + kritis + pesan ulang dari baris yang sama.
- Nilai stok = Σ stok × harga modal. Barang yang harga modalnya belum diisi (0) tidak dihitung, dan halaman menulis berapa barang yang dihitung.
- Tabel stok semua cabang membawa harga modal dan supplier, jadi hanya untuk admin, pemilik, dan manajer stok (cabangnya sendiri). Daftar barang dan ringkasan stok yang dibaca kasir tidak membawa harga modal, supplier, atau nilai stok.
- Admin, pemilik, dan manajer stok boleh menambah dan mengubah barang. Manajer stok hanya mengisi stok awal, minimum, dan batas pesan cabangnya sendiri. Menonaktifkan barang hanya untuk admin dan pemilik.
- Mengubah nama, kategori, barcode, harga jual, harga modal, tingkat harga layanan, atau status barang tercatat di audit (`PRODUCT_CHANGED`), dengan nilai lama, nilai baru, dan orangnya. Harga jual yang dicatat adalah harga yang dipakai kasir.
- Stok awal diisi per cabang dan tersimpan bersama barangnya sebagai catatan `IN` "Stok awal". Cabang yang dikosongkan tidak menjual barang itu. Setelah ada, jumlahnya hanya berubah lewat pergerakan stok.
- Paling banyak 10.000 barang dan layanan yang belum dihapus (demo 2.000), 1.000 di antaranya layanan (demo 200), dan 100.000 baris stok, yaitu barang dikali cabang yang menjualnya (demo 20.000). Tabel stok dan Saran Restok memuat semuanya sekaligus, jadi dihitung satu per satu untuk seluruh server.
- SKU tidak membedakan huruf besar dan kecil, tidak boleh kembar (termasuk dengan barang yang sudah dihapus), dan tidak bisa diubah.
- Harga modal diisi pengguna dan tidak pernah dihitung dari harga jual. Nilai 0 berarti belum diisi.
- Barang ikut kelompok AI dari kategorinya. Kategori yang benar-benar baru tidak ikut diprediksi sampai kelompoknya diisi.

### 4.7 AI

- AI hanya memberi saran. Keputusan restok tetap di tangan pengguna.
- Ada dua lapis saran restok:
  - **Demo portofolio:** model yang dilatih dari data supermarket publik (Kaggle, Corporación Favorita). Tampilan prediksi harus menyebutkan bahwa datanya bukan data toko.
  - **Toko sungguhan:** saran restok sederhana dari penjualan toko sendiri, misalnya rata-rata 4 minggu terakhir. Model dilatih ulang dari data toko setelah sekitar 6 bulan berjualan.
- Prediksi berjalan di proses latar belakang, tidak pernah saat kasir menunggu.
- Batch AI berjalan di GitHub Actions setiap malam, dan file modelnya tetap di repo. Saran restok sederhana dihitung langsung dari database, tanpa batch, dan menampilkan paling banyak 1.000 yang paling mendesak beserta jumlah seluruhnya.
- Batch AI hanya mau jalan di database demo. Data Favorita berhenti di tahun 2017, jadi setiap hari diputar satu hari berikutnya dari masa yang tidak ikut melatih model, lalu tanggalnya digeser ke hari ini.
- Data Kaggle dimuat sendiri oleh pemilik ke database demo dan tidak pernah masuk repo.
- Hasil model harus tetap sama kalau versi XGBoost diganti. Angka acuannya dijaga test.
- Model menebak berapa kali lipat penjualan nanti dibanding rata-rata 28 hari terakhir. Yang dibaca hanya pola penjualan itu dan kalender: libur nasional, gajian, dan hari.
- Masa uji (12 Desember 2016 ke atas) tidak boleh dipakai untuk melatih atau memilih desain model. Desain dipilih dari masa sebelumnya.
- Perkiraan AI hanya ada di halaman Penjelasan AI, untuk admin dan pemilik, dan selalu berlabel "Model demo · data Favorita". Perkiraan itu tidak pernah dipakai Saran restok atau laporan toko.
- Alasan perkiraan = pengaruh setiap faktor dibanding perkiraan 28 hari sebelumnya, ditulis sebagai kalimat biasa. Jumlah semua pengaruh sama dengan selisihnya.
- Setiap batch mencatat dirinya, juga kalau gagal: jam, pemicu, jumlah perkiraan, dan pesan galatnya. Kalau gagal, perkiraan sebelumnya tidak berubah. Riwayatnya tidak ikut dikosongkan saat data demo dikembalikan.
- Akurasi diukur ulang tiap batch di seluruh masa yang diputar, dan selalu ditampilkan bersama akurasi rata-rata 4 minggu, juga kalau modelnya kalah.
- Naik atau turun berarti berubah paling sedikit 5%. Kelompok yang terjual kurang dari satu per hari tidak diberi persen.
- Saran beli = penjualan 2 minggu (dari rata-rata 4 minggu terakhir) + stok minimum − stok sekarang, dibulatkan ke atas per dus kalau isi per dus diisi.
  - Penjualannya setelah refund, sampai kemarin, dan per cabang. Penjualan 2 minggu dibulatkan ke atas.
  - Barang yang belum 4 minggu dijual dihitung dari hari sejak stok pertamanya, paling sedikit 7 hari.
  - Yang paling cepat habis tampil di atas. Layanan tidak ikut. Barang tanpa harga modal tetap disarankan, tetapi biayanya tidak ditulis Rp 0.
  - Dibuka admin, pemilik, dan manajer stok (cabangnya sendiri).
  - Admin dan pemilik juga melihat cabang lain yang bisa mengirim. Yang boleh dikirim = stok cabang itu − penjualan 2 minggunya − stok minimumnya.
  - Daftar belanja (Excel, urut supplier) hanya catatan untuk membeli. Mengunduhnya tidak mengubah stok; barang yang datang dicatat di Pergerakan stok.
- Penjelasan ditulis sebagai kalimat yang bisa dibaca orang awam, bukan hanya angka.

### 4.8 Layanan dan antrian

- Setiap varian layanan, misalnya "Fotokopi A4 hitam-putih", adalah produk tanpa stok dengan satuannya sendiri (lembar, buku, foto, atau set). Menjual layanan tidak mengurangi stok apa pun.
- Harga layanan bisa bertingkat menurut jumlah. Tingkat tertinggi yang tercapai berlaku untuk semua jumlah di baris itu.
- Harga barang dan layanan sama di semua cabang. Layanan bisa dimatikan per cabang.
- Semua layanan punya harga tetap. Kasir tidak bisa mengetik harga sendiri.
- Hanya admin dan pemilik yang menambah layanan dan mengubah harganya. Manajer stok hanya menyalakan atau mematikannya di cabangnya.
- Pemakaian kertas dan tinta dicatat manajer stok lewat pergerakan stok.
- Pekerjaan yang perlu ditunggu (print, jilid, cetak foto) dibayar di depan, lalu masuk antrian cabang dengan status menunggu → dikerjakan → selesai → diambil.
- Setiap layanan punya setelan bawaan "perlu ditunggu", dan kasir bisa mengubahnya untuk satu transaksi.
- Papan antrian menampilkan paling banyak 200 pesanan per status dan 2.000 pekerjaan bersama-sama, dengan janji terdekat, dan menulis berapa yang tidak tampil.
- Status maju atau mundur satu langkah. Setelah 50 perubahan, status satu pesanan hanya bisa maju. Kalau orang lain sudah lebih dulu mengubahnya, perubahan ditolak dan layar menampilkan status terbaru.
- Satu transaksi mendapat satu nomor antrian, walau isinya beberapa pekerjaan. Nomornya mulai lagi setiap hari di tiap cabang.
- Perkiraan selesai dihitung dari lama kerja bawaan tiap layanan, memakai pekerjaan yang paling lama, dan kasir bisa mengubahnya. Pesanan yang tidak diambil lebih dari 7 hari diberi tanda.
- Semua pegawai di cabang itu boleh mengubah status antrian, dan setiap perubahan mencatat orang dan jamnya. Nomor transaksi, total, dan metode bayarnya hanya terlihat oleh yang menjualnya, admin, dan pemilik. Pembatalan dilakukan lewat refund: antrian batal kalau semua pekerjaannya di-refund.
- Antrian mencatat nama pelanggan (wajib) dan nomor HP (opsional). Nomor HP dihapus setelah 30 hari.
- Kalau ada nomor HP, WhatsApp otomatis dikirim lewat Fonnte dua kali: saat pesanan dibuat (nomor antrian dan perkiraan selesai) dan saat selesai. Kalau Fonnte gagal, staf bisa mengirim manual lewat tombol. Fonnte memakai nomor WhatsApp biasa, jadi pesan dibatasi pada dua kejadian itu untuk mengurangi risiko nomor diblokir. Satu nomor dipakai untuk semua cabang, dan selama token Fonnte belum diisi, pesan hanya dicatat dan dikirim lewat tombol manual. Token disimpan di pengaturan server dan tidak pernah tampil di aplikasi. Teks pesannya tetap.
- Paling banyak 200 pesan otomatis per kasir dan 6 per nomor dalam sehari; selebihnya hanya dicatat dan bisa dikirim lewat tombol Kabari. Yang dihitung adalah pesan yang sudah diserahkan ke Fonnte dan yang masih menunggu, juga kalau statusnya berubah kemudian. Pesan yang sudah terkirim tidak bisa diubah menjadi kiriman manual.
- Nama pelanggan di dalam pesan hanya huruf dan tanda nama, paling panjang 40, dan tidak pernah menjadi tautan. Kalau yang diketik memuat lebih dari 3 angka, pesannya memakai sapaan tanpa nama.
- Pesan otomatis dikirim di belakang layar, paling cepat 15 detik setelah dicatat, supaya salah tekan masih bisa dibatalkan. Setiap pesan dicoba satu kali, dan yang tertahan lebih dari 60 menit tidak dikirim. Catatan pesan tidak menyimpan nomor HP dan isinya.
- Kalau promo mulai atau berakhir di antara keranjang dan pembayaran, penjualan ditahan dan kasir diminta mengecek total baru.
- Promo yang sudah selesai tidak bisa diubah. Promo yang berjalan bisa dihentikan, dan yang belum mulai bisa dibatalkan.
- Paling banyak 200 promo yang berjalan atau terjadwal, dan 50 promo baru per hari. Promo yang jam selesainya sudah lewat ditolak. Daftar promo hanya membawa sasaran pertama dan jumlahnya; sisanya dibaca saat promonya dibuka.
- Promo tidak bertumpuk: hanya potongan terbesar yang dipakai. Kupon dan poin hanya ada di situs Lisna, tidak di kasir.

### 4.9 Situs Lisna dan perangkat toko

- InsightSphere adalah sumber utama produk, harga, promo, dan stok. Situs `lisna-website` membaca data itu dari InsightSphere lewat SKU, sedangkan foto, deskripsi, dan urutan tampil tetap di situs. Situs hanya menampilkan "tersedia" atau "habis", dan barang di bawah stok minimum dianggap habis. Sambungannya dibuat di tahap akhir, sebelum dipakai toko.
- Pesanan online (ambil di cabang, bayar lewat Midtrans, kupon, dan poin) tetap diurus di situs. Saat pesanan dibayar, situs mengirim barangnya ke InsightSphere supaya stok berkurang dan penjualannya masuk laporan sebagai saluran Online. Uangnya tidak masuk laci shift. Kalau stok kurang, penjualannya tetap diterima dan ditandai seperti penjualan offline. Pembatalan di situs juga dikirim, dan dihitung di hari pembatalannya.
- Struk utama berbentuk digital: setelah bayar, layar menampilkan kode QR dan tombol Kirim WA yang membuka WhatsApp dengan teks siap kirim. Tautannya memakai kode acak, berlaku 30 hari, dan tidak memuat nama atau nomor pembeli. Kode yang salah dan yang sudah lewat dijawab sama. Dari Riwayat, struk bisa dikirim lagi selama tautannya berlaku.
- Tombol cetak struk 58 mm lewat browser tetap ada sebagai pilihan. Cetak langsung ke printer Bluetooth tidak dibuat.
- Kasir di toko memakai tablet atau HP Android.
- Undangan pegawai ditampilkan sebagai tautan yang bisa dikirim lewat WhatsApp. Tautan yang membuka akun pemilik atau admin hanya bisa disalin, supaya tidak tertinggal di riwayat browser. Kalau pegawai punya email, undangan juga dikirim lewat Resend. Email baru bisa dikirim setelah domain toko diverifikasi di Resend. Saat ini situs Lisna juga belum punya domain terverifikasi.
- Kasir harus bisa tetap berjualan saat internet mati sebelum aplikasi dipakai toko. Untuk demo portofolio, fitur ini tidak wajib.
- Saat offline, kasir hanya bisa menjual (Tunai dan QRIS) di shift yang sudah buka. Masuk, buka shift, tutup shift, diskon, dan refund menunggu internet.
- Penjualan offline memakai harga saat dijual, dan diberi tanda kalau berbeda dari harga server. Shift baru bisa ditutup setelah semua penjualan di perangkat itu terkirim.

### 4.10 Kejujuran tampilan

- Pesan "berhasil" hanya muncul setelah server mengonfirmasi data tersimpan.
- Fitur yang belum jadi disembunyikan. Jangan menampilkan data fiktif di luar mode demo.

### 4.11 Tampilan dan merek

Pindah ke [`DESIGN.md`](DESIGN.md).

### 4.12 Akun dan keamanan

- Masuk memakai username dan PIN, di satu halaman untuk semua peran. PIN admin dan pemilik 6 angka, PIN kasir dan manajer stok 4–6 angka. PIN yang berurutan, berulang, sangat umum, atau berupa tahun atau tanggal (1998, 1708, 170898) ditolak di mana pun PIN dibuat.
- 2FA wajib untuk admin dan opsional untuk peran lain, dengan 10 kode cadangan sekali pakai.
- Akun yang masuk dengan PIN yang tidak memenuhi aturan itu, dan admin yang belum memasang 2FA, hanya bisa mengganti PIN, memasang 2FA, atau keluar sampai itu beres. Akun demo dikecualikan.
- **Batas per IP, per menit:** masuk 5, kode 2FA 10, lupa PIN 3, ganti PIN 5, matikan 2FA 5, ganti email 5, langkah 2 aktivasi 2FA 5. Per akun: persetujuan diskon 5, refund 5, cari nomor struk 30, undang pengguna 10, ubah pengguna 30. Batas dihitung per fitur, bukan per alamat halaman. IPv6 dihitung per blok /64.
- **Batas kiriman:** isi permintaan paling besar 1 MB, berkas impor 4 MB, dan halaman tanpa login 16 KB, diperiksa sebelum login. Jawaban untuk isian yang salah tidak mengulang isinya. Impor dan unduhan barang paling banyak 10 kali per menit per akun, dan impor menunggu giliran yang sama dengan hitungan berat. Berkas impor dibaca proses terpisah yang dihentikan setelah 60 detik atau 200 MB memori, dan akun yang berkasnya dihentikan karena waktu menunggu 10 menit sebelum mengimpor lagi.
- **Batas bersamaan:** satu akun di satu alamat menjalankan paling banyak 8 permintaan sekaligus. Sisanya menunggu giliran, dan ditolak kalau yang terbuka sudah 24. Seluruh server menerima paling banyak 200 permintaan terbuka, 100 di antaranya untuk yang tidak membawa token masuk yang masih berlaku, dihitung sampai jawabannya selesai dibaca. Isi permintaan harus lengkap dalam 10 detik dan jawabannya dibaca dalam 60 detik, masing-masing ditambah 1 detik untuk setiap 10 KB yang sudah berpindah. Koneksi database dikembalikan sebelum jawaban dikirim, dan satu query dihentikan setelah 30 detik.
- **Hitungan berat:** tabel stok, Saran Restok, impor barang, dan unduhan dihitung satu per satu untuk seluruh server. Satu akun di satu alamat hanya punya satu tempat di antreannya. Yang menunggu belum memegang koneksi database, dan ditolak setelah 30 detik. Menambah barang, layanan, stok awal, atau cabang selama impor besar tersimpan ditolak setelah 2 detik, supaya kasir tidak ikut menunggu.
- Pemeriksaan server (`/health`) terbuka untuk umum dan menanyai database paling sering 5 detik sekali.
- **Batas per username:** akun terkunci dari IP mana pun setelah 10 percobaan gagal dalam 15 menit, 20 dalam 6 jam, atau 30 dalam 24 jam. Yang dihitung: PIN salah di mana pun PIN diminta, kode 2FA salah saat masuk atau saat mematikan 2FA, username yang tidak ada, dan akun nonaktif. Kode yang salah saat aktivasi 2FA tidak dihitung.
- PIN persetujuan yang salah mengunci akun yang mengetiknya dari persetujuan, bukan atasannya, dan atasan itu dikabari. PIN persetujuan satu atasan baru terkunci setelah 100 kali salah dalam 24 jam dari semua akun.
- Halaman Masuk, konfirmasi di sesi yang terbuka, dan PIN atasan di layar kasir dihitung terpisah. Perangkat yang pernah masuk dengan benar juga punya hitungannya sendiri (cookie 180 hari, sampai PIN atau hak akunnya berubah).
- Hitungan hanya kosong saat kuncinya dibuka atau PIN-nya baru, bukan saat berhasil masuk. Hitungan PIN persetujuan hanya kosong saat kuncinya dibuka. Percobaan saat terkunci dicatat tetapi tidak memperpanjang kunci. Admin atau pemilik bisa membuka kunci pegawai, dan itu tercatat di audit (`LOGIN_UNLOCK`). Kunci akun sendiri tidak bisa dibuka sendiri.
- Percobaan masuk yang gagal dihapus otomatis setelah 90 hari. Masuk yang berhasil, dan PIN salah saat menyetujui di kasir atau mengubah akun, tetap disimpan.
- Jawaban gagal tidak membocorkan apa pun: isi dan lamanya sama untuk akun yang ada dan tidak ada, dan pesan tidak menyebut faktor mana yang salah.
- Kasir dan manajer stok wajib punya cabang aktif. Admin dan pemilik tidak terikat cabang. Admin tidak bisa mengubah peran atau menonaktifkan akunnya sendiri.
- Peran admin hanya diberikan, diubah, dan dicabut oleh admin. Pemilik ditolak saat mengundang admin, mengubah atau menonaktifkan akun admin, dan tidak melihat undangan admin.
- Undangan berlaku 7 hari dan sekali pakai. Emailnya boleh kosong, dan nama wajib diisi kalau email kosong. Undangan batal saat peran pengundangnya berubah atau akunnya dinonaktifkan.
- Mengundang admin atau pemilik, menjadikan seseorang admin atau pemilik, serta mengubah peran atau email dan mengaktifkan kembali akun mereka meminta PIN sendiri (dan kode kalau 2FA aktif). Tautan undangan mereka hanya tampil saat dibuat; menampilkannya lagi juga meminta PIN.
- Nama kasir dan manajer stok hanya diubah admin atau pemilik, karena tampil di struk, riwayat, dan pemberitahuan ke atasan.
- Kasir atau manajer stok yang menjadi pemilik atau admin kehilangan PIN masuk, PIN persetujuan, dan emailnya. Emailnya ia isi lagi di Profil, karena alamat lama diisi orang lain dan bisa dipakai untuk Lupa PIN. Yang menaikkannya mendapat tautan sekali pakai (1 jam) untuk membuat PIN baru, dan admin bisa membuatnya lagi selama PIN itu belum dibuat.
- Email dan peran pemilik hanya bisa diubah admin, dan kunci akun admin serta pemilik hanya bisa dibuka admin. Email sendiri hanya diganti di Profil.
- Mengubah nama, peran, cabang, status, atau email akun tercatat di audit (`USER_CHANGED`, dengan email disamarkan). Email yang diganti dikabarkan ke alamat lama.
- Admin dan pemilik bisa membuat tautan atur ulang PIN untuk kasir dan manajer stok aktif yang tidak punya email. Tautan berlaku 1 jam, sekali pakai, menggantikan tautan sebelumnya, dan tercatat di audit (`PIN_RESET_LINK`) tanpa isi tautannya. Akun admin dan pemilik, serta pegawai yang punya email, tetap lewat Lupa PIN. Semua tautan atur ulang PIN mati saat PIN, email, peran, cabang, atau status akunnya berubah, dan tautan dari admin atau pemilik juga mati saat pembuatnya dinonaktifkan atau turun peran.
- Lupa PIN paling cepat 2 menit sekali per akun, dan satu jam sekali setelah 5 kali dalam sehari. Permintaan baru tidak mematikan tautan sebelumnya. Akunnya dicari setelah jawaban terkirim.
- Email disimpan huruf kecil, dan satu email hanya untuk satu akun. Mencoba email milik akun lain di Profil dihitung sebagai percobaan gagal.
- Struk digital, struk kertas, dan struk refund menampilkan nama lengkap petugas, tidak pernah username-nya. Pilihan toko untuk menyembunyikan nama kasir berlaku untuk ketiganya.
- Username tidak membedakan huruf besar dan kecil di mana pun diketik, termasuk di batas percobaan, dan disimpan huruf kecil. Username baru tidak boleh berisi spasi.
- Akun yang dinonaktifkan atau dihapus langsung ditolak di semua endpoint, termasuk sesi yang sedang berjalan.
- Peran dan cabang selalu dibaca dari data akun sekarang. Mengubah peran, cabang, atau status akun mengakhiri semua sesinya, juga lewat `scripts/create_admin.py --promote`, yang sekaligus meminta 2FA dipasang ulang dan mengosongkan email kalau `--email` tidak diisi.
- Sesi berlaku 7 hari dan tidak bisa diperpanjang. Sesi terikat ke akunnya, bukan ke username, jadi username yang dipakai lagi tidak mewarisi sesi lama. Keluar mengakhiri sesi itu di server dan di semua tab browsernya. Kalau server tidak mengakhirinya, layar mengatakan akunnya masih terbuka dan orangnya bisa mencoba lagi. Data akun sebelumnya selalu dihapus dari tab sebelum akun baru masuk. Lembar hitung stok menunggu di tab kalau sesinya habis, dan hanya terbuka lagi untuk orang yang sama.
- Riwayat masuk di Profil memisahkan yang masuk dari yang gagal, masing-masing 5 terakhir. PIN benar yang tidak diikuti kode 2FA tampil di antara yang masuk, dengan saran mengganti PIN.
- Ganti PIN, atur ulang PIN, serta menyalakan dan mematikan 2FA mengeluarkan semua perangkat lain. Sesi baru hanya berlaku untuk PIN yang diperiksa saat ia dibuat, juga kalau PIN-nya diganti di saat yang sama. Perubahan dengan PIN lama ditolak kalau PIN, peran, cabang, atau status akunnya berubah sebelum perubahan itu tersimpan. Mengganti PIN atau email meminta PIN sekarang (dan kode kalau 2FA aktif), dan alamat email lama mendapat pemberitahuan.
- Kunci 2FA, kode cadangan, dan PIN tidak pernah ditulis ke log atau disimpan di browser. Kode TOTP hanya bisa dipakai sekali.
- Log server staging dan produksi tidak memuat tautan undangan dan atur ulang PIN, kode struk digital, alamat dan isi email, nilai dari database (juga di pesan galatnya), atau isi pengaturan rahasia. Jawaban ke luar tidak menjelaskan kenapa server gagal.
- `register-admin` hanya ada saat pengembangan dan selama tabel pengguna kosong. Di server, admin dibuat lewat `scripts/create_admin.py`. Batch ML hanya bisa dipicu admin.
- **IP browser:** backend hanya memercayai IP yang dikirim server Next bersama `PROXY_SHARED_SECRET` (minimal 32 karakter, sama di Railway dan Vercel). Tanpa itu backend tetap menyala, tetapi batas per IP dibagi semua pengguna dan log mencatat CRITICAL. `X-Forwarded-For` dari pihak lain diabaikan.
- **Risiko yang diterima:**
  - Orang yang tahu sebuah username bisa menguncinya sampai 24 jam di perangkat yang belum pernah dipakai masuk. Perangkat yang dikenal, sesi yang terbuka, dan persetujuan di kasir tetap jalan.
  - PIN 4 angka kasir dan manajer stok masih bisa ditebak pelan-pelan, paling banyak 30 tebakan per hari dari luar.
  - Kalau frontend dijalankan tanpa platform atau reverse proxy yang menimpa `x-forwarded-for` dan `x-real-ip`, IP browser bisa dipalsukan. Program lain di mesin backend yang sama juga bisa memalsukannya. Jangan set `FORWARDED_ALLOW_IPS=*`.

### 4.13 Angka Beranda dan Laporan

- Semua batas hari memakai WIB. Angka dalam satu halaman diambil dari satu potret, jadi total, rincian cabang, dan grafik selalu cocok. Transaksi sesudah waktu potret tidak dihitung.
- **Omzet** adalah penjualan dikurangi refund di hari yang sama. Jumlah transaksi tidak berkurang karena refund, dan refund mengurangi metode bayar penjualan asalnya. Semua laporan membacanya dari `backend/domains/sales/ledger.py`.
- **"Biasa"** adalah median omzet pada hari yang sama di 4 minggu sebelumnya, untuk hari ini sampai jam dan menit yang sama. Kalau kurang dari 4 hari pembanding punya transaksi, nilainya kosong, bukan 0.
- **Pembanding Laporan** adalah periode sebelumnya yang sejenis, pada posisi kalender dan jam yang sama. Contoh: 1–18 Des sampai 14.30 dibandingkan dengan 1–18 Nov sampai 14.30. Kalau tanggalnya tidak ada di bulan pembanding, dipakai hari terakhir bulan itu, sehari penuh. Minggu dimulai Senin.
- Aturan pembanding ditulis di backend (`sales_windows`) dan frontend (`periodWindows`), dan keduanya dicek sama lewat `period-windows.json`.
- Beranda hanya menghitung cabang aktif. Laporan menghitung semua cabang yang berjualan, dan cabang nonaktif ditandai.
- **Selisih kas** di Beranda adalah jumlah selisih mutlak shift yang ditutup hari ini, jadi kurang dan lebih tidak saling menghapus.
- **Omzet rendah:** hari ini di bawah 85% dari biasa, dan biasanya minimal Rp 50.000. **Sepi transaksi:** cabang sedang buka dan tidak ada transaksi selama 60 menit atau lebih (usulan).
- "N hari" di unduhan berarti N tanggal termasuk hari ini, bukan periode kalender.
- Satu unduhan laporan paling banyak 50.000 baris Excel atau 100.000 baris CSV, dan hanya satu berkas dibuat dalam satu waktu untuk seluruh server. Satu akun hanya bisa meminta satu unduhan dalam satu waktu. Teks yang diketik orang tidak pernah menjadi rumus di Excel, baik di laporan maupun di unduhan lain; di CSV, titik koma di dalam teks ditulis sebagai koma.
- Laba kotor tidak ditampilkan sampai laporannya dibuat (K-02), dan hanya dihitung dari baris penjualan yang menyimpan harga modalnya sendiri.

### 4.14 Demo

- Demo di internet punya tombol masuk sebagai pemilik, kasir, dan manajer stok tanpa mengetik PIN. Peran admin tidak dibuka.
- Tombol itu dan pengembalian data hanya jalan di lingkungan demo, yang databasenya terpisah dari toko.
- Akun demo tidak bisa mengubah akun siapa pun: data diri, PIN, email, 2FA, undangan, dan pengguna lain. Yang terlihat olehnya hanya sesama akun demo, tanpa undangan dan tanpa riwayat masuk. Di semua layar, orang di luar data contoh, seperti admin asli, tampil tanpa nama.
- PIN atasan demo tidak pernah terkunci, karena PIN-nya memang terbuka. Akun demo hanya bisa memakai PIN atasan demo.
- Di database demo tidak ada WhatsApp yang dikirim otomatis, siapa pun yang membuat atau menggeser pesanannya, walau token Fonnte terpasang. Token sungguhan diuji di database yang bukan demo. Nomor HP yang diketik di akun demo tidak disimpan, jadi tombol Kabari membuka WhatsApp tanpa nomor tujuan. Layar kasir menulis bahwa pengunjung lain bisa melihat nama pelanggannya.
- Data demo kembali ke contoh awal setiap malam, dengan tanggal yang mengikuti hari itu. Semua isinya dihapus, kecuali akun admin, daftar sesi yang sudah keluar, dan data latih AI.
- Database demo ditandai sekali, saat masih kosong. Tanpa tanda itu, tombol masuk dan pengembalian data menolak jalan.
- Isinya toko fiktif dengan 3 cabang dan riwayat 60 hari, tanpa nomor HP. PIN akun demo ditampilkan, karena dipakai untuk mencoba persetujuan atasan.
- Kalau server sedang bangun dari tidur, halaman masuk mengatakannya.

### 4.15 Pengaturan toko

- Satu pengaturan berlaku untuk semua cabang. Semua peran membacanya untuk struk, tetapi hanya admin dan pemilik yang mengubahnya. Setiap perubahan masuk log audit.
- Kepala struk memakai nama di struk (paling panjang 24 huruf), lalu nama toko, lalu judul "Struk penjualan". Baris "dibuat dengan ritma" selalu tampil.
- Tanpa login, yang bisa dibaca hanya nama toko dan apakah ini demo, untuk layar masuk.

## 5. Arsitektur

| Bagian | Teknologi | Lokasi |
|---|---|---|
| Tampilan | Next.js, TypeScript, Tailwind, shadcn/ui, TanStack Query dan Table, Recharts, Motion | `frontend/` |
| API | Python 3.12, FastAPI, SQLAlchemy | `backend/domains/<domain>/` |
| Database | PostgreSQL, migrasi dengan Alembic | `backend/alembic/versions/` |
| Model AI | XGBoost | `backend/domains/intelligence/` |
| Batch AI | GitHub Actions terjadwal, file model di repo | `backend/scripts/ai_batch.py` |
| WhatsApp antrian | Fonnte (`FONNTE_TOKEN`) | Jalan; belum diuji dengan token sungguhan |

Alur permintaan: browser → proxy Next.js (`/api/backend/...`, memasang token dari cookie) → FastAPI → PostgreSQL.

| Domain | Tabel utama |
|---|---|
| `identity` | `users`, `user_invites`, `login_activities`, `password_resets`, `mirror_sessions` |
| `branches` | `branches` |
| `inventory` | `products`, `inventory`, `stock_movements` |
| `sales` | `transactions`, `transaction_items`, `refunds`, `refund_items`, `discount_approvals` |
| `finance` | `cash_sessions`, `petty_cash_transactions` |
| `services` | `service_price_tiers`, `service_off_branches`; layanannya sendiri baris `products` dengan `is_service` |
| `promos` | `promos`, `promo_targets`, `promo_branches` |
| `queue` | `queue_orders`, `queue_jobs`, `queue_events`, `queue_messages` |
| `settings` | `store_settings` |
| `reporting`, `notification` | `report_exports`, `notifications` |
| `observability` | `audit_events`, `etl_job_logs`, `dead_letter_queue` |
| `intelligence`, `dataset` | `ai_prediction_logs`, `ai_model_metrics`, `ml_feature_store`, `stores`, `sales_transactions` |

Daftar endpoint tidak ditulis di sini supaya tidak usang. Lihat `http://localhost:8000/docs` saat backend berjalan.

**Tampilan:** lihat [`DESIGN.md`](DESIGN.md).

## 6. Keputusan yang sudah diambil

| Keputusan | Alasan |
|---|---|
| Tetap di Python dan Next.js | Menulis ulang ke Rust ditunda sampai rencana ini selesai |
| `store_nbr` jadi kunci cabang, `branches` jadi master (17 Des 2026) | Sudah dipakai di token login, stok, dan hampir semua halaman. Memakai `branches.id` berarti mengubah sekitar 70 file dan memaksa semua pengguna login ulang |
| Sesi login berlaku 7 hari | Kasir tidak otomatis keluar saat bekerja offline |
| Notifikasi dicek berkala tiap 30 detik | WebSocket ditunda karena belum dibutuhkan |
| Staging di Railway, Vercel, dan Neon, tanpa Upstash (23 Des 2026, Railway menggantikan Render 29 Des 2026) | Render meminta kartu juga untuk paket gratisnya. Paket gratis Railway memilih lokasi server sendiri, jadi database diletakkan di dekatnya, bukan di Singapura. Redis hanya untuk batch AI, yang pindah ke GitHub Actions |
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
| Struk digital lewat QR dan tombol Kirim WA; cetak 58 mm lewat browser hanya pilihan (23 Des 2026) | Menggantikan keputusan 18 Des. Kasir memakai Android, dan printer Bluetooth murah umumnya tidak bisa dicetak lewat perintah cetak browser. Mengirim struk otomatis lewat Fonnte berisiko membuat nomor diblokir |
| Saran restok dua lapis: model Favorita untuk demo, data toko sendiri untuk toko (18 Des 2026) | Pola supermarket tidak mewakili toko fotokopi dan ATK |
| Undangan pegawai lewat tautan dan email Resend (18 Des 2026) | Pegawai toko terbiasa memakai WhatsApp, dan email tetap tersedia |
| Promo otomatis dengan model yang sama seperti situs Lisna (18 Des 2026) | InsightSphere jadi sumber utama promo, dan toko sudah memakai promo per cabang dan berjadwal |
| Pesanan online tetap diurus di situs; situs mengirim barang yang terjual ke InsightSphere (18 Des 2026) | Alur pesanan online di situs sudah lengkap, jadi tidak perlu dibangun ulang |
| Penjualan offline selalu diterima saat sinkron walau stok jadi minus, lalu ditandai (18 Des 2026) | Uangnya sudah diterima, jadi menolak penjualan justru membuat kas tidak cocok |
| WhatsApp antrian otomatis lewat Fonnte, saat pesanan dibuat dan saat selesai (18 Des 2026) | Rencana pemilik project. Jumlah pesan dibatasi untuk mengurangi risiko nomor diblokir |
| Batch AI di GitHub Actions, dan file model tetap di repo (23 Des 2026) | Menggantikan Cloudflare Containers dan R2. Repo ini publik, jadi gratis, dan kode Python dipakai apa adanya. Jadwalnya berhenti kalau repo 60 hari tanpa aktivitas |
| Repo acuan adalah `batakers/Insight-Sphere`; repo privat `batakers/InsightSphere` hanya referensi (18 Des 2026) | Repo privat itu versi lama dari Juni 2026 |
| Redesign seluruh UI/UX sebelum melanjutkan sisa Tahap 1 (18 Des 2026) | Keputusan pemilik project |
| Aplikasi memakai merek sendiri, bukan merek Lisna; palet lime, hitam arang, dan abu-abu muda (18 Des 2026) | Supaya aplikasinya bisa dijual ke toko lain dengan mereknya sendiri |
| Navigasi: sidebar kiri dan bar atas (19 Des 2026), menggantikan menu pil dan rel ikon (18 Des) | Mengikuti video referensi dashboard yang dipilih pemilik project |
| Sidebar desktop mulai lebar dengan nama menu dan bisa diciutkan dengan gerak Expanding; di HP dan tablet ada bar lima kelompok yang tiap tombolnya langsung membuka halaman (25 Des 2026) | Gerak dipilih pemilik project dari dua video referensinya. Riset NN/g dan Material: menu yang namanya terlihat lebih cepat ditemukan, dan tombol bar harus langsung menuju halaman. Tablet memakai bar yang sama di sisi kiri, sesuai panduan Android |
| Judul, jarak, dan arti kartu dibuat sama di semua halaman; kartu lime selalu angka utama, jadi Saran restok di Beranda menjadi kartu biasa (25 Des 2026) | Hasil ukur 13 halaman: judul kartu punya tiga ukuran, dan lime berarti Omzet di Laporan tetapi Saran restok di Beranda, sehingga artinya tidak bisa dipelajari |
| Huruf: Bricolage Grotesque untuk judul dan logo, Geist untuk teks UI dan angka (18 Des 2026) | Kepribadian Gen Z dibawa huruf judul, sedangkan data tetap jelas dan kolom angka rata |
| Nama merek: Ritma, dengan logo bergaya "odd staple" (18 Des 2026) | InsightSphere, Laci, Rapi, Beres, Inventra, Tilla, Nera, dan Tara sudah dipakai produk lain. Ritma pendek, tidak norak, dan tidak mengikat produk ke satu jenis toko. |
| Logo "Ayunan" menggantikan "batang menyala", dan huruf logo digambar sendiri (20 Des 2026) | Audit logo lama: batang grafiknya sama dengan ikon Laporan dan logo analitik lain, hurufnya sama dengan judul halaman, dan makna "menyala" hilang di struk satu warna |
| Aturan angka dan grafik dashboard dari audit skill dashboard-design (20 Des 2026), lihat DESIGN bagian 9 | Audit menemukan Bekasi Timur merah 58% karena hari yang baru setengah jalan dibandingkan dengan omzet sehari penuh, batang tertinggi di grafik per jam terpotong sama tinggi, dan semua nama hari memakai kalender 2025 |
| Larangan lime di `colors.ts` serta larangan `font-extrabold` dan `font-mono` di aturan ESLint dicabut di R1, dan test `hardcode-*` yang terkait disesuaikan (20 Des 2026) | Keputusan pemilik project. Desain Ritma memakai lime sebagai aksen, Bricolage 800 untuk judul, dan Geist Mono untuk kode. Larangan lain tetap berlaku |
| Penjelasan AI dan MLOps tidak tampil di menu sampai dibangun ulang di Tahap 6 (23 Des 2026) | Keputusan pemilik project, menggantikan keputusan 20 Des bahwa halaman mockup tetap tampil. Prediksi Stok diganti Saran restok |
| Model demo dilatih ulang (23 Des 2026) | Model lama belajar menebak rata-rata masa lalu, bukan masa depan, dan kalah dari rata-rata 4 minggu. Model baru menang di semua jangka: 7 hari meleset 8,8% banding 10,7% di 54 toko |
| Folder `Design System/` dihapus; acuan tampilan adalah file token di `frontend/src/app/lib/` (18 Des 2026) | Token itulah yang dipakai aplikasi, sedangkan sebagian isi folder itu sudah tidak cocok dengan tampilan |
| Dokumen dipisah: SPEC (tujuan dan aturan), TASKS (tugas kecil bernomor), DESIGN (tampilan); laporan kerja hanya di PR (22 Des 2026) | SPEC sudah 21.000 kata dan lebih dari setengahnya laporan kerja, jadi tugas berikutnya sulit dicari |
| Izin sekali per tahap: setelah rencana satu tahap disetujui, commit, push, PR, dan merge setelah CI lulus berjalan tanpa bertanya lagi (22 Des 2026) | Menunggu izin per PR memperlambat pekerjaan. Tetap berhenti untuk penghapusan data, hak akses, uang, dan keputusan baru |
| Satu halaman dikerjakan tuntas bersama backend-nya, menggantikan "semua frontend dulu" (22 Des 2026) | Halaman yang menunggu backend harus dibuka dan diuji dua kali |
| Demo portofolio didahulukan, dan staging tetap di Tahap 5 (23 Des 2026) | Jualan offline, sambungan situs Lisna, dan data asli toko menyusul setelah demo jadi |
| Refund mengurangi omzet di hari refund (23 Des 2026) | Laporan yang sudah lewat tidak berubah, dan angkanya cocok dengan uang yang keluar dari laci hari itu |
| Kasir me-refund penjualan kasir lain di cabangnya lewat nomor struk; tanpa struk tidak bisa refund (23 Des 2026) | Pembeli bisa datang saat kasirnya sudah berganti, tanpa membuka semua transaksi cabang ke kasir |
| Harga sama di semua cabang, dan harga layanan bertingkat menurut jumlah (23 Des 2026) | Sama dengan model di situs Lisna. Beda harga sementara bisa lewat promo per cabang |
| Toko mulai dari satu cabang (23 Des 2026) | Angkanya dicocokkan sekitar 2 minggu dengan cara lama sebelum cabang lain ikut |
| Semua layanan berharga tetap, dan hanya admin dan pemilik yang mengatur harganya (23 Des 2026) | Harga yang diketik kasir bisa lebih rendah dari uang yang diterima. Daftar harga situs Lisna juga tetap |
| Layar antrian untuk pelanggan ditunda ke Tahap 7 (23 Des 2026) | Pelanggan sudah dikabari lewat WhatsApp |
| Komponen buatan sendiri diganti shadcn/ui, Recharts, Motion, dan TanStack Table, dengan tampilan tetap Ritma (24 Des 2026) | Keputusan pemilik project. Library yang umum lebih mudah dirawat, dan gerak halaman yang sudah lama direncanakan akhirnya dibuat |
| Riwayat dan Pergerakan stok tetap urut dari yang terbaru (24 Des 2026) | Keduanya dimuat per halaman dari server, jadi mengurutkan di browser hanya mengurutkan halaman itu |

## 7. Urutan kerja

Daftar tugas ada di [`TASKS.md`](TASKS.md). Satu tahap dikerjakan setelah tahap sebelumnya selesai.

| Tahap | Isi | Selesai kalau (langkah di bagian 1) | Status |
|---|---|---|---|
| 0 | Fondasi | Repo siap dikerjakan | Selesai |
| 1 | Kasir benar | Buka shift → jual dengan diskon → struk → tutup shift, selisih Rp 0 | Selesai |
| 1R | Redesign Ritma (R1–R9) | Tampilan baru terpasang di halaman yang sudah tersambung | Selesai |
| 2 | Halaman operasional tersambung | Langkah 1, 2, 3, 4, 6, dan 8 | Selesai |
| 3 | Refund dan stok lanjutan | Langkah 5 dan 7, selisih kas tetap Rp 0 | Selesai |
| 4 | Layanan, antrian, dan promo | Langkah 9 | Selesai |
| 5 | Rapikan repo dan staging | Langkah 1–9 di staging | Berjalan |
| 6 | Saran restok dan AI | Langkah 10 | Selesai |
| 7 | Siap dipakai toko | Diputuskan saat persiapan toko | |
| 8 | Komponen shadcn/ui dan gerak | Semua layar memakai komponen baru dan sudah dilihat pemilik | Selesai |
| 9 | Sisa komponen buatan sendiri ke shadcn/ui | Tidak ada lagi kotak pesan, isian, baris daftar, atau jendela "Yakin?" yang ditulis sendiri di halaman | Selesai |

## 8. Cara membuktikan pekerjaan selesai

1. Test untuk perilaku barunya ditulis dan lulus.
2. Semua perintah di bagian "Test dan lint" README lulus.
3. Fiturnya dicoba di aplikasi yang berjalan, dan barisnya dicek di database.
4. Tabel status di bagian 3 dan centang di `TASKS.md` diperbarui.

Test yang hanya memeriksa isi dokumen atau teks kode tidak cukup sebagai bukti.

## 9. Yang masih perlu diputuskan

| Pertanyaan | Dibutuhkan sebelum | Usulan |
|---|---|---|
| Hosting apa yang dipakai saat toko memakai aplikasi? Paket gratis Railway tertidur kalau tidak dipakai, dan berhenti kalau jatah bulanannya habis. | Tahap 7 | Layanan yang sama dengan paket berbayar, terpisah dari demo, dan dicadangkan setiap hari |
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

## Lampiran — Cek username kembar sebelum revisi `e0f1a2b3c4d5`

Revisi Alembic `e0f1a2b3c4d5` menyimpan username dengan huruf kecil dan membuat indeks unik `lower(username)`. Kalau ada dua akun yang username-nya hanya beda huruf besar atau spasi di ujung, migrasi berhenti tanpa mengubah apa pun. Query ini hanya membaca:

```sql
-- Username yang dipakai lebih dari satu akun bila huruf besar dan spasi di ujung diabaikan.
SELECT lower(btrim(username)) AS username_sama, array_agg(username) AS akun
FROM users
GROUP BY 1
HAVING count(*) > 1;
```

Kalau hasilnya tidak kosong, ganti username salah satu akun di tiap baris lewat SQL, lalu ulangi migrasi.
