# CLAUDE.md — Pedoman untuk AI coding agent

Berlaku untuk seluruh repo. Urutan prioritas kalau ada konflik:

1. Instruksi langsung dari user.
2. [`SPEC.md`](SPEC.md): tujuan, aturan bisnis, dan keputusan.
3. [`DESIGN.md`](DESIGN.md): aturan tampilan.
4. File ini: cara bekerja di repo.
5. Pola yang sudah ada di kode.

## 1. Cara kerja

- Mulai dari [`TASKS.md`](TASKS.md): ambil tugas teratas yang belum selesai. Baca bagian `SPEC.md` dan `DESIGN.md` yang terkait saja.
- Satu PR berisi satu bagian yang bisa dicoba sendiri, tampilan dan backend-nya sekaligus. Usahakan kecil.
- **Izin sekali per tahap.** Rencana satu tahap di `TASKS.md` disetujui user satu kali. Setelah itu commit, push, buka PR, nyalakan Auto-fix, dan merge setelah CI lulus tanpa bertanya lagi, lalu lanjut ke tugas berikutnya.
- **Tetap berhenti dan tanya** kalau tugasnya menghapus data, mengubah hak akses, atau mengubah hitungan uang di luar yang tertulis di rencana yang disetujui, atau kalau butuh keputusan baru.
- Satu sesi kerja saja. Jangan menjalankan sesi paralel di repo ini.
- Jangan percaya klaim "selesai" tanpa bukti. Cek kodenya, jalankan aplikasinya, lalu lihat datanya di database.
- Tulis test dulu untuk perilaku baru atau bug, pastikan gagal, baru perbaiki.
- Jalankan perintah di bagian "Test dan lint" README sebelum menyatakan selesai.
- Centang tugas di `TASKS.md` dan perbarui tabel status `SPEC.md` bagian 3 di PR yang sama.
- Di luar tahap yang rencananya sudah disetujui, jangan commit atau push tanpa permintaan user.

## 2. Dokumentasi

Setiap hal punya satu tempat:

| File | Isi | Bukan tempatnya |
|---|---|---|
| `README.md` | Cara menjalankan, test, dan deploy | |
| `SPEC.md` | Tujuan, aturan bisnis, keputusan, status fitur satu baris | Laporan kerja, daftar tugas |
| `DESIGN.md` | Merek, warna, huruf, pola halaman, keadaan layar | Riwayat perubahan desain |
| `TASKS.md` | Tugas bernomor, paling panjang dua baris | Hasil uji, catatan sesi |
| `CLAUDE.md` | Cara bekerja di repo | |
| Deskripsi PR | Apa yang dibangun, hasil uji, yang ditunda | |

- Jangan membuat file `.md` lain. Catatan kerja sementara tidak di-commit.
- Aturan baru yang lahir dari sebuah PR masuk ke `SPEC.md` atau `DESIGN.md` sebagai satu kalimat aturan, bukan cerita.
- Nomor bagian `SPEC.md` dirujuk komentar kode. Jangan mengubahnya; tambah nomor baru di belakang.

## 3. Backend (`backend/`)

- Kode domain ada di `backend/domains/<domain>/`: `models.py`, `schemas.py`, `repository.py` (query), `service.py` (logika), `router.py` (tipis).
- Router tidak menyentuh ORM langsung. Validasi input memakai Pydantic.
- Tabel operasional memakai `store_nbr` yang merujuk ke `branches.store_nbr`. Jangan menambah identitas cabang lain.
- Penyimpanan transaksi memakai commit/rollback eksplisit. Kolom `version` di `inventory` naik setiap stok berubah.
- Master data memakai soft delete (`deleted_at`, dengan zona waktu). Baris impor yang gagal validasi masuk `dead_letter_queue`.
- Hindari query N+1: pakai `selectinload` atau `joinedload`.
- Konfigurasi dibaca dari `core.config.settings`, bukan `os.getenv` di kode domain. Jangan hardcode kredensial.
- Pekerjaan AI yang berat berjalan di Celery. Fitur saat latihan dan saat prediksi harus sama.

