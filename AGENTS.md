# AGENTS.md — Pedoman untuk AI coding agent

Berlaku untuk seluruh repo. Urutan prioritas kalau ada konflik:

1. Instruksi langsung dari user.
2. [`SPEC.md`](SPEC.md): tujuan, aturan bisnis, dan urutan kerja.
3. File ini: cara bekerja di repo.
4. Pola yang sudah ada di kode.

## 1. Cara kerja

- Baca `SPEC.md` sebelum mulai. Kerjakan satu bagian dari urutan kerja per PR, sesuai permintaan user.
- Jangan percaya klaim "selesai" tanpa bukti. Cek kodenya, jalankan aplikasinya, lalu lihat datanya di database.
- Tulis test dulu untuk perilaku baru atau bug, pastikan gagal, baru perbaiki.
- Jalankan perintah di bagian "Test dan lint" README sebelum menyatakan selesai.
- Perbarui tabel status dan centang di `SPEC.md` di PR yang sama.
- Jangan commit atau push tanpa permintaan user.

## 2. Dokumentasi

- Hanya ada tiga dokumen acuan: `README.md` (menjalankan), `SPEC.md` (tujuan dan rencana), `AGENTS.md` (cara bekerja).
- Jangan membuat file `.md` baru untuk rencana, audit, atau laporan. Hasil yang perlu diingat masuk ke `SPEC.md`; catatan kerja sementara tidak di-commit.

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
- Warna, huruf, dan jarak memakai token di `src/app/lib/`. Teks memakai `i18n.tsx` (ID dan EN).
- Komponen `PascalCase.tsx`, hook `useSesuatu.ts`, util `camelCase`. Hindari `any`.
- Route baru ikut ditambahkan ke `src/app/routes.tsx` dan `tests/integration/route-policy.test.mjs`.
- Test `hardcode-*` menjaga nilai hardcoded. Jangan dihapus tanpa konfirmasi.

## 5. Jangan di-commit

`.env`, log (`*.log`), `pgdata/`, `node_modules/`, `.next/`, dan dataset latih.
