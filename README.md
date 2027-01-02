# InsightSphere

Sistem Point of Sale (POS) untuk UMKM multi-cabang dengan fokus pada keamanan kas
(cash management) dan inteligensi stok (prediksi permintaan + penjelasan AI/XAI).

- **Backend:** Python 3.12, FastAPI, SQLAlchemy 2.1 + Alembic, PostgreSQL (driver psycopg2),
  model ML (XGBoost). Kode domain di `backend/domains/<domain>/`.
- **Frontend:** Next.js (App Router) di `frontend/`.
- **Tujuan dan aturan bisnis:** [`SPEC.md`](SPEC.md).
- **Daftar tugas:** [`TASKS.md`](TASKS.md).
- **Aturan tampilan (merek Ritma):** [`DESIGN.md`](DESIGN.md).
- **Pedoman untuk AI agent:** [`CLAUDE.md`](CLAUDE.md).

## Struktur singkat

```text
backend/            FastAPI app (main.py), domains/, alembic/, scripts/, tests/
  requirements.txt  dependency runtime; requirements-dev.txt untuk test & lint
  constraints.txt   versi terkunci yang lulus test (pakai dengan -c)
frontend/           Next.js app, tests/ (node:test + Playwright)
docs/research/      notebook eksplorasi data untuk model AI
.githooks/          pre-commit gate (opt-in)
.claude/            SessionStart hook untuk Claude Code cloud session
```

## Menjalankan lokal

### 1. Konfigurasi

```bash
cp .env.example .env
```

Isi `POSTGRES_PASSWORD` (huruf dan angka saja), lalu pakai password yang sama di `DATABASE_URL`. Tanpa itu
Docker Compose menolak jalan. Postgres hanya bisa dibuka dari komputer ini, di port **5433**. Kalau volume
`pgdata/` sudah ada, isi password yang lama: Postgres hanya membacanya saat volumenya dibuat. `SECRET_KEY` boleh
kosong di lokal, tetapi semua orang lalu masuk ulang setiap backend menyala. URL `postgresql://` tanpa driver
otomatis dipakai dengan psycopg2 (`postgresql+psycopg2://`).

Frontend: salin `frontend/.env.local.example` menjadi `frontend/.env.local`.

`PROXY_SHARED_SECRET` boleh kosong di lokal: backend lalu memakai IP server Next untuk batas
login per IP (dibagi semua pengguna), dan batas 10 gagal per username tetap berlaku. Di staging dan
produksi isi nilai acak (minimal 32 karakter; yang lebih pendek diabaikan) yang sama di backend dan
frontend. Backend tetap menyala tanpa itu, tetapi batas per IP tetap dibagi semua pengguna sampai kedua
server memakai nilai yang sama, dan backend mencatat CRITICAL saat start (lihat Deploy staging).

### 2a. Semua lewat Docker Compose

```bash
docker compose up --build
```

```bash
docker compose exec api alembic upgrade head
```

API berjalan di `http://localhost:8000` (health check: `/health`).

### 2b. Database di Docker, backend dan frontend di host

```bash
docker compose up -d db
```

```bash
cd backend
python -m venv ../.venv
source ../.venv/bin/activate   # Windows: ..\.venv\Scripts\Activate.ps1
pip install -r requirements.txt -r requirements-dev.txt -c constraints.txt
alembic upgrade head
uvicorn main:app --reload --port 8000
```

```bash
cd frontend
npm ci
npm run dev
```

Frontend berjalan di `http://localhost:3000`. Semua bentuk baku tampilan ada di `/katalog`, hanya saat pengembangan.

## Claude Code cloud session

Hook `.claude/hooks/session-start.sh` berjalan otomatis di awal sesi cloud
(`CLAUDE_CODE_REMOTE=true`): menyalakan PostgreSQL, memasang dependency Python
(dengan `constraints.txt`) dan frontend (`npm ci`) kalau file dependency berubah, lalu
menjalankan `alembic upgrade head`. Hook tidak pernah menggagalkan sesi; langkah yang gagal
tampil sebagai `WARN` dengan log di `$TMPDIR/insightsphere-session-start.log`
(default `/tmp/`).