### Perubahan schema

- Selalu lewat revisi Alembic baru, lengkap dengan `downgrade()`. Buat idempotent kalau memungkinkan.
- Skrip lama `alter_db.py`, `migrate_*.py`, dan `init_db_*.py` di `backend/scripts/` sudah digantikan Alembic. Jangan dijalankan.

### Skrip

- Skrip utilitas masuk `backend/scripts/`, bukan root `backend/`.
- Skrip di `backend/scripts/dev/` hanya untuk development dan menolak jalan di `APP_ENV` lain. Contoh: `python -m scripts.dev.seed_mock_product`.
- `scripts/seed.py` menghapus semua tabel. Jangan dijalankan di database yang berisi data.

### Test

- Test unit memakai SQLite in-memory lewat fixture di `tests/conftest.py`; gunakan `admin_client` atau `regular_client` untuk endpoint.
- Test di `tests/integration/` membutuhkan PostgreSQL sungguhan.

## 4. Frontend (`frontend/`)

- Route ada di `frontend/app/`; komponen, hook, dan helper ada di `frontend/src/app/`.
- Panggil backend hanya lewat `api()` di `src/app/lib/api.ts` atau client di `src/app/lib/*-client.ts`. Jangan menulis URL backend langsung.
- Pastikan endpoint dan skema responsnya sudah ada sebelum membuat tampilannya.
- Halaman mengambil data; komponen tampilan menerima data lewat props.
- Pesan sukses hanya muncul setelah server mengonfirmasi. Jangan meniru penyimpanan dengan `setTimeout`.
- Data demo hanya boleh muncul kalau `isDemoDataEnabled()`.
- Ikuti `DESIGN.md`. Warna, huruf, dan jarak memakai token di `src/app/lib/`. Teks memakai `i18n.tsx` (ID dan EN).
- Komponen `PascalCase.tsx`, hook `useSesuatu.ts`, util `camelCase`. Hindari `any`.
- Route baru ikut ditambahkan ke `src/app/routes.tsx` dan `tests/integration/route-policy.test.mjs`.
- Test `hardcode-*` menjaga nilai hardcoded. Jangan dihapus tanpa konfirmasi.

## 5. Jangan di-commit

`.env`, log (`*.log`), `pgdata/`, `node_modules/`, `.next/`, dan dataset latih.

## 6. Cara menulis kode

### Pikir dulu

- Sebutkan asumsi sebelum menulis kode.
- Kalau permintaan bisa ditafsirkan lebih dari satu cara dan `SPEC.md` tidak menjawabnya, tanya. Jangan memilih diam-diam.
- Kalau ada cara yang lebih sederhana, katakan, walaupun berbeda dari yang diminta.

### Sesederhana mungkin

- Tulis kode paling sedikit yang menyelesaikan tugas. Jangan menambah fitur atau opsi yang tidak diminta.
- Jangan membuat abstraksi untuk kode yang hanya dipakai sekali.
- Jangan menangani error yang tidak mungkin terjadi.

### Ubah seperlunya

- Setiap baris yang berubah harus bisa dijelaskan oleh tugasnya.
- Jangan merapikan kode, komentar, atau format di sekitarnya. Ikuti gaya yang sudah ada.
- Hapus import, variabel, dan fungsi yang jadi tidak terpakai karena perubahanmu. Kode mati yang sudah ada sebelumnya cukup dilaporkan.

### Ada ukuran selesai

- Sebelum mulai, ubah tugas menjadi hasil yang bisa dicek. Contoh: "perbaiki bug" menjadi "test yang meniru bug ini gagal, lalu lulus".
- Untuk tugas beberapa langkah, tulis rencana singkat: langkah, lalu cara mengeceknya.
