# TASKS — Daftar tugas Ritma (InsightSphere)

Apa yang sedang dan akan dikerjakan. Aturan bisnis ada di [`SPEC.md`](SPEC.md), aturan tampilan di [`DESIGN.md`](DESIGN.md), dan cara bekerja di [`CLAUDE.md`](CLAUDE.md).

**Cara memakai:**

- Satu tugas paling panjang dua baris. Laporan kerja, hasil uji, dan tangkapan layar masuk ke PR, tidak ke sini.
- Tugas dikerjakan urut dari atas. Centang di PR yang sama dengan kodenya, lalu tulis nomor PR-nya.
- Satu PR berisi satu bagian yang bisa dicoba sendiri: tampilan dan backend-nya sekaligus.
- **(izin)** berarti menyangkut penghapusan data, hak akses, atau uang. Tugas ini boleh jalan kalau rencana tahapnya sudah disetujui; kalau isinya berubah dari yang tertulis, tanya pemilik dulu.

## Sekarang

Tahap 4 selesai pada 23 Desember 2026, dan langkah 9 sudah dicoba di laptop dengan selisih kas Rp 0. Tahap 5 selesai kecuali T5-12: staging online sejak 29 Desember 2026, dan langkah 1–9 dicoba di sana pada 2 Januari 2027 dengan selisih kas Rp 0. WhatsApp otomatis di langkah 9 belum terbukti, karena database demo tidak mengirim pesan (SPEC 4.14). Tahap 6 selesai pada 2 Januari 2027. Tahap 8 dan 9 selesai pada 24 Desember 2026, dan Tahap 10 pada 25 Desember 2026. Tahap 11 selesai pada 25 Desember 2026 kecuali T11-07, yang ditunda pemilik. Tahap 12, 13, dan 14 (keamanan) selesai pada 29 Desember 2026. Tahap 7 menunggu persetujuan rencananya.

## Tahap 2 — Halaman operasional tersambung

Sisa Tahap 1 (shift) ikut di bagian C, karena halaman Shift & kas baru benar setelah penjualan terhubung ke shift.

### A. Pergerakan Stok