Kalau perlu dijalankan manual:

```bash
service postgresql start
```

```bash
cd backend && alembic upgrade head
```

## Test dan lint

Perintah verifikasi yang dipakai sebelum klaim selesai (juga dijalankan CI):

```bash
cd backend && python3 -m pytest tests -q && ruff check . --select E,F
```

```bash
cd frontend && npm ci && npm run typecheck && npm run lint
```

Catatan:

- Test unit backend memakai SQLite in-memory. Test di `backend/tests/integration/` butuh
  Postgres sungguhan lewat `INTEGRATION_DATABASE_URL`
  (default `postgresql+psycopg2://postgres:root@localhost:5433/postgres`) dan otomatis di-skip
  kalau Postgres tidak bisa dihubungi.
- Test statis/UI frontend (node:test):

  ```bash
  cd frontend && node --experimental-strip-types --test --test-isolation=none tests/integration/*.test.mjs tests/ui/*.test.mjs tests/*.test.mjs
  ```

  Perintah ini butuh Node 24 (versi yang dipakai CI). Node 20 dan 22 belum mengenal
  `--test-isolation=none`; di Node 22 pakai `--experimental-test-isolation=none`.
- Test end-to-end Playwright: `cd frontend && npm run test:e2e`.

## Git hook (opsional)

```bash
git config core.hooksPath .githooks
```

Pre-commit menjalankan typecheck frontend, `ruff`, dan pytest smoke sesuai file yang di-stage.
Hook hanya memeriksa, tidak mengubah file. Untuk mematikannya:

```bash
git config --unset core.hooksPath
```

## Deploy staging

Backend di Railway, frontend di Vercel, dan PostgreSQL di Neon, semuanya paket gratis tanpa kartu.
Paket gratis Railway memilih sendiri lokasi servernya (sekarang California), jadi database diletakkan di wilayah Neon
terdekat (sekarang Oregon). Nilai rahasia hanya diisi di dashboard masing-masing layanan, jangan di-commit.
Kerjakan urut, karena selama tabel pengguna kosong siapa pun bisa mendaftar sebagai admin pertama.

**1. Database (Neon).** Buat project di wilayah yang dekat dengan server, tekan Connect, matikan **Connection pooling**,
lalu salin connection string-nya. Alamat dengan `-pooler` bisa menggagalkan migrasi. Dari folder `backend/`,
dengan virtual env aktif (PowerShell):

```powershell
$env:DATABASE_URL = "$(Get-Clipboard -Raw)".Trim()
```

```powershell
alembic upgrade head
```

```powershell
python -m scripts.create_admin <username>
```

```powershell
python -m scripts.demo_data --mark-demo
```

Perintah pertama mengambil connection string yang baru disalin tanpa menampilkannya. Yang kedua membuat
tabel. Yang ketiga membuat admin pertama; PIN 6 angkanya ditanya dua kali dan tidak ditampilkan, lalu verifikasi 2 langkah dipasang saat ia pertama masuk. `--promote` hanya untuk
menjadikan user yang sudah ada admin, atau untuk admin yang kehilangan HP dan semua kode cadangannya:
PIN-nya diganti dan verifikasi 2 langkahnya dipasang ulang. Yang keempat menandai
database yang masih kosong ini sebagai demo dan mengisinya dengan data contoh. Tutup terminalnya
setelah selesai, supaya perintah lain tidak memakai database staging.

**2. Backend (Railway).** Buat layanan dari repo ini, cabang `main`, lalu isi di Settings:

| Pengaturan | Nilai |
| --- | --- |
| Root Directory | `/backend` (Dockerfile di dalamnya terpakai sendiri) |
| Custom Start Command | `sh scripts/start_server.sh` |
| Healthcheck Path | `/health` |
| Wait for CI | Nyala |
| Public Networking | Generate Domain |

Variabelnya diisi di tab Variables:

