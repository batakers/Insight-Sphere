# InsightSphere

Sistem Point of Sale (POS) untuk UMKM multi-cabang dengan fokus pada keamanan kas
(cash management) dan inteligensi stok (prediksi permintaan + penjelasan AI/XAI).

- **Backend:** Python 3.12, FastAPI, SQLAlchemy 2.1 + Alembic, PostgreSQL (driver psycopg2),
  Redis + Celery, model ML (XGBoost, LightGBM, SHAP). Kode domain di `backend/domains/<domain>/`.
- **Frontend:** Next.js (App Router) di `frontend/`.
- **Tujuan, aturan bisnis, dan urutan kerja:** [`SPEC.md`](SPEC.md).
- **Pedoman untuk AI agent:** [`AGENTS.md`](AGENTS.md).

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

Isi `SECRET_KEY`, lalu sesuaikan password di `DATABASE_URL` dengan `POSTGRES_PASSWORD` di
`docker-compose.yml`. Postgres dipublikasikan di host port **5433**. URL `postgresql://` tanpa
driver otomatis dipakai dengan psycopg2 (`postgresql+psycopg2://`).

Frontend: salin `frontend/.env.local.example` menjadi `frontend/.env.local`.

### 2a. Semua lewat Docker Compose

```bash
docker compose up --build
```

```bash
docker compose exec api alembic upgrade head
```

API berjalan di `http://localhost:8000` (health check: `/health`). Worker Celery ikut berjalan.

### 2b. Database di Docker, backend dan frontend di host

```bash
docker compose up -d db redis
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

Frontend berjalan di `http://localhost:3000`.

## Claude Code cloud session

Hook `.claude/hooks/session-start.sh` berjalan otomatis di awal sesi cloud
(`CLAUDE_CODE_REMOTE=true`): menyalakan PostgreSQL dan Redis, memasang dependency Python
(dengan `constraints.txt`) dan frontend (`npm ci`) kalau file dependency berubah, lalu
menjalankan `alembic upgrade head`. Hook tidak pernah menggagalkan sesi; langkah yang gagal
tampil sebagai `WARN` dengan log di `$TMPDIR/insightsphere-session-start.log`
(default `/tmp/`).

Kalau perlu dijalankan manual:

```bash
service postgresql start && service redis-server start
```

```bash
cd backend && alembic upgrade head
```

## Test dan lint

Perintah verifikasi yang dipakai sebelum klaim selesai (juga dijalankan CI):

```bash
cd backend && python3 -m pytest tests --ignore=tests/manual -q && ruff check . --select E,F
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

Backend di Render, frontend di Vercel, PostgreSQL di Neon, Redis di Upstash. Nilai rahasia hanya
diisi di dashboard masing-masing layanan, jangan di-commit.

**1. Backend (Render, Docker).** Root directory `backend`, health check `/health` (lihat `render.yaml`).

| Variabel | Nilai |
| --- | --- |
| `APP_ENV` | `staging` |
| `DATABASE_URL` | Connection string Neon |
| `SECRET_KEY` | Nilai acak, minimal 32 karakter |
| `REDIS_URL` | URL Upstash |
| `FRONTEND_URL` | URL Vercel |

**2. Migrasi database.** Arahkan `DATABASE_URL` ke Neon, lalu jalankan:

```bash
cd backend && alembic upgrade head
```

**3. Frontend (Vercel).** Root directory `frontend`, install `npm ci`, build `npm run build`.
Isi `BACKEND_INTERNAL_URL` dan `NEXT_PUBLIC_API_URL` dengan URL Render, dan
`NEXT_PUBLIC_ENABLE_QUERY_DEVTOOLS` dengan `false`.

**4. Cek setelah deploy:**

- `/health` di Render menjawab 200 dengan `"database":"connected"`.
- Halaman login di Vercel terbuka, dan login dengan akun khusus staging berhasil.
- Login dengan password salah tidak menampilkan detail error internal.
- Skenario di [`SPEC.md`](SPEC.md) bagian 1 berjalan.

**5. Kalau harus mundur.** Pakai rollback deployment di Vercel dan Render. Untuk database, buat
restore point di Neon sebelum migrasi dan kembali ke sana. Pakai `alembic downgrade` hanya kalau
migrasinya aman untuk data.