- [x] **T2-01** API catat stok: server yang menentukan tambah atau kurang sesuai SPEC 4.6, dan nama pencatat diambil dari akun yang login. ([PR 33](https://github.com/batakers/Insight-Sphere/pull/33))
- [x] **T2-02** **(izin)** Hanya admin, pemilik, dan manajer stok (cabangnya sendiri) yang boleh mencatat stok. ([PR 33](https://github.com/batakers/Insight-Sphere/pull/33))
- [x] **T2-03** API daftar pergerakan: per hari, cabang, jenis, dan sumber (staf atau kasir), dengan sisa stok setelah tiap catatan. ([PR 33](https://github.com/batakers/Insight-Sphere/pull/33))
- [x] **T2-04** Halaman Pergerakan Stok dalam desain Ritma, dengan panel "Catat pergerakan" untuk Masuk, Pemakaian, dan Rusak. ([PR 33](https://github.com/batakers/Insight-Sphere/pull/33))
- [x] **T2-05** Pergerakan terakhir tampil di panel barang Inventaris. ([PR 33](https://github.com/batakers/Insight-Sphere/pull/33))

### B. Barang

- [x] **T2-06** API tambah barang menyimpan stok awal per cabang sebagai catatan masuk, dan harga modal diisi pengguna (bukan 80% harga jual). ([PR 34](https://github.com/batakers/Insight-Sphere/pull/34))
- [x] **T2-07** **(izin)** Manajer stok boleh menambah dan mengubah barang (skenario langkah 2). Sekarang hanya admin dan pemilik. ([PR 34](https://github.com/batakers/Insight-Sphere/pull/34))
- [x] **T2-08** Panel Barang baru dan Ubah barang di Inventaris. Aksi Ctrl K "Tambah produk baru" membuka panel itu. ([PR 34](https://github.com/batakers/Insight-Sphere/pull/34))
- [x] **T2-09** **(izin)** Harga modal dan supplier tidak lagi dikirim ke kasir lewat `GET /inventory/products`. ([PR 34](https://github.com/batakers/Insight-Sphere/pull/34))

### C. Shift dan kas

- [x] **T2-10** **(izin)** Kasir wajib membuka shift sebelum berjualan, dan setiap penjualan tersimpan dengan `cash_session_id`. ([PR 35](https://github.com/batakers/Insight-Sphere/pull/35))
- [x] **T2-11** **(izin)** Saldo seharusnya ikut menghitung pemasukan kas kecil (SPEC 4.3). Catatan wajib diisi kalau ada selisih. ([PR 35](https://github.com/batakers/Insight-Sphere/pull/35))
- [x] **T2-12** Layar Buka shift dan Tutup shift dengan hitung buta, dan chip shift di Kasir. ([PR 35](https://github.com/batakers/Insight-Sphere/pull/35))
- [x] **T2-13** API daftar shift: filter tanggal dan status, rincian penjualan tunai dan kas kecil per shift, dan daftar kas kecil. ([PR 35](https://github.com/batakers/Insight-Sphere/pull/35))
- [x] **T2-14** Shift & kas menampilkan rincian itu, formulir kas kecil, catatan selisih, dan "Tandai sudah dicek". ([PR 35](https://github.com/batakers/Insight-Sphere/pull/35))
- [x] **T2-15** **(izin)** Kasir membuka Shift & kas untuk shift miliknya saja. Sekarang API memberi kasir semua shift di cabangnya. ([PR 35](https://github.com/batakers/Insight-Sphere/pull/35))

### D. Riwayat Transaksi

- [x] **T2-16** API detail transaksi, dan rincian barang di panel Riwayat Transaksi. ([PR 36](https://github.com/batakers/Insight-Sphere/pull/36))
- [x] **T2-17** Uang diterima dan kembalian tersimpan, lalu struk bisa dicetak ulang dari Riwayat Transaksi. ([PR 36](https://github.com/batakers/Insight-Sphere/pull/36))
- [x] **T2-18** Jumlah total dan filter (cabang, metode, nomor) dihitung di server. ([PR 36](https://github.com/batakers/Insight-Sphere/pull/36))
- [x] **T2-19** Server menolak metode bayar selain Tunai dan QRIS. Sekarang teks apa pun diterima. ([PR 36](https://github.com/batakers/Insight-Sphere/pull/36))

### E. Pengguna

- [x] **T2-20** API undangan mengembalikan tautannya, dan email tetap dikirim kalau ada. ([PR 37](https://github.com/batakers/Insight-Sphere/pull/37))
- [x] **T2-21** Tab Undangan, tombol Undang pegawai, dan panel undangan dengan tautan yang bisa disalin atau dibuka di WhatsApp. ([PR 37](https://github.com/batakers/Insight-Sphere/pull/37))
- [x] **T2-22** Kolom Terakhir masuk dan tanda akun terkunci. ([PR 37](https://github.com/batakers/Insight-Sphere/pull/37))
- [x] **T2-23** **(izin)** Admin dan pemilik bisa mengatur ulang PIN pegawai yang tidak punya email. ([PR 37](https://github.com/batakers/Insight-Sphere/pull/37))

### F. Cabang

- [x] **T2-24** Halaman Cabang: nomor terkunci saat diubah, toko acuan AI bisa dipilih, dan riwayat perubahan. ([PR 38](https://github.com/batakers/Insight-Sphere/pull/38))
- [x] **T2-25** Pilihan cabang di sidebar berfungsi untuk admin dan pemilik, juga di Kasir. ([PR 38](https://github.com/batakers/Insight-Sphere/pull/38))

### G. Penutup tahap

- [x] **T2-26** Langkah 1, 2, 3, 4, 6, dan 8 di skenario SPEC bagian 1 dicoba berurutan, dan selisih kasnya Rp 0. ([PR 39](https://github.com/batakers/Insight-Sphere/pull/39))
- [x] **T2-27** Semua layar Tahap 1 dan 2 dilihat pemilik di HP sungguhan.
- [x] **T2-28** Temuan T2-27: menu HP jadi sidebar geser, Pengaturan memakai gaya Ritma, dan tiga halaman AI disembunyikan dari menu. ([PR 41](https://github.com/batakers/Insight-Sphere/pull/41))

**Selesai kalau:** langkah 1, 2, 3, 4, 6, dan 8 berjalan. Buka shift → jual dengan diskon → cetak struk → tutup shift menghasilkan selisih Rp 0.

## Tahap 3 — Refund dan stok lanjutan

- [x] **T3-01** **(izin)** Refund sesuai SPEC 4.4, termasuk stok, hitungan kas shift, dan omzet di Beranda dan Laporan. (PR 43 dan 44)
- [x] **T3-02** Tab, tanda, dan panel refund di Riwayat Transaksi, dan kasir memulai refund lewat nomor struk. ([PR 43](https://github.com/batakers/Insight-Sphere/pull/43))
- [x] **T3-03** Stock opname dengan lembar hitung di Inventaris dan Pergerakan Stok. ([PR 45](https://github.com/batakers/Insight-Sphere/pull/45))
- [x] **T3-04** Transfer antar cabang, dengan pratinjau stok kedua cabang sebelum disimpan. ([PR 46](https://github.com/batakers/Insight-Sphere/pull/46))
- [x] **T3-05** Impor produk dari Excel. Baris yang gagal masuk `dead_letter_queue`. ([PR 48](https://github.com/batakers/Insight-Sphere/pull/48))
- [x] **T3-06** Ekspor daftar barang dari Inventaris. ([PR 49](https://github.com/batakers/Insight-Sphere/pull/49))
- [x] **T3-07** Harga modal tersimpan di setiap baris penjualan. ([PR 43](https://github.com/batakers/Insight-Sphere/pull/43))
- [x] **T3-08** Kolom barcode di barang, form, impor, dan scan di Kasir. ([PR 47](https://github.com/batakers/Insight-Sphere/pull/47), [PR 48](https://github.com/batakers/Insight-Sphere/pull/48))
- [x] **T3-09** **(izin)** Kasir tidak lagi menerima nilai stok (harga modal) dari `GET /inventory/stock/summary`. ([PR 49](https://github.com/batakers/Insight-Sphere/pull/49))

**Selesai kalau:** langkah 5 dan 7 berjalan, dan selisih kas tetap Rp 0 setelah refund tunai.

## Tahap 4 — Layanan, antrian, dan promo

- [x] **T4-07** Pengaturan toko dan struk, dikerjakan paling awal: tabel, API, dan tampilannya. Nama toko lalu tampil di struk dan layar masuk. ([PR 50](https://github.com/batakers/Insight-Sphere/pull/50))
- [x] **T4-01** Layanan sebagai produk tanpa stok dengan satuan dan harga bertingkat, mengikuti daftar harga situs Lisna. Termasuk tab Layanan di Kasir dan Inventaris. ([PR 51](https://github.com/batakers/Insight-Sphere/pull/51), [PR 52](https://github.com/batakers/Insight-Sphere/pull/52))
- [x] **T4-02** Antrian pekerjaan: dibayar di depan, lalu menunggu → dikerjakan → selesai → diambil. ([PR 54](https://github.com/batakers/Insight-Sphere/pull/54))
- [x] **T4-03** Antrian di layar lain: chip di Kasir, "Lewat janji" di Beranda, tanda dan linimasa di Riwayat Transaksi. ([PR 55](https://github.com/batakers/Insight-Sphere/pull/55))
- [x] **T4-04** WhatsApp otomatis lewat Fonnte saat pesanan dibuat dan saat selesai, dengan tombol kirim manual. Tanpa token, pesan hanya dicatat. ([PR 57](https://github.com/batakers/Insight-Sphere/pull/57))
- [x] **T4-05** Promo otomatis per produk, kategori, atau layanan, per cabang, dan berjadwal. Kasir menampilkan baris promo. ([PR 53](https://github.com/batakers/Insight-Sphere/pull/53))
- [x] **T4-06** Porsi layanan dan barang di Laporan. ([PR 52](https://github.com/batakers/Insight-Sphere/pull/52))
- [x] **T4-08** Struk digital: halaman publik dengan kode acak, QR di layar sukses, dan tombol Kirim WA. ([PR 56](https://github.com/batakers/Insight-Sphere/pull/56))
- [x] **T4-09** Nomor HP pelanggan antrian terhapus setelah 30 hari. ([PR 55](https://github.com/batakers/Insight-Sphere/pull/55))

**Selesai kalau:** langkah 9 berjalan.

## Tahap 5 — Rapikan repo dan staging

- [x] **T5-01** **(izin)** Hapus file sisa: `backend/test_data.json` (berisi token login lama), `frontend/app/page_old.tsx`, `insightsphere_kasir_v2.html`, `backend/domains/intelligence/artifacts_backup_20260418_214004/`.
- [x] **T5-02** Hapus skrip migrasi lama di `backend/scripts/`: `alter_db.py`, `migrate_*.py`, `init_db_*.py`.
- [x] **T5-03** **(izin)** Hapus kolom lama `transactions.branch_id` dan `cash_sessions.store_id`.
- [x] **T5-04** Bersihkan `docker-compose.yml` dari folder yang tidak ada (`mlops`, `SuperMarket Analysis.csv`).
- [x] **T5-06** Hapus komponen yang tidak dipakai: `PageHeader`, `KPICards`, `FilterBar`, `Breadcrumbs`, `LowStockAlert`, `UserProfilePage`, `ExportShareModal`, `ServicePanel`, `JobQueuePanel`, dan modal lama yang sudah diganti.
- [x] **T5-07** Data contoh dan akun demo dibuat dengan satu perintah, dan kembali ke awal setiap malam lewat GitHub Actions.
- [x] **T5-09** Staging online, mengikuti "Deploy staging" di README.
- [x] **T5-10** Pemilik memeriksa daftar admin di database staging. Celah pembuatan admin sudah ditutup 21 Des, tetapi akun lama tidak terhapus otomatis.
- [x] **T5-11** Tombol masuk demo per peran dan pesan saat server sedang bangun (SPEC 4.14).
- [ ] **T5-12** Scan barcode lewat kamera HP di Kasir. Kodenya selesai; tinggal dicoba dengan HP di staging karena butuh https.
- [x] **T5-13** Hapus variabel backend dari Vercel (`DATABASE_URL`, `SECRET_KEY`, `SMTP_*`, dan lainnya); tampilan tidak memakainya.

**Selesai kalau:** langkah 1–9 berjalan di staging.

## Tahap 6 — Saran restok dan AI

- [x] **T6-01** Saran restok sederhana dari penjualan toko sendiri (rumus di SPEC 4.7, dengan isian "isi per dus"), menggantikan halaman Prediksi Stok. Kartunya tampil di Beranda dan Inventaris.
- [x] **T6-02** Batch AI demo berjalan tiap malam di GitHub Actions, dan prediksi di staging terisi.
- [x] **T6-03** Tampilan prediksi menyebutkan bahwa model demo memakai data supermarket publik.
- [x] **T6-04** Penjelasan AI memakai data asli, dan nama faktor model ditulis sebagai kalimat biasa.
- [x] **T6-05** MLOps menampilkan status pelatihan yang sebenarnya. Backend menyimpan nama metrik huruf besar, halaman mencari huruf kecil.
- [x] **T6-07** Pembanding akurasi (WAPE) di MLOps, misalnya model sebelumnya (usulan).
- [x] **T6-08** Saran restok, Penjelasan AI, dan MLOps kembali tampil di menu dan pencarian Ctrl K.

**Selesai kalau:** langkah 10 berjalan.

## Tahap 7 — Siap dipakai toko

- [ ] **T7-01** Kasir bisa berjualan saat offline lalu tersinkron otomatis, sesuai pengecualian stok minus di SPEC 4.2 dan masuk ke shift saat penjualan terjadi (sekarang ke shift yang sedang buka).
- [ ] **T7-02** Situs Lisna membaca produk, harga, promo, dan stok dari InsightSphere.
- [ ] **T7-03** Situs Lisna mengirim penjualan online yang sudah dibayar ke InsightSphere.
- [ ] **T7-04** Email sungguhan (undangan, Lupa PIN) lewat Resend setelah domain toko diverifikasi. Sekarang di lokal hanya dicatat di log.
- [ ] **T7-05** Data produk dan layanan asli toko dimasukkan.
- [ ] **T7-06** Hosting untuk toko diputuskan dan disiapkan (SPEC bagian 9).
- [ ] **T7-07** Nama dan logo Ritma dicek di PDKI, dan domainnya dicek.
- [ ] **T7-08** Model dilatih ulang dari data toko setelah sekitar 6 bulan berjualan.
- [ ] **T7-09** Satu cabang memakai aplikasi sekitar 2 minggu bersamaan dengan cara lama, lalu angkanya dicocokkan.
- [ ] **T7-10** Layar antrian untuk pelanggan di toko: nomor dan statusnya saja, tanpa nama.

## Tahap 8 — Komponen shadcn/ui dan gerak

Komponen buatan sendiri diganti shadcn/ui, Recharts, Motion, dan TanStack Table. Tampilan tetap Ritma; perilaku, uang, hak akses, dan backend tidak berubah.

- [x] **T8-01** Komponen dasar dan gerak halaman, dengan contoh di Laporan dan Promo. Pemilik menilai contohnya sebelum T8-02.
- [x] **T8-02** Sidebar, header, menu, notifikasi, dan pergantian halaman.
- [x] **T8-03** Beranda, Penjelasan AI, dan MLOps.
- [x] **T8-04** Inventaris, Pergerakan stok, Opname, Impor, Saran restok, dan Layanan.
- [x] **T8-05** Kasir, buka dan tutup shift, dan Antrian.
- [x] **T8-06** Riwayat, refund, dan Shift & kas.
- [x] **T8-07** Pengguna, Cabang, Pengaturan, Profil, halaman masuk, dan struk digital.
- [x] **T8-08** Komponen dan token lama dihapus.

**Selesai kalau:** semua layar memakai komponen di `src/app/components/ui/`, dan pemilik sudah melihatnya.

## Tahap 9 — Sisa komponen buatan sendiri ke shadcn/ui

Susunan yang masih buatan sendiri diganti shadcn/ui. Warna, ukuran, uang, hak akses, dan backend tidak berubah. Tetap seperti sekarang: sidebar, kolom PIN, pemilih tanggal, dan pindah halaman daftar.

- [x] **T9-01** Contoh di Promo: `Alert`, `Empty`, `Field`, `Item`, dan `AlertDialog`. Pemilik menilai contohnya sebelum T9-02.
- [x] **T9-02** Pesan dan daftar kosong di semua halaman.
- [x] **T9-03** Semua formulir.
- [x] **T9-04** Semua baris daftar.
- [x] **T9-05** Pencarian Ctrl+K, pemilih barang, dan pemilih sasaran promo memakai `Command`.
- [x] **T9-06** "Yakin?" dan tooltip di halaman lain, lalu kode lama dihapus.

**Selesai kalau:** tidak ada lagi kotak pesan, isian, baris daftar, atau jendela "Yakin?" yang ditulis sendiri di halaman.

## Tahap 10 — Menu navigasi

Bentuk dan gerak menu mengikuti dua video referensi pemilik; rencananya disetujui 25 Desember 2026. Isi menu, hak akses, uang, dan backend tidak berubah.

- [x] **T10-01** Sidebar desktop jadi deretan ikon yang melebar di atas halaman (Expanding).
- [x] **T10-02** Sidebar desktop mulai lebar dan pilihannya diingat; menu HP jadi bar bawah yang langsung membuka halaman, dengan halaman sekelompok sebagai tab di atas.
- [x] **T10-03** Tablet memakai lima kelompok yang sama di sisi kiri, dengan nama di bawah ikon, menggantikan menu geser.

**Selesai kalau:** semua halaman bisa dibuka dari menu di HP, tablet, dan desktop, dan tidak ada tombol yang tertutup bar bawah (Opname dan Saran restok dicek khusus).

## Tahap 11 — Tampilan seragam

Urutannya dari riset design system 25 Desember 2026. Pemilik menyetujui satu langkah setiap kali dan melihat contohnya dulu. Angka, hak akses, uang, dan backend tidak berubah.

- [x] **T11-01** Judul kartu 18 px di semua halaman. Beranda dan Laporan memakai satu kartu angka, jarak yang sama, dan lime hanya untuk angka utama.
- [x] **T11-02** Kartu ketepatan di MLOps memakai kartu angka yang sama.
- [x] **T11-03** Tabel dengan dua tinggi baris, judul kolom yang menempel, dan angka stok yang dekat dengan nama barang.
- [x] **T11-04** Satu kepala halaman untuk semua halaman: satu tombol arang, aksi lain di balik "…" di HP, dan jalan kembali di atas judul.
- [x] **T11-05** Keadaan layar yang sama: tombol menunggu dengan putaran, daftar kosong dengan satu tombol, dan pesan gagal yang menyebut langkah berikutnya.
- [x] **T11-06** Halaman `/katalog` berisi semua bentuk baku, hanya saat pengembangan.
- [ ] **T11-07** Uji ke lima orang: daftar tugas disiapkan, pemilik yang menjalankannya.

## Tahap 12 — Keamanan

Dari audit keamanan seluruh repo, 26 Desember 2026. Pemilik menyetujui rencananya beserta enam keputusannya di hari yang sama. Rincian tiap celah tidak ditulis di sini, karena repo ini publik.

- [x] **T12-01** Paket diperbarui ke versi yang aman, dan CI memeriksa kerentanan paket di setiap PR. ([PR 98](https://github.com/batakers/Insight-Sphere/pull/98))
- [x] **T12-02** Batas ukuran kiriman dan impor Excel. ([PR 99](https://github.com/batakers/Insight-Sphere/pull/99))
- [x] **T12-03** **(izin)** Perubahan peran, cabang, dan status akun langsung berlaku, dan keluar mengakhiri sesi di server. ([PR 100](https://github.com/batakers/Insight-Sphere/pull/100))
- [x] **T12-04** **(izin)** Aturan undangan, email akun, dan tautan atur ulang PIN. Email dan peran pemilik hanya bisa diubah admin. ([PR 101](https://github.com/batakers/Insight-Sphere/pull/101))
- [x] **T12-05** **(izin)** PIN admin dan pemilik 6 angka, 2FA wajib untuk admin, dan kunci akun yang makin lama. ([PR 102](https://github.com/batakers/Insight-Sphere/pull/102))
- [x] **T12-06** Akun demo hanya melihat akun demo. ([PR 103](https://github.com/batakers/Insight-Sphere/pull/103))
- [x] **T12-07** **(izin)** PIN persetujuan terpisah, siapa yang boleh menghitung laci, dan total shift yang disembunyikan sampai laci dihitung. ([PR 104](https://github.com/batakers/Insight-Sphere/pull/104), [PR 105](https://github.com/batakers/Insight-Sphere/pull/105))
- [x] **T12-08** Batas isian, unduhan Excel dan CSV, gambar, tautan, dan pesan WhatsApp. ([PR 106](https://github.com/batakers/Insight-Sphere/pull/106))
- [x] **T12-09** Log, pesan galat, dan konfigurasi server. ([PR 107](https://github.com/batakers/Insight-Sphere/pull/107))
- [x] **T12-10** Pemindaian ulang setelah semuanya selesai.
- [x] **T12-11** **(izin)** Percobaan masuk yang gagal terhapus otomatis setelah 90 hari. ([PR 108](https://github.com/batakers/Insight-Sphere/pull/108))

**Selesai kalau:** pemindaian ulang tidak menemukan celah tinggi atau sedang yang tersisa tanpa keputusan pemilik.

## Tahap 13 — Keamanan lanjutan

Dari pemindaian ulang, 27 Desember 2026. Pemilik menyetujui rencananya beserta sepuluh keputusannya pada 28 Desember. Rincian tiap celah tidak ditulis di sini, karena repo ini publik.

- [x] **T13-01** Berkas impor Excel dibaca proses terpisah dengan batas waktu dan memori. ([PR 109](https://github.com/batakers/Insight-Sphere/pull/109))
- [x] **T13-02** **(izin)** Aturan membuka kunci akun, PIN saat naik peran, dan PIN yang ditolak. ([PR 110](https://github.com/batakers/Insight-Sphere/pull/110))
- [x] **T13-03** **(izin)** Konfirmasi PIN untuk akun pemilik dan admin, tautan undangan, dan nama pegawai. ([PR 111](https://github.com/batakers/Insight-Sphere/pull/111))
- [x] **T13-04** Koneksi database dan permintaan yang datang bersamaan. ([PR 112](https://github.com/batakers/Insight-Sphere/pull/112))
- [x] **T13-05** **(izin)** Batas jumlah untuk daftar yang besar. ([PR 113](https://github.com/batakers/Insight-Sphere/pull/113))
- [x] **T13-06** Unduhan Excel dan CSV lewat satu jalur. ([PR 114](https://github.com/batakers/Insight-Sphere/pull/114))
- [x] **T13-07** **(izin)** Hitung laci, refund, dan angka yang disembunyikan sampai laci dihitung. ([PR 115](https://github.com/batakers/Insight-Sphere/pull/115))
- [x] **T13-08** Aturan pesan WhatsApp otomatis. ([PR 116](https://github.com/batakers/Insight-Sphere/pull/116))
- [x] **T13-09** **(izin)** Nama dan nomor HP di demo. ([PR 117](https://github.com/batakers/Insight-Sphere/pull/117))
- [x] **T13-10** Sesi di browser, struk kertas, dan riwayat masuk. ([PR 118](https://github.com/batakers/Insight-Sphere/pull/118))
- [x] **T13-11** Pemeriksaan sisa tempat dan pemindaian ulang.

**Selesai kalau:** sama dengan Tahap 12.

## Kecil, belum dijadwalkan

Diambil kalau halamannya sedang dikerjakan.

- [ ] **K-01** Email baru dikonfirmasi lewat tautan sebelum dipakai untuk Lupa PIN.
- [ ] **K-02** Laba kotor di Laporan, dari harga modal yang tersimpan di baris penjualan (T3-07).
- [ ] **K-03** Tab Laba rugi dan Barang rusak di Laporan: baru ada unduhannya, belum ada API untuk tampilan.
- [ ] **K-04** Batas hari di unduhan Laba rugi dan Barang rusak dipastikan WIB.
- [ ] **K-05** Profil: foto, waktu terakhir ganti PIN, dan "Persetujuan kamu hari ini". Ketiganya menunggu API.
- [ ] **K-06** Atur PIN baru menampilkan nama akun dan jam berakhir tautan. Menunggu API baca token.
- [ ] **K-07** Aplikasi authenticator menampilkan "Ritma", bukan "InsightSphere" (`APP_NAME` backend).
- [ ] **K-08** Mode Cermin bisa memilih cabang. Sekarang Inventaris kosong saat admin melihat sebagai manajer stok.
- [ ] **K-09** Status sinkron di sidebar ikut berubah saat server tidak tersambung.
- [ ] **K-10** Langkah "Undang kasir" di Beranda untuk toko baru. Menunggu jumlah pegawai di API.
- [ ] **K-11** Kasir yang belum membuka shift langsung diarahkan ke Buka shift setelah masuk (usulan).
- [ ] **K-12** Laporan punya data contoh di mode demo.
- [ ] **K-14** Cabang yang shift kasnya masih buka tidak bisa dinonaktifkan.
- [x] **K-15** Sidebar kasir dan manajer stok menampilkan nama cabang, bukan "Cabang 1".
- [ ] **K-16** Dua pesan galat backend masih memakai "Anda" (`finance/service.py`, `sales/service.py`).
- [x] **K-17** Username tidak membedakan huruf besar dan kecil, dan tidak boleh berisi spasi. ([PR 97](https://github.com/batakers/Insight-Sphere/pull/97))
- [x] **K-18** Barang baru bertanya dulu sebelum isiannya dibuang karena baris lain ditekan, seperti Opname. ([PR 97](https://github.com/batakers/Insight-Sphere/pull/97))
- [x] **K-19** Judul tab browser ikut bahasa Inggris. ([PR 97](https://github.com/batakers/Insight-Sphere/pull/97))

## Selesai

Rinciannya ada di PR masing-masing.

- **Tahap 0 — Fondasi:** dependency terkunci, CI, checkout memakai harga server, login wajib dan dibatasi per cabang, `branches` jadi master cabang.
- **Tahap 1 — Kasir benar (kecuali shift, lihat T2-10):** layar sukses dan struk 58 mm, waktu WIB dari server, fitur palsu disembunyikan, bayar Split dihapus, dan diskon dengan PIN atasan (PR 26 dan 28).
- **Tahap 1R — Redesign Ritma:** pedoman merek, desain semua halaman, dan penerapannya R1–R9: token, kerangka, layar masuk, Kasir, Beranda, Laporan, Inventaris, Profil, serta perbaikan keamanan (PR 15–25).
- **Tahap 2 sejauh ini:** Pengguna tanpa undangan (PR 27), Shift & kas untuk membaca (PR 29), Pengaturan tanpa tombol palsu (PR 30), Riwayat Transaksi (PR 31).

## Tahap 14 — Penutup keamanan

Dari pemindaian ketiga, 28 Desember 2026. Pemilik menyetujui rencananya beserta sembilan keputusannya di hari yang sama. Ini tahap keamanan terakhir sebelum staging. Rincian tiap celah tidak ditulis di sini, karena repo ini publik.

- [x] **T14-01** Giliran, batas waktu, dan pemeriksaan server. ([PR 120](https://github.com/batakers/Insight-Sphere/pull/120))
- [x] **T14-02** **(izin)** Impor barang, dan baris gagal yang terhapus otomatis setelah 30 hari. ([PR 121](https://github.com/batakers/Insight-Sphere/pull/121))
- [x] **T14-03** **(izin)** Batas barang, cabang, dan layanan. ([PR 122](https://github.com/batakers/Insight-Sphere/pull/122))
- [x] **T14-04** **(izin)** Batas riwayat refund, promo, opname, dan papan antrian. ([PR 123](https://github.com/batakers/Insight-Sphere/pull/123))
- [x] **T14-05** **(izin)** Hitung laci dan catatan perubahan barang. Rincian shift pemilik menampilkan hitungan pertama dan terakhir. ([PR 124](https://github.com/batakers/Insight-Sphere/pull/124))
- [x] **T14-06** **(izin)** PIN persetujuan, atur ulang PIN, dan email saat naik peran. ([PR 125](https://github.com/batakers/Insight-Sphere/pull/125))
- [x] **T14-07** **(izin)** WhatsApp di demo, dan tautan untuk pemilik dan admin. ([PR 126](https://github.com/batakers/Insight-Sphere/pull/126))
- [x] **T14-08** Log server dan data yang tertinggal di browser. ([PR 127](https://github.com/batakers/Insight-Sphere/pull/127))
- [x] **T14-09** Pemeriksaan sisa tempat, dan satu pemeriksaan penutup sebagai ganti pemindaian penuh. Temuan tinggi dan sedang diperbaiki; yang rendah dicatat. ([PR 128](https://github.com/batakers/Insight-Sphere/pull/128))

**Selesai kalau:** pemeriksaan penutup tidak menyisakan celah tinggi atau sedang tanpa keputusan pemilik.
