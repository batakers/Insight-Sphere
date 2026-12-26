# DESIGN — Aturan tampilan Ritma

Satu-satunya acuan tampilan: merek, warna, huruf, navigasi, pola halaman, dan keadaan layar. Aturan bisnis ada di [`SPEC.md`](SPEC.md), tugas di [`TASKS.md`](TASKS.md). Komentar kode yang menyebut "SPEC 4.11" merujuk ke file ini.

- **Tanda "(usulan)":** belum diputuskan pemilik project, boleh diubah.
- **Papan desain:** semua contoh layar ada di canvas "Ritma — Dashboard pemilik" di claude.ai (https://claude.ai/artifact/BP3suPA12SN1mU1aXikcRv), yang baru bisa dibuka pemilik project.
- **Nilai di kode:** `frontend/src/styles/theme.css` (warna terang dan gelap, ukuran huruf, sudut) dan `frontend/src/app/components/ui/` (komponen).

## 1. Merek dan logo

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
  - Struk mencetak nama toko, bukan Ritma, ditambah baris kecil "dibuat dengan ritma" di bawahnya.

## 2. Nuansa

- **Nuansa:** seperti karya design agency, santai, tidak kaku atau korporat, dan condong ke selera Gen Z, tapi fungsi dan tujuan setiap layar tetap jelas.
  - **Gaya yang santai:** huruf judul besar dengan dua warna, sapaan dan teks yang ramai, tata letak bento (kartu beragam ukuran), lime sebagai aksen, ilustrasi dan animasi kecil, dan halaman kosong yang ramah.
  - **Tetap serius:** angka, tabel, tombol uang (Bayar, Refund, Tutup shift), dan pesan error tampil jelas tanpa hiasan.
  - Setiap layar menjawab satu pertanyaan, dan angka terpenting tampil paling besar.
  - Navigasi selalu punya label teks, dan status tidak hanya ditandai dengan warna. Pengecualiannya sidebar desktop yang diciutkan pengguna: namanya muncul di tooltip.

## 3. Navigasi

- **Navigasi:** satu sidebar kiri berisi semua halaman yang dikelompokkan, ditambah bar atas untuk alat. Polanya diambil dari video referensi dashboard POS multi-toko (keputusan pemilik project, 19 Des 2026). Sidebar ini menggantikan menu pil di atas dan rel ikon yang disetujui 18 Des.
  - Di desktop sidebar mulai lebar, 248 px dengan nama menu, di samping halaman (keputusan pemilik project, 25 Des 2026). Tombol garis tiga menciutkannya jadi deretan ikon 76 px, dan pilihan itu diingat di browser.
  - Geraknya memakai pola Expanding: ikon tidak berpindah tempat, dan halaman berubah ukuran sekali lalu meluncur bersama tepi sidebar. Halaman tidak pernah tertutup atau meredup.
  - Sidebar, dari atas ke bawah: tombol garis tiga dengan logo di sampingnya (logo hanya saat lebar), pilihan cabang ("Semua cabang · 10 cabang", bisa ditekan untuk admin dan pemilik), menu per kelompok dengan label kecil, status sinkron cabang, dan profil. Menu profil berisi Profil dan Keluar; saat mengecil, foto profil yang membukanya.
  - Baris menu 44 px untuk sentuhan dan 34 px untuk mouse, supaya menu pemilik muat tanpa digulir di jendela setinggi 768 px.
  - Menu yang aktif tampil sebagai pil putih dengan ikon berlatar lime. Menu bisa membawa angka, misalnya Antrian 6 (arang) dan Inventaris 7 kritis (kuning).
  - Bar atas berisi pencarian (Ctrl K), mode gelap, bantuan, notifikasi, dan tombol lime "Buka kasir".
  - Kepala halaman: judul (di Beranda berupa sapaan "Selamat siang, Sari" berukuran 28 px, supaya tidak mengalahkan angka), lalu satu baris keterangan seperti tanggal dan status cabang. Status sinkron hanya ada di sidebar. Di kanan ada rentang waktu dan tombol halaman.
    - Kepala halaman memakai `PageHead`: judul 24 px di HP dan 36 px mulai tablet, dengan aksi utama sebagai satu-satunya tombol arang di ujung kanan.
    - Aksi lain bergaris di sebelah kirinya. Di HP semuanya ada di balik tombol "…", supaya isi halaman tidak terdorong ke bawah. Aksi yang cuma satu-satunya tetap terlihat.
    - Halaman turunan (Impor barang, Layanan, Stock opname) punya tautan kembali bernama halaman induknya di atas judul.
    - Judul tab browser sama dengan judul halamannya dan ikut bahasa yang dipilih, misalnya "Inventaris | Ritma". Daftarnya di `src/app/lib/tab-title.ts`, bukan di `metadata` halaman.
  - Filter daftar memakai tab berangka (misalnya Semua 1.284, Tunai 872), lalu satu baris filter: cari, cabang, kasir, dan tanggal.
  - Detail data yang dipilih tampil di panel kanan setinggi halaman. Panel ini berisi linimasa status, daftar barang, total, orang yang terlibat, dan tombol aksi.
  - Pil menu aktif bergeser ke menu baru, dan halaman lama memudar dengan blur. Gerak lainnya ada di bagian 8.
  - Di HP dan tablet, kelompok yang sama tampil sebagai bar berisi ikon dan nama (bagian 12).
  - Halaman Kasir tetap layar penuh tanpa navigasi.
  - Kelompok di sidebar, disetujui pemilik project pada 18 Des 2026:

    | Kelompok | Halaman | Peran utama |
    |---|---|---|
    | Beranda | Dashboard | semua |
    | Penjualan | Kasir, Transaksi, Shift & kas, Antrian, Promo | kasir, pemilik; manajer stok hanya Antrian; Promo hanya admin dan pemilik |
    | Stok | Inventaris, Pergerakan stok, Saran restok | manajer stok, pemilik |
    | Laporan | Laporan, Penjelasan AI, MLOps (admin) | pemilik, admin |
    | Pengaturan | Pengguna (admin), Cabang, Pengaturan, Profil | admin; Profil untuk semua |

  - Setiap peran hanya melihat kelompok dan halaman yang boleh dibukanya (SPEC bagian 2).
    - Kasir melihat Beranda, Penjualan (Kasir, transaksinya sendiri, shiftnya, Antrian), dan Profil.
    - Manajer stok melihat Beranda, Antrian, Stok, dan Laporan.
  - Halaman kasir mengutamakan kecepatan: target sentuh besar dan pintasan keyboard.
  - Halaman baru muncul di menu di tahap yang membuatnya: Antrian dan Promo, lalu Saran restok, Penjelasan AI, dan MLOps di Tahap 6 (keputusan pemilik project, 23 Des 2026).
  - Isi menu diambil dari `routes.tsx` lewat `src/app/lib/nav-menu.ts`, jadi aturan peran hanya punya satu sumber. Pencarian Ctrl K memakai aturan yang sama.
  - Angka di menu hanya dari data asli.

## 4. Tombol

- Satu tombol besar arang per layar untuk aksi utama, misalnya Bayar.
- "Buka kasir" di bar atas berwarna lime supaya tidak bersaing dengan tombol arang halaman (19 Des 2026).
- Aksi yang berulang di banyak kartu memakai tombol bulat arang berikon, bukan pil bertulisan, supaya tidak bersaing dengan aksi utama.
- Target sentuh minimal 44 px.
- Lime tidak dipakai untuk tombol yang bersebelahan dengan chip lime, supaya tombol dan label tidak tertukar.
- Menonaktifkan, membatalkan, atau membuang sesuatu butuh dua langkah: tombol garis berteks merah, lalu kotak konfirmasi dengan tombol merah.
- Isian Barang baru, Ubah barang, dan hitungan Opname yang belum disimpan tidak dibuang tanpa bertanya. Isian yang belum disentuh langsung tertutup.

## 5. Gaya bahasa

- **Gaya bahasa:** ringkas, dan "kamu" hanya dipakai saat aplikasi menyapa pengguna. Tidak memakai "Anda".
  - Contoh: "Shift ditutup. Selisih Rp 0.", "Belum ada penjualan hari ini", "Stok kamu menipis di 3 barang".
  - Pesan untuk pelanggan, seperti WhatsApp antrian dan struk, berbicara atas nama toko dengan sapaan "Kak" (usulan). Contoh: "Halo Kak Rina, pesanan A-012 sudah selesai dan siap diambil."
  - Error dari server dipetakan ke kalimat sendiri, bukan teks mentah backend.
  - Semua teks ada dalam bahasa Indonesia dan Inggris (`i18n.tsx`). Teks Inggris memakai bentuk tunggal untuk angka 1.

## 6. Warna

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
- Lime hanya dipakai sebagai isian di belakang teks gelap: chip, item terpilih, dan batang yang dipilih pengguna. Periode yang belum selesai tidak diberi lime. Teks atau garis tipis berwarna lime di atas putih tidak terbaca, jadi tidak dipakai.
- Merah khusus untuk masalah dan peringatan.
- Pemisah: `border.panel` (`#E4E4E8`) untuk kartu dan panel, satu garis di kanan sidebar, `border.divider` (`#EBEBEE`) untuk kotak di dalam kartu, dan `border.input` untuk kolom isian. Abu hanya untuk penanda keadaan: pil dan tombol bersegmen, baris terpilih, tile ikon, sel heatmap, dan kolom terkunci.
- Mode gelap memakai latar `#141416` dan panel `#1C1C1F`, bukan hitam pekat. Tombol utama berbalik jadi terang dengan teks gelap. Lime tidak berubah, dan cincin fokus memakai lime.
- Kontras: teks biasa minimal 4,5 : 1. Teks besar, garis input, fokus, dan grafik minimal 3 : 1.

## 7. Huruf

- **Bricolage Grotesque** untuk judul halaman dan sapaan. Logo tidak memakai font, karena hurufnya digambar sendiri.
- **Geist** untuk semua teks UI, angka, dan tabel. Angka memakai lebar seragam (`tabular-nums`) supaya kolom uang rata.
- **Geist Mono** untuk kode seperti SKU dan nomor transaksi (usulan).
- Ketiganya gratis (lisensi OFL).
- Ada 11 gaya, dari `display.xl` 40 px sampai `micro` 11 px. Di layar sentuh, isian memakai 16 px.

## 8. Bentuk, jarak, dan gerak

- Bentuk mengikuti referensi dashboard dan POS yang dikirim pemilik project: sudut kartu besar; tombol, menu, input, dan chip berbentuk pil; tombol ikon bulat; ikon garis tipis (Lucide).
- Sudut: 4, 8, 12, 16, 24, 28 px, dan bulat penuh. Jarak memakai kelipatan 4, ditambah 2 dan 6 untuk dalam komponen.
- Pembeda utama adalah garis, bukan bayangan. Tiga tingkat bayangan hanya untuk menu aktif, popover, dan modal.
- Gerak: 120, 200, dan 320 ms, pil menu 360/550 ms, dan angka naik 950 ms. Semua gerak mati saat pengguna memilih kurangi gerak.
- Halaman membentuk dirinya sendiri: judul menajam kata demi kata, kartu kosong naik bergantian 70 ms, lalu isinya menajam. Di daftar panjang jaraknya mengecil, sehingga baris terakhir mulai paling lambat 700 ms setelah baris pertama. Ini hanya terjadi saat halaman dibuka, tidak saat ganti filter, tab, hari, atau halaman daftar.
- **Kartu:** judulnya 18 px Geist di semua halaman, dan halaman tidak menimpanya. Jarak di sisi dan atas kartu 16 px di HP dan 20 px mulai 640 px.
- **Kartu angka** memakai `KpiCard`: nama angka 13 px dengan ikonnya, angka 24 px di HP dan 28 px mulai tablet, lalu pembandingnya.
- Paling banyak satu kartu lime per layar, dan selalu angka utamanya: Omzet di Beranda dan Laporan. Limenya menyapu dari sudut kiri atas.
- Batang grafik tumbuh dari kiri ke kanan. Tema baru menyebar dari tombolnya seperti cairan dalam 1 detik.
- Kasir, refund, dan tutup shift memakai gerak yang singkat saja, supaya pekerjaan tidak menunggu animasi.
- Halaman publik (masuk, lupa PIN, PIN baru, undangan) memakai gerak CSS (`enter-sharp`), karena teksnya harus terbaca sebelum JavaScript siap. Struk digital tidak bergerak.
- Kerangka "memuat" baru muncul setelah 400 ms, jadi data yang datang cepat tidak didahului kedipan abu.

## 9. Angka dan grafik

Hasil audit dengan skill dashboard-design, disetujui 20 Des 2026.

- Hari yang sedang berjalan dibandingkan dengan "biasa" pada jam yang sama, yaitu median omzet sampai jam itu pada 4 hari sejenis terakhir. Hari yang baru setengah jalan tidak boleh dibandingkan dengan omzet sehari penuh.
- Batang grafik berwarna abu muda `#EEEDF2` dengan tutup arang 3 px, dan tingginya sebanding dengan nilainya. Periode yang belum selesai (jam berjalan, hari ini) dan perkiraan model digambar bergaris putus-putus tanpa isi. Pembanding (kemarin, rata-rata bulan lalu) berupa garis putus-putus abu.
- Heatmap memakai tingkat: abu untuk sehat, kuning untuk 70–84%, dan merah untuk di bawah 70%. Tingkat merah juga diberi tanda ▾, supaya tidak hanya dibedakan warna.
- Satu angka hanya tampil sekali sebagai klaim. Kalau tampil di tempat lain, nilainya harus sama.
- Tidak ada kalimat di layar dashboard. Penjelasan diletakkan di tooltip, dan yang tampil hanya nama, angka, satuan, serta pembanding satu-dua kata. Teks bantuan formulir dan halaman kosong boleh berupa kalimat.
- Masalah ditandai di datanya. Daftar "Perlu ditangani" berisi masalah yang tidak punya tempat lain, dan tiap barisnya punya satu tombol kerja (Cek, Telepon, Kabari, Lihat).
- Cabang ditandai "Sepi transaksi" kalau sedang buka menurut jam bukanya dan tidak ada transaksi selama 60 menit atau lebih (usulan, R6).
- Dasar yang kecil tidak boleh berteriak. Persen tidak dihitung dari dasar di bawah 5 transaksi, dan omzet dengan "biasa" di bawah Rp 50.000 tidak diberi warna kuning atau merah (R6).
- "Transaksi shift ini" di panel shift membuka Riwayat transaksi yang disaring ke shift itu, dengan tombol kembali ke semua transaksi.
- Tutup shift dua langkah: hitung dulu, lalu lihat selisih. Panel shift memuat linimasa dibuka → kas kecil → ditutup → dicek, dan kas kecil jadi tabel di bawah daftar shift.
- Selisih kas ditampilkan sebagai jumlah selisih mutlak semua shift, jadi kurang dan lebih tidak saling menghapus. Kartu merah kalau ada satu shift saja yang selisih (R6).
- Data contoh di semua papan memakai satu set angka yang saling cocok, dengan tanggal mengikuti kalender 2026 (18 Des 2026 jatuh hari Jumat). Kecocokannya dicek dengan skrip, bukan dengan mata.
- Uang di kartu tampil dalam juta dengan 2 desimal mulai Rp 1 juta ("Rp 18,42 jt"), dan di bawah itu rupiah penuh. Jumlah yang sama tampil sama di semua halaman (`formatRupiahKpi`). Angka di kartu tidak dipotong dengan "…".
- Persen dibulatkan dulu, baru warnanya ditentukan. Turun 10% atau lebih berwarna merah (usulan).
- Nilai yang tidak diketahui ditulis "—", bukan 0.
- Angka pasti di grafik bisa dibuka dengan ketuk atau keyboard, tidak hanya lewat tooltip.

## 10. Pola halaman

- Judul dan satu baris keterangan, lalu tab berangka, satu baris filter, tabel, dan panel kanan dengan tombol tutup. Angka tab berwarna merah kalau menandai masalah, misalnya Ada selisih.
- Baris tabel punya dua tinggi: 56 px untuk sentuhan dan untuk baris berisi dua teks (`tall`), dan 40 px untuk mouse. Teks yang panjang boleh meninggikan barisnya.
- Judul kolom menempel di atas saat halaman digulir, kecuali tabelnya harus digeser ke samping.
- Di Inventaris kolom nama selebar 36% tabel, supaya angka stoknya dekat. Kalau cabangnya cuma satu, sisa lebarnya kosong di kanan.
- Tabel yang semua barisnya sudah dimuat bisa diurutkan lewat judul kolom, dan klik ketiga kembali ke urutan semula. Tabel yang dibagi halaman oleh server (Riwayat, Pergerakan stok) tetap urut terbaru dulu.
- Formulir dibuka di panel kanan. Tombolnya ada di kepala halaman. Mengubah satu data memakai panel yang sama dengan rinciannya.
- Panel ada di kanan mulai 1280 px. Di bawahnya menjadi lembar: dari kanan di tablet, dari bawah di HP. Tugas di kasir (diskon, refund, buka dan tutup shift) memakai jendela tengah, yang di HP memenuhi layar. Kotak konfirmasi di dalam lembar harus langsung terlihat utuh.
- Status stok: habis merah, kritis kuning, pesan ulang abu. Habis dan kritis juga ditandai ▾, dan habis diberi lingkaran garis.
- Baris yang bisa dipilih memakai kotak centang di kiri. Jumlah pilihan dan tombolnya ada di satu bilah yang menempel di bawah daftar, dan hanya tampil kalau ada yang dipilih.
- Halaman yang memakai data contoh memberi label kuning di kepala halaman dan di panelnya, ditambah satu kalimat tentang asal datanya. Di grafik, batang perkiraan berwarna lime dan batang yang sudah terjadi abu.
- Kartu Saran restok di Beranda adalah kartu biasa berisi saran yang paling mendesak. Kartu itu hanya tampil kalau ada barang yang habis dalam 7 hari.
- Halaman data harian menampilkan satu hari (WIB), bawaan hari ini, dengan pilihan tanggal dan tombol "Hari ini".
- Kalau batas pengambilan data tercapai, halaman menulis bahwa daftarnya belum lengkap dan tidak menampilkan jumlah yang kurang.

## 11. Keadaan layar

- **Memuat:** kerangka abu seukuran isi akhirnya, tanpa angka nol.
- **Menunggu server:** tombolnya memakai `busy`: putaran menggantikan ikonnya, tulisannya boleh berganti ("Menyimpan…"), dan ketukan kedua tidak berpengaruh. Tombol itu tidak dimatikan, supaya fokus keyboard tidak hilang.
- **Data lama:** angka sebelumnya tetap tampil tapi redup sampai data baru datang. Jawaban lama yang datang terlambat diabaikan.
- **Gagal tersambung:** satu catatan untuk seluruh halaman, berisi jam data terakhir dan tombol Coba lagi. Hanya panel yang datanya gagal yang diberi tanda.
- **Toko baru:** kerangka halaman tetap tampil, dan "Perlu ditangani" diganti langkah memulai. Halaman tidak pernah menulis "semua aman" kalau datanya belum ada.
- **Data sedikit:** tidak ada persen untuk angka di bawah 5. Pembanding ditulis abu, misalnya "kemarin 1", dan hari tanpa data bergaris putus-putus.
- **Daftar kosong:** satu kalimat pendek dan satu tombol. Hasil filter yang kosong punya tombol Hapus filter, dan hari yang kosong menawarkan hari lain. Tombol ke halaman lain hanya muncul kalau peran orang itu boleh membukanya.
- **Gagal menyimpan:** kalimatnya menyebut apa yang terjadi, lalu apa yang bisa dilakukan. Contoh: "SKU itu sudah dipakai barang lain. Pakai SKU lain."
- **Pesan hasil simpan di atas formulir** menetap sampai Simpan berikutnya dan menyebut barangnya, supaya isian di bawahnya tidak bergeser saat orang sedang memilih.

## 12. HP dan tablet

- Di bawah 768 px (HP), bar atas berisi simbol logo, cabang, tombol "Kasir", dan notifikasi. Dari 768 sampai 1023 px (tablet) ditambah kolom cari. Mulai 1024 px sidebar desktop tampil (bagian 3).
- **Bar kelompok** (keputusan pemilik project, 25 Des 2026) ada di bawah layar di HP, dan di sisi kiri selebar 88 px di tablet. Isinya paling banyak lima tombol dengan ikon dan nama di bawahnya: Beranda, Penjualan, Stok, Laporan, dan Lainnya. Tiap tombol langsung membuka halaman utama kelompoknya; kelompok yang isinya satu halaman memakai nama halaman itu.
- Halaman lain di kelompok yang sama tampil sebagai deretan tab berbentuk pil di atas judul halaman. Kasir tidak ikut, karena punya tombol sendiri di bar atas.
- Hanya "Lainnya" yang membuka kartu: akun, halaman Pengaturan, status sinkron, mode gelap, dan bantuan. Kartu menutup lewat Esc, ketukan di luar, atau halaman baru.
- Di HP, isi halaman, tombol simpan, dan bar yang menempel di bawah selalu berhenti di atas bar kelompok. Bar ini hilang saat keyboard terbuka.
- Di HP, tabel menjadi daftar. Di tablet, tabel boleh bergeser di dalam kartunya, tapi halaman tidak pernah bergeser ke samping.
- Tinggi kerangka memakai 100dvh, jarak aman layar berponi dipasang di keempat sisi, dan zoom tidak dilarang.
- Target sentuh minimal 44 px, isian 16 px, keyboard sesuai isian (angka, email, telepon), dan hover hanya di perangkat yang bisa hover.

## 13. Memakai token di kode

- Warna dipakai lewat kelas token (`bg-bg-panel`, `text-text-secondary`, `text-danger-text`), yang berganti sendiri di mode gelap tanpa `dark:`. Untuk grafik pakai `COLOR_TOKENS`. Test `ritma-tokens` menjaga keduanya sama.
- Ukuran huruf memakai kelas `text-display-lg`, `text-body`, `text-caption`, dan seterusnya. Judul halaman memakai `T.pageTitle`.
- Kontrol dasar (tombol, isian, pilihan, tab, tabel, kartu, panel) memakai komponen di `src/app/components/ui/`, dan gerak halaman memakai `src/app/components/motion/`. Jangan menulis tombol atau isian sendiri di halaman.
- Semua bentuk baku tampil di `/katalog`, yang hanya ada saat pengembangan. Komponen bersama yang baru, atau pilihan baru di komponen lama, ditambahkan ke sana di PR yang sama.
- Pesan memakai `Alert`, daftar kosong `Empty`, isian `Field`, baris daftar `Item`, dan pencarian yang memilih `Command`.
- Keterangan singkat memakai `Tip`, bukan `title` bawaan browser. HP tidak menampilkannya, jadi jangan menaruh informasi yang hanya ada di sana.
- "Yakin?" untuk tindakan yang tidak bisa dibatalkan memakai `ConfirmDialog`: judulnya menyebut nama barangnya, fokus mulai di tombol batal, dan jendela tetap terbuka sampai server menjawab.
- Komponen shadcn/ui baru diambil kodenya saja (`npx shadcn view <nama>`), lalu warna dan ukurannya diganti ke token Ritma.
- Bayangan hanya `shadow-e1`, `shadow-e2`, dan `shadow-e3`. Urutan lapisan memakai `Z` di `elevation.ts`, dan jarak aman layar berponi memakai `SAFE_AREA` di `layout.ts`.
- Gaya yang hanya dipakai satu halaman ada di `src/app/lib/<halaman>-ui.ts`. Gaya yang tidak dipakai lagi dihapus.

## 14. Layar yang sudah didesain tetapi belum dibangun

Papannya sudah disetujui. Bagian yang datanya belum ada tetap disembunyikan (SPEC 4.10).

- **Pengaturan:** tab Notifikasi, AI, dan Hak akses.
