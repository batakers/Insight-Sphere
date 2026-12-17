# Rencana Penyelesaian InsightSphere (Opsi A)

> **Untuk agentic workers (Claude Code cloud):** Kerjakan **satu PR per sesi**, sesuai nomor PR yang diminta user. Baca seluruh dokumen ini dulu, lalu cocokkan dengan kode saat ini sebelum mengubah apa pun. Centang `- [x]` pada item yang selesai di PR yang sama. Jangan kerjakan PR lain tanpa diminta.

**Goal:** Menyelesaikan InsightSphere sampai siap staging, tetap di stack Python/FastAPI + Next.js. Rewrite ke Rust **ditunda** (bisa dipertimbangkan lagi untuk satu service transaksional setelah rencana ini selesai).

**Baseline (dicek 16 Des 2026):**

- Backend: 102 test lulus (96 unit + 4 integration + 2 rate-limit), dengan syarat database dev sudah dimigrasi (`alembic upgrade head`). Tanpa migrasi, 2 test rate-limit gagal karena tabel belum ada.
- Frontend: `tsc --noEmit` bersih, ESLint 0 error (73 warning).
- Versi yang terbukti lulus: SQLAlchemy 2.1.10, FastAPI 0.168.1, Starlette 1.10.0, Pydantic 2.14.4, pandas 3.1.2, scikit-learn 1.10.0, xgboost 2.0.3, shap 0.54.1, lightgbm 4.7.0, numpy 2.5.5.

---

## Pembagian kerja lokal dan cloud

Proyek ini dikerjakan secara hybrid:

- **Cloud session:** PR 0, PR 1, implementasi PR 2 setelah desain disetujui, PR 3, dan sisi backend PR 4 dst.
- **Lokal (laptop user):** review visual UI dan alur kasir, pengambilan keputusan desain PR 2, retraining model ML (dataset `store-sales-time-series-forecasting/` hanya ada di lokal, gitignored), dan staging.
- Satu tugas = satu branch. Jangan mengerjakan branch yang sama di lokal dan cloud bersamaan. Setelah PR di-merge, `git pull` di lokal sebelum mulai tugas berikutnya.

## Cara kerja di cloud session

Environment cloud sudah menyiapkan dependency Python dan database lewat setup script. Di awal setiap sesi:

```bash
service postgresql start && service redis-server start
cd backend && alembic upgrade head && cd ..
```

Perintah verifikasi (jalankan sebelum klaim selesai):

```bash
# Backend
cd backend && python3 -m pytest tests --ignore=tests/manual -q && ruff check . --select E,F
# Frontend (jalankan npm ci dulu kalau node_modules belum ada)
cd frontend && npm ci && npm run typecheck && npm run lint
```

Aturan:

- Ikuti `AGENTS.md` dan `PROJECT_RULES.md`. Kalau skill Superpowers tidak tersedia di sesi, ikuti alurnya secara manual: test dulu (TDD), lalu verifikasi sebelum klaim selesai.
- Folder `SKILL/` tidak ada di repo (gitignored, lokal saja). Abaikan rujukan ke sana.
- Perubahan schema selalu lewat revisi Alembic baru.
- Buka PR ke `main` di akhir sesi. Deskripsi PR berisi: apa yang berubah, hasil perintah verifikasi, dan keputusan/trade-off.

---

## PR 0 — Siapkan repo untuk Claude Code

Tujuan: sesi berikutnya bisa langsung kerja tanpa setup ulang, dan install bersih tidak rusak.

- [x] `AGENTS.md` §6: hapus path Codex (`C:/Users/FAIZ/.codex/...`); ganti dengan catatan bahwa skill Superpowers dipakai kalau tersedia di sesi. Tandai rujukan `SKILL/` sebagai opsional (hanya ada di mesin lokal).
- [x] Driver Postgres: SQLAlchemy 2.1 memakai psycopg 3 sebagai default untuk URL `postgresql://`, sedangkan `requirements.txt` hanya punya psycopg2. Pilih satu dan konsisten:
  - ubah default URL di `core/config.py`, `.env.example`, `docker-compose.yml`, dan CI ke `postgresql+psycopg2://`, **atau**
  - tambahkan `psycopg[binary]` dan pakai `postgresql+psycopg://`.