| Variabel | Nilai |
| --- | --- |
| `APP_ENV` | `staging` |
| `FRONTEND_URL` | Alamat tampilan di Vercel, tanpa garis miring di akhir |
| `DATABASE_URL` | Connection string Neon, tanpa `-pooler` |
| `SECRET_KEY` | Acak, minimal 32 karakter |
| `PROXY_SHARED_SECRET` | Acak, minimal 32 karakter, berbeda dari `SECRET_KEY` |
| `FONNTE_TOKEN` | Token perangkat Fonnte untuk WhatsApp antrian. Boleh kosong: pesan hanya dicatat dan dikirim pegawai lewat tombol Kabari |

Migrasi berikutnya jalan sendiri setiap server dinyalakan (`scripts/start_server.sh`), dan versi baru
di-deploy setelah CI di `main` lulus. Server tidur setelah 5–10 menit tidak dipakai, dan permintaan pertama
sesudahnya menunggu sekitar 20 detik. Kalau jatah $5 per bulan habis, server berhenti sampai bulan berikutnya.

Email (undangan dan Lupa PIN) baru terkirim kalau `SMTP_HOST`, `SMTP_USER`, dan `SMTP_PASSWORD` ditambahkan di
Railway. Tanpa itu backend mencatat peringatan saat menyala, dan tautannya disalin dari halaman Pengguna.

**3. Frontend (Vercel).** Root directory `frontend`, install `npm ci`, build `npm run build`. Isi
variabel ini, lalu deploy ulang:

| Variabel | Nilai |
| --- | --- |
| `BACKEND_INTERNAL_URL` | Alamat service di Railway, dengan `https://` |
| `PROXY_SHARED_SECRET` | Sama dengan di Railway, tanpa awalan `NEXT_PUBLIC_`. Kalau kosong atau beda, batas 5 login per menit dibagi semua pengguna, dan log mencatatnya |
| `IMAGE_HOSTS` | Boleh kosong. Host foto barang dan foto profil, dipisah koma, misalnya `gambar.toko.id`. Isi nilai yang sama di Railway |

**4. Data demo tiap malam (GitHub).** Isi secret `DEMO_DATABASE_URL` (Settings, Secrets and variables,
Actions) dengan connection string yang sama. Workflow "Data demo" mengembalikan data ke awal setiap
malam, dan bisa dijalankan manual dari tab Actions. Jadwalnya pukul 00.17 WIB, tetapi GitHub sering
terlambat 3–7 jam. Tanpa secret itu, tidak ada yang berubah.

Workflow yang sama lalu menghitung perkiraan AI (`python -m scripts.ai_batch`). Datanya dimuat sekali dari
laptop: unduh "Store Sales - Time Series Forecasting" dari Kaggle, ekstrak ke
`backend/store-sales-time-series-forecasting/` (tidak ikut ter-commit), isi `DATABASE_URL` seperti langkah 1, lalu:

```powershell
python -m scripts.load_favorita store-sales-time-series-forecasting
```

Tanpa data itu, langkah AI dilewati dan data demo tetap dibuat. Modelnya sudah ada di repo; melatih ulang
memakai data yang sama (`--device cuda` kalau ada GPU NVIDIA):

```powershell
python -m scripts.train_favorita store-sales-time-series-forecasting
```

Setelah dilatih ulang, ganti angka acuan `GOLDEN` di `tests/domains/test_ai_batch.py`.

**5. Cek setelah deploy:**

- `/health` di Railway menjawab 200 dengan `"database":"connected"`.
- Halaman login di Vercel menampilkan tombol demo, dan login admin berhasil.
- Login dengan PIN salah tidak menampilkan detail error internal.
- Skenario di [`SPEC.md`](SPEC.md) bagian 1 berjalan.

**6. Kalau harus mundur.** Pakai rollback deployment di Vercel dan Railway. Untuk database, buat
restore point di Neon sebelum migrasi dan kembali ke sana. Pakai `alembic downgrade` hanya kalau
migrasinya aman untuk data.