- [x] Kunci versi: tambahkan batas atas di `requirements.txt` (misalnya `sqlalchemy>=2.0.27,<2.2`) atau buat `backend/constraints.txt` dari `pip freeze` yang lulus test, dan pakai di CI + Dockerfile.
- [x] Port DB konsisten: `docker-compose.yml` memetakan `5434`, sementara `.env.example`, `core/config.py`, dan CI memakai `5433`. Samakan ke `5433`.
- [x] Encoding dan line ending (repo dikerjakan dari Windows dan Linux): tambahkan `.gitattributes` (`* text=auto eol=lf`, plus `*.ps1`/`*.bat` `eol=crlf`, dan `*.joblib`/`*.png` `binary`). Perbaiki karakter rusak (mojibake seperti `â€”`) di `AGENTS.md`, `backend/AGENTS.md`, dan `frontend/AGENTS.md`, simpan sebagai UTF-8 tanpa BOM.
- [x] `.githooks/pre-commit` saat ini hanya mencari `.venv/Scripts` (Windows) dan `.venv/bin`; pastikan tetap jalan di Linux dengan `ruff`/`python3` dari PATH sebagai fallback.
- [x] Tambahkan SessionStart hook untuk cloud: `.claude/settings.json` + `.claude/hooks/session-start.sh` yang (hanya kalau `CLAUDE_CODE_REMOTE=true`) menyalakan PostgreSQL dan Redis, menjalankan `alembic upgrade head`, dan `npm ci` di `frontend/` kalau `node_modules` belum ada. Script harus selalu `exit 0`.
- [x] Tambahkan `README.md` di root: ringkasan proyek, cara menjalankan lokal (Docker Compose) dan di cloud session, perintah test.

Acceptance: semua perintah verifikasi hijau di sesi cloud yang baru.

---

## PR 1 — Perbaiki bug checkout kasir (TDD)

File utama: `backend/domains/sales/service.py`, `backend/domains/sales/repository.py`, `backend/domains/inventory/repository.py`, `backend/domains/sales/schemas.py`.

- [x] **Harga dari server.** Saat ini `calculate_total_amount` dan `create_transaction` memakai `unit_price_at_time` kiriman client, padahal docstring-nya bilang mencegah manipulasi harga. Ubah supaya harga diambil dari tabel `products` (cek dulu mana yang dipakai POS: `default_price` atau `base_price`, lihat juga kolom pajak/diskon yang sudah ada). Harga dari client diabaikan atau ditolak kalau beda; pilih salah satu dan tulis alasannya di PR.
- [x] **Stok tidak boleh minus.** `deduct_stock_atomic` hanya memfilter `version`. Tambahkan syarat `current_stock >= quantity`, dan bedakan error "stok tidak cukup" dari "version conflict" (keduanya 409, tapi `detail` berbeda supaya UI bisa menampilkan pesan yang tepat).
- [x] Terapkan aturan yang sama di jalur sinkronisasi offline (`sync_offline_transactions` / `POST /transactions/batch`).
- [x] Rollback eksplisit kalau salah satu item gagal, supaya stok item sebelumnya tidak ikut berkurang.
- [x] Test baru (tulis dulu, pastikan gagal, baru perbaiki): harga client dimanipulasi → total tetap pakai harga DB; stok 2 dibeli 3 → 409 stok tidak cukup dan stok tetap 2; checkout 2 item dengan item kedua gagal → stok item pertama tidak berubah; jalur batch offline.
- [x] Sesuaikan frontend kalau pesan error 409 berubah (`useCheckout.ts`, `KasirPage.tsx`).

---

## PR 2 — Satukan konsep cabang (butuh persetujuan desain dulu)

Masalah: ada tiga identitas cabang yang tumpang tindih.

- `stores` (domain `dataset`, sisa dataset Kaggle) dengan kunci `store_nbr` (integer) dan `id` (UUID).
- `branches` (domain `branches`) dengan `id` (UUID) sendiri, plus kolom `store_nbr`.
- `transactions.branch_id` diisi `stores.id` (lihat `create_single_transaction`: `branch_id = store.id`), **bukan** `branches.id`.
- `inventory` dikunci `UNIQUE(product_id, store_nbr)`.
- `store_nbr` dipakai di sekitar 47 file backend, 27 file frontend, dan klaim JWT (`core/security.py`). Pipeline ML juga bergantung pada `store_nbr`.

Langkah:

- [x] **Sesi ini hanya audit + spec.** Petakan semua pemakaian, lalu tulis `docs/superpowers/specs/<tanggal>-satu-identitas-cabang-design.md` berisi 2–3 opsi (misalnya: `branches.id` jadi kunci tunggal dengan `store_nbr` hanya untuk ML; atau `store_nbr` jadi kunci bisnis resmi dan `branches` jadi tabel master-nya), dampak ke migrasi data, API, frontend, JWT, dan ML. **Berhenti dan minta user memilih.** Spec: `docs/superpowers/specs/2026-12-17-satu-identitas-cabang-design.md`.
- [ ] Setelah user memilih: implementasi bertahap di PR terpisah (migrasi Alembic dengan backfill → backend → frontend), masing-masing dengan test. **User memilih Opsi A** (`store_nbr` jadi kunci resmi, `branches` jadi master); rincian di bagian 8 spec.
  - [x] PR 2a — Migrasi Alembic: backfill `branches` dan `ml_store_nbr`, kolom `transactions.store_nbr` dan `cash_sessions.store_nbr`, FK ke `branches.store_nbr`, `store_nbr` cabang tidak bisa diubah, test migrasi.
  - [ ] PR 2b — Backend: checkout/dashboard/finance/identity memakai `branches`, validasi + FK `users`/`user_invites`/`report_exports`/`audit_events`, `cash_sessions.store_nbr` NOT NULL, ML memakai `ml_store_nbr`.
  - [ ] PR 2c — Frontend: form cabang, dashboard, finance client, dropdown cabang di user dan undangan.
  - [ ] PR 2d — Hapus `transactions.branch_id` dan `cash_sessions.store_id` setelah satu rilis.

---

## PR 3 — Bersih-bersih repo

- [ ] Hapus file sisa: `backend/test_data.json` (berisi JWT lama), `frontend/app/page_old.tsx`, `backend/domains/intelligence/artifacts_backup_20260418_214004/`.
- [ ] `insightsphere_kasir_v2.html` di root: pindahkan ke `docs/prototypes/` atau hapus.
- [ ] Skrip migrasi manual lama di `backend/scripts/` (`alter_db.py`, `migrate_*.py`, `init_db_*.py`) sudah digantikan Alembic: hapus, atau pindahkan ke `backend/scripts/legacy/` dengan catatan di `MIGRATION_LEGACY_README.md`.
- [ ] Artefak model `.joblib` (~27 MB di `artifacts_aggressive/`): usulkan cara menyimpannya di luar git (Git LFS, GitHub Release, atau Hugging Face Hub) beserta langkah download saat runtime/build. **Jangan hapus sebelum user setuju**, karena kode memuatnya saat runtime.
- [ ] Dokumentasi: buat `docs/README.md` sebagai indeks yang menandai dokumen mana yang masih berlaku dan mana yang arsip. Rencana lama yang checklist-nya sudah tidak relevan dipindah ke `docs/archive/`.

---

## PR 4 dst. — Fitur yang belum selesai (satu fitur per PR)

Urutan yang disarankan:

- [ ] **Sinkronisasi offline kasir:** hubungkan `POST /transactions/batch` ke `KasirPage` (antrean lokal + retry).
- [ ] **Penjelasan AI (XAI):** endpoint `GET /api/analytics/explanations` dari `ai_prediction_logs`, lalu ganti demo notice di `XAIPage.tsx`.
- [ ] **Laporan:** endpoint agregat untuk tab ringkasan di `LaporanPage.tsx`.
- [ ] **AI Settings:** backend untuk `AISettingsPanel.tsx` (simpan preferensi per toko/cabang).
- [ ] **MLOps:** endpoint status training/service untuk `MLOpsDashboardPage.tsx`.

Detail tiap fitur ada di `docs/Rencana Integrasi Backend.md`; cocokkan dengan kode saat ini sebelum mulai.

---

## PR terakhir — Staging

- [ ] Ikuti `docs/deployment/STAGING_RUNBOOK.md` (Render + Vercel + Neon + Upstash). Langkah yang butuh akun/secret dikerjakan user; agent menyiapkan konfigurasi dan checklist smoke test.
