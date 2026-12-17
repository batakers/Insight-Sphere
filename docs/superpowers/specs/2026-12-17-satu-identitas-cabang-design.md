# Satu Identitas Cabang — Design

- **Tanggal:** 17 Desember 2026
- **Rencana:** `docs/superpowers/plans/2026-12-16-opsi-a-penyelesaian.md`, PR 2
- **Status:** **diputuskan: Opsi A** (user, 17 Desember 2026). Implementasi belum dimulai; lihat bagian 8.

## 1. Ringkasan

- Hari ini satu cabang punya **empat** representasi:
  - `stores.store_nbr` (integer);
  - `stores.id` (UUID);
  - `branches.id` (UUID);
  - UUID palsu di `cash_sessions.store_id`.
- Tidak ada tabel yang merujuk `branches.id`, jadi cabang yang dikelola lewat halaman Pengaturan tidak terhubung ke data mana pun.
- **Cabang baru yang dibuat lewat UI belum bisa berjualan.**
  - Stok (`inventory`) wajib punya baris `stores` dengan `store_nbr` yang sama (FK).
  - Checkout mencari baris `stores` itu juga.
  - Membuat cabang tidak pernah membuat baris `stores`.
- `store_nbr` sudah menjadi kunci bisnis de facto: dipakai di JWT, pembatasan akses per toko, stok, filter laporan, dan hampir semua halaman frontend.
- Model ML memakai `store_nbr` sebagai fitur, dengan nilai 1–54 dari data Kaggle.
- **Rekomendasi: Opsi A.**
  - `store_nbr` jadi kunci bisnis resmi dan `branches` jadi tabel master cabang.
  - `stores` dikembalikan ke perannya sebagai data Kaggle untuk ML, dengan pemetaan eksplisit cabang → toko Kaggle.
  - Perubahan untuk JWT dan frontend paling kecil.

## 2. Kondisi sekarang (hasil audit)

### 2.1 Representasi cabang

| Representasi | Disimpan di | Asal nilai | Catatan |
|---|---|---|---|
| `store_nbr` (int) | `stores` (unik), `branches` (unik), `users`, `user_invites`, `inventory`, `audit_events`, `report_exports`, `ai_prediction_logs`, `ai_model_metrics`, `ml_feature_store`, `feature_flags`, `sales_transactions` | Diketik admin saat membuat cabang/user; data Kaggle | Kunci yang paling banyak dipakai |
| `stores.id` (UUID) | `transactions.branch_id`, `ai_prediction_logs.branch_id` (hanya baris anomali) | `resolve_branch_id` di `backend/domains/sales/service.py:64-80` | Kolom bernama `branch_id` tapi isinya id `stores` |
| `branches.id` (UUID) | Hanya tabel `branches` | Dibuat oleh `POST /branches` | Dipakai hanya oleh CRUD cabang di UI |
| UUID palsu | `cash_sessions.store_id` | `storeIdFromNbr` di `frontend/src/app/lib/finance-client.ts:49-50` (`00000000-…-0000000000NN`) | Bukan `stores.id`, bukan `branches.id` |

### 2.2 Relasi di database

| Kolom | FK ke | Catatan |
|---|---|---|
| `inventory.store_nbr` | `stores.store_nbr` | `UNIQUE(product_id, store_nbr)` |
| `audit_events.store_nbr` | `stores.store_nbr` | Nullable |
| `sales_transactions.store_nbr` | `stores.store_nbr` | Data histori Kaggle |
| `ml_feature_store.store_nbr` | `stores.store_nbr` | Fitur ML, `UNIQUE(store_nbr, family, date)` |
| `feature_flags.store_nbr` | `stores.store_nbr` | Model tidak dipakai kode mana pun |
| `branches.store_nbr` | **tidak ada FK** | Unik, NOT NULL, **bisa diubah** lewat `PATCH /branches/{id}` (`backend/domains/branches/service.py:222`) |
| `users.store_nbr`, `user_invites.store_nbr` | **tidak ada FK** | Tidak divalidasi terhadap `stores` maupun `branches` |
| `transactions.branch_id` | **tidak ada FK** | Berisi `stores.id` |
| `cash_sessions.store_id` | **tidak ada FK** | UUID palsu dari frontend |
| `report_exports.store_nbr`, `ai_prediction_logs.*`, `ai_model_metrics.store_nbr` | **tidak ada FK** | FK `ai_model_metrics` sengaja dibuang oleh `scripts/alter_db.py` |

Tabel `stores` hanya diisi oleh dua seed:

- `backend/scripts/seed.py`, yang memuat 54 toko dari `stores.csv` Kaggle;
- `backend/domains/inventory/seed.py`, yang membuat toko demo nomor 1.

Migrasi `branches` (`e5f6a7b8c9d0`) tidak mengisi `branches` dari `stores`.

Database dev di sesi cloud kosong (hanya hasil migrasi). Jumlah data nyata perlu dicek di laptop atau staging; query-nya ada di lampiran.

### 2.3 Pemakaian per area

- **JWT dan otorisasi.**
  - Token berisi klaim `store_nbr` dari `users.store_nbr` (`backend/domains/identity/router.py:45`).
  - `require_store_access` (`backend/core/security.py:47`) membandingkan integer `store_nbr`. Fungsi ini dipakai oleh `/inventory/stock` dan `/inventory/stock/summary`.
  - Checkout (PR #4) memakai aturan yang sama: kasir dan inventory manager hanya boleh mencatat untuk `store_nbr` di token.
  - `branches` membatasi akses dengan `store_nbr` juga (`_scope_store_nbr`).
- **Penjualan.**
  - Checkout menerima `store_nbr` (frontend hanya mengirim ini, `frontend/src/app/hooks/useCheckout.ts:65`).
  - Backend menerjemahkannya ke `stores.id` untuk disimpan di `transactions.branch_id`.
  - Ringkasan per toko melakukan join balik `Transaction.branch_id == Store.id` (`backend/domains/sales/repository.py:60`, `backend/domains/reporting/service.py:395`).
- **Stok.** Semua query `inventory` memfilter `store_nbr`.
- **Dashboard.**
  - Pembanding cabang mengambil daftar dari **`stores`** (maksimal 12 baris), bukan `branches` (`backend/domains/dashboard/service.py:46-75`).
  - Filter cabang di `DashboardPage` memakai `store_nbr` dari hasil itu.
- **Laporan.** Filter dan export memakai `store_nbr`.
- **Finance.**
  - Sesi kas memakai `store_id` UUID palsu.
  - Audit event selalu memakai `store_nbr=1` (`backend/domains/finance/service.py:36,69,107`).
- **Frontend.**
  - 23 file di `frontend/src` dan `frontend/app` memakai `store_nbr`/`storeNbr`. Hampir semua halaman mengirim `user.storeNbr` sebagai filter.
  - Hanya `StoreSettingsPanel` (daftar dari `/branches`) yang memakai `branches.id`, dan hanya untuk PATCH/DELETE.
  - `BranchFormModal` meminta `store_nbr` sebagai input angka bebas.
  - Tidak ada UI yang memanggil `GET /stores`.
- **ML.**
  - `store_nbr` adalah fitur kategorikal (`backend/domains/intelligence/stock_predictor_config.py:9-10,36-37`).
  - Encoder di `artifacts_aggressive/` di-fit pada `store_nbr` Kaggle 1–54.
  - Training dan feature store hanya membaca `sales_transactions` dan `stores` Kaggle.
  - Transaksi POS hanya dipakai untuk proporsi disaggregation dan anomaly detector. Anomaly detector mengelompokkan per `transactions.branch_id`, jadi per `stores.id`.
- **Skala.**
  - `store_nbr` muncul di 79 file backend non-test (34 di antaranya ML/intelligence) dan 14 file test backend.
  - `branch_id` muncul di 20 file backend non-test.

### 2.4 Masalah nyata yang ditimbulkan

1. **Cabang baru tidak operasional.** Contoh: cabang dengan `store_nbr` 101 dibuat lewat UI, padahal 101 tidak ada di `stores`. Akibatnya:
   - stok tidak bisa dibuat (FK `inventory.store_nbr`);
   - checkout gagal 400 `Store number 101 not found`;
   - cabang itu tidak muncul di pembanding cabang dashboard.
2. **Mengubah `store_nbr` cabang memindahkan semua datanya diam-diam.** PATCH `store_nbr` 3 → 4 membuat cabang itu "memiliki" stok, transaksi, dan user milik toko 4. User yang masih ber-`store_nbr` 3 tidak lagi terhitung saat cabang dinonaktifkan (`backend/domains/branches/service.py:269`).
3. **User bisa ditugaskan ke toko yang tidak ada.** Tidak ada FK dan tidak ada validasi di `users.store_nbr` maupun `user_invites.store_nbr`.
4. **Tiga sumber nama/daftar cabang:**
   - `branches` untuk halaman Pengaturan;
   - `stores` untuk dashboard ("Cabang {store_nbr}");
   - teks bebas di `UserManagementPage`.
5. **Kolom `transactions.branch_id` menyesatkan.** Namanya `branch_id` tapi isinya `stores.id`, tanpa FK. Komentar di `backend/tests/manual/test_offline_sync.py:38` bahkan menyebut FK ke `branches.id`, padahal tidak ada.
6. **Sesi kas tidak bisa dikaitkan ke cabang** (UUID palsu), dan audit finance selalu tercatat untuk toko 1.
7. **ML diam-diam menganggap `store_nbr` cabang = nomor toko Kaggle.** Cabang dengan nomor di luar 1–54 jatuh ke nilai fallback encoder.

## 3. Tujuan

- Satu kunci cabang yang dipakai semua tabel operasional, dijaga FK.
- Satu tabel master cabang, dan cabang yang dibuat di UI langsung bisa punya stok, user, dan transaksi.
- Kunci cabang tidak bisa berubah diam-diam.
- Hubungan cabang ke data ML (toko Kaggle) dibuat eksplisit.
- Migrasi bertahap tanpa kehilangan data: Alembic dengan backfill → backend → frontend, tiap tahap dengan test.

**Bukan tujuan:**

- Mengubah cara training ML atau melatih ulang model.
- Memperbaiki semua celah otorisasi yang ditemukan (bagian 9).
- Multi-tenant (lebih dari satu usaha dalam satu database).

## 4. Prinsip yang sama di semua opsi

- `stores` tetap tabel data Kaggle (read-only, sesuai `2026-06-15-branch-management-mvp-design.md`), kecuali di Opsi C.
- `sales_transactions`, `ml_feature_store`, dan `feature_flags` tetap merujuk `stores.store_nbr`.
- Backfill hanya membuat cabang untuk `store_nbr` yang benar-benar dipakai data operasional (inventory, users, undangan, transaksi, sesi kas). Dengan begitu daftar cabang tidak dipenuhi 54 toko Kaggle.
- Setiap migrasi Alembic idempotent dan punya `downgrade`.

## 5. Opsi

### Opsi A — `store_nbr` jadi kunci bisnis resmi, `branches` jadi master (rekomendasi)

**Model data target**

- `branches.store_nbr`:
  - tetap unik dan NOT NULL;
  - menjadi target FK untuk semua tabel operasional;
  - **tidak bisa diubah** setelah dibuat (PATCH menolak dengan 409/422).
- FK baru ke `branches.store_nbr`:
  - `inventory.store_nbr` (FK pindah dari `stores`);
  - `audit_events.store_nbr` (FK pindah dari `stores`);
  - `users.store_nbr`, `user_invites.store_nbr`, `report_exports.store_nbr`.
- `transactions`: tambah kolom `store_nbr` (NOT NULL, FK `branches.store_nbr`) sebagai kunci cabang. `branch_id` (isi `stores.id`) dipertahankan satu rilis untuk kompatibilitas, lalu dihapus.
- `cash_sessions`: `store_id` palsu diganti `store_nbr` (FK `branches.store_nbr`).
- Kolom baru `branches.ml_store_nbr` (nullable, FK `stores.store_nbr`): toko Kaggle yang polanya dipakai untuk prediksi cabang ini.

**Migrasi data (Alembic, satu revisi backfill)**

1. Buat baris `branches` untuk setiap `store_nbr` yang dipakai di `inventory`, `users`, `user_invites`, `cash_sessions` (dari UUID palsu), dan `transactions` (lewat `stores.id`), kalau belum ada. Isi default: nama "Cabang {n}", kode "AUTO-{n}", alamat "-". Cabang yang hanya dipakai user atau undangan dibuat nonaktif supaya ditinjau admin, nomor ≤ 0 dilewati, dan filter export laporan tidak dianggap cabang.
2. Isi `branches.ml_store_nbr = store_nbr` kalau nomor itu ada di `stores`.
3. Isi `transactions.store_nbr` dari `stores.store_nbr` lewat `branch_id = stores.id`.
4. Isi `cash_sessions.store_nbr` dari 12 digit terakhir UUID palsu. Kalau ternyata `stores.id`, ambil lewat join.
5. Pindahkan dan tambah FK setelah backfill. Kalau ada baris yang tidak bisa dipetakan, migrasi gagal dengan pesan jelas; jangan dihapus diam-diam.

**API**

- Kontrak `store_nbr` yang ada tetap.
- `POST /transactions`:
  - `branch_id` di body tidak dipakai lagi; kalau dikirim, divalidasi sama dengan aturan sekarang;
  - respons menambah `store_nbr`.
- `POST /branches`:
  - membuat cabang yang langsung bisa punya stok;
  - mengisi `ml_store_nbr` opsional.
- `PATCH /branches/{id}` menolak perubahan `store_nbr`.
- Pembanding cabang di dashboard membaca `branches` (aktif), dengan nama cabang.
- `POST /finance/cash-sessions/open` menerima `store_nbr`. `store_id` diterima satu rilis untuk transisi.

**JWT dan otorisasi**

- Tidak berubah: klaim `store_nbr`, `require_store_access`, dan aturan checkout PR #4.
- Membuat atau mengubah user memvalidasi bahwa `store_nbr` adalah cabang aktif.

**Frontend (perkiraan 5–8 file)**

- `BranchFormModal`: `store_nbr` read-only saat edit; tambah pilihan toko referensi ML.
- `DashboardPage`: filter dan pembanding pakai nama cabang dari respons baru.
- `finance-client.ts`: hapus `storeIdFromNbr`, kirim `store_nbr`.
- Form user/undangan: dropdown cabang dari `/branches`, bukan angka bebas.
- Halaman lain tidak berubah karena sudah memakai `store_nbr`.

**ML**

- Training, encoder, artifact, dan feature store tidak berubah.
- Pemetaan cabang → toko Kaggle lewat `branches.ml_store_nbr`.
- Saat menulis `ai_prediction_logs` untuk cabang, `model_runner` memakai `store_nbr` cabang, dengan fitur dari `ml_store_nbr`.
- `PrediksiStokPage`, export PREDICTION, dan filter lain yang sudah memakai `store_nbr` tetap jalan.
- Anomaly detector mengelompokkan per `transactions.store_nbr`, bukan `stores.id`.

**Test**

- Test migrasi (`backend/tests/integration/test_alembic_upgrade.py`) dengan data contoh untuk setiap langkah backfill.
- Cabang baru bisa diberi stok dan dipakai checkout.
- PATCH `store_nbr` ditolak.
- User tidak bisa ditugaskan ke cabang yang tidak ada.
- Test yang memakai `branch_id == stores.id` disesuaikan: `test_checkout_integrity.py`, `test_dashboard.py`.

**Urutan PR:**

1. Migrasi + backfill + FK.
2. Backend: `branches`, sales, dashboard, finance, identity, `model_runner`.
3. Frontend.
4. Hapus `transactions.branch_id` dan `cash_sessions.store_id` setelah satu rilis.

**Kelebihan**

- Paling sedikit perubahan: JWT tetap, dan sebagian besar frontend serta query backend tetap.
- Memperbaiki masalah 1–7 di bagian 2.4.
- ML tetap jalan dengan pemetaan eksplisit.

**Kekurangan dan risiko**

- `store_nbr` jadi permanen dan bermakna bisnis; penomoran dikelola manual oleh admin.
- Cabang yang nomornya kebetulan sama dengan toko Kaggle otomatis dipetakan ke toko itu kecuali diubah. Ini bisa diterima tapi harus terlihat di UI.
- Selama transisi ada dua kolom cabang di `transactions`.

### Opsi B — `branches.id` (UUID) jadi kunci tunggal, `store_nbr` hanya untuk ML

**Model data target**

- Semua tabel operasional memakai `branch_id UUID` dengan FK ke `branches.id`:
  - `inventory`, dengan `UNIQUE(product_id, branch_id)`;
  - `users`, `user_invites`;
  - `transactions`, yang dipindah dari `stores.id`;
  - `cash_sessions`, sebagai pengganti `store_id`;
  - `audit_events`, `report_exports`;
  - `ai_prediction_logs`, yang kolomnya sudah ada.
- `branches.store_nbr` diganti nama menjadi `ml_store_nbr` (nullable, FK `stores.store_nbr`) dan hanya dipakai ML.
- Kolom `store_nbr` di tabel operasional dihapus setelah transisi.

**Migrasi data**

- Sama seperti Opsi A langkah 1 (buat `branches` untuk setiap `store_nbr` yang dipakai).
- Isi `branch_id` di setiap tabel operasional dengan join `store_nbr` → `branches.id`.
- Untuk `transactions`, jalurnya `stores.id` → `stores.store_nbr` → `branches.id`.
- Ganti constraint `inventory`, pindahkan FK, lalu hapus kolom lama di revisi terpisah.

**API**

- Setiap parameter `store_nbr` (query atau body) diganti `branch_id`:
  - `/inventory/stock`, `/inventory/stock/summary`;
  - `/dashboard/overview`, `/reporting/dashboard-stats`, `/reporting/export`;
  - `/transactions/summary`, `/transactions` (checkout);
  - `/api/analytics/*`, filter user, dan undangan.
- Selama transisi, keduanya diterima.

**JWT dan otorisasi**

- Klaim `store_nbr` diganti `branch_id`.
- `require_store_access` diganti `require_branch_access`, dengan aturan `branches` dan checkout ikut berubah.
- Satu rilis transisi menerbitkan kedua klaim.
- Setelah rilis, semua pengguna harus login ulang.

**Frontend (perkiraan 23+ file)**

- `AuthContext` (`user.branchId`), semua API client, semua halaman yang memfilter per toko, `useCheckout`, dan pemilih cabang.
- Ditambah test frontend yang memeriksa source.

**ML**

- Fitur tetap `store_nbr` Kaggle, diambil dari `branches.ml_store_nbr`.
- `ai_prediction_logs` dan filter prediksi memakai `branch_id`.
- `PrediksiStokPage` dan export PREDICTION ikut berubah.

**Urutan PR:**

1. Migrasi tambah kolom + backfill.
2. Backend menerima keduanya dan menulis keduanya.
3. JWT dua klaim.
4. Frontend pindah ke `branch_id`.
5. Hapus `store_nbr` dan klaim lama.

**Kelebihan**

- Kunci surrogate yang stabil; nomor cabang bebas diubah.
- Sesuai arah MVP 2026-06-15 ("branches source of truth").
- Pemisahan ML dan operasional paling bersih.

**Kekurangan dan risiko**

- Perubahan terbesar: kira-kira 45 file backend aplikasi, 23 file frontend, JWT, dan banyak test.
- Paling banyak PR dan paling tinggi risiko regresi; ada fase "dua kunci sekaligus" yang lama.
- Manfaat fungsionalnya untuk POS dengan sedikit cabang kecil dibanding Opsi A.

### Opsi C — Stopgap: struktur tetap, konsistensi dikunci

**Model data target**

- Setiap baris `branches` wajib punya baris `stores` dengan `store_nbr` yang sama: FK `branches.store_nbr` → `stores.store_nbr`.
- `POST /branches` membuat baris `stores` kalau belum ada (kota/provinsi dari alamat atau placeholder, `type` "OPS").
- `store_nbr` cabang tidak bisa diubah.
- `transactions.branch_id` diberi FK ke `stores.id`, sehingga artinya resmi menjadi "id toko".
- `cash_sessions.store_id` diisi `stores.id` asli, dengan backfill dari UUID palsu, dan diberi FK.
- FK baru `users.store_nbr` dan `user_invites.store_nbr` → `stores.store_nbr`.

**API, JWT, frontend, ML**

- API dan JWT tidak berubah, kecuali PATCH `store_nbr` ditolak.
- Frontend: hanya `BranchFormModal`, `finance-client.ts`, dan dashboard.
- ML tidak berubah. Baris `stores` baru tidak punya histori Kaggle, sehingga tidak punya fitur.

**Kelebihan**

- Paling murah: satu migrasi dan beberapa fungsi.
- Cabang baru langsung operasional.

**Kekurangan dan risiko**

- Melanggar keputusan MVP bahwa `stores` read-only: tabel dataset Kaggle bercampur dengan cabang operasional.
- Tetap ada tiga identitas (`branches.id`, `stores.id`, `store_nbr`), hanya saja konsisten.
- Feature engineering yang membaca semua `stores` ikut melihat baris operasional.
- Utang desain bertambah, dan pada akhirnya kemungkinan tetap butuh Opsi A atau B.

## 6. Perbandingan

| Kriteria | A: `store_nbr` + `branches` master | B: `branches.id` | C: stopgap |
|---|---|---|---|
| Cabang baru langsung operasional | Ya | Ya | Ya |
| Satu identitas cabang | Ya (`store_nbr`) | Ya (`branches.id`) | Tidak (tetap 3) |
| Perubahan JWT / login ulang | Tidak | Ya | Tidak |
| File backend aplikasi (perkiraan) | 12–18 | 45+ | 6–8 |
| File frontend (perkiraan) | 5–8 | 23+ | 3–4 |
| Jumlah PR (perkiraan) | 4 | 5–6 | 1–2 |
| Dampak ML | Kolom pemetaan, logika model tetap | Kolom pemetaan, filter prediksi pindah | Tidak ada |
| Nomor cabang bisa diubah | Tidak | Ya | Tidak |
| `stores` tetap murni data Kaggle | Ya | Ya | Tidak |

Angka file dan PR adalah perkiraan kasar dari audit, bukan estimasi kerja.

## 7. Rekomendasi

**Opsi A.** Alasannya:

- `store_nbr` sudah menjadi kunci bisnis di JWT, pembatasan akses, stok, laporan, dan hampir semua halaman. Opsi A meresmikan kenyataan itu dan menambah FK yang selama ini tidak ada, bukan memindahkan semuanya ke kunci baru.
- Semua masalah di bagian 2.4 selesai, tanpa login ulang dan dengan perubahan frontend kecil.
- Hubungan ke ML menjadi eksplisit (`ml_store_nbr`) tanpa melatih ulang model.
- Kalau nanti dibutuhkan kunci surrogate (misalnya multi-tenant), Opsi B tetap bisa dijalankan dari kondisi Opsi A. Setiap cabang sudah punya baris `branches` dengan `id`, jadi backfill-nya tinggal join `store_nbr`.

Opsi C hanya masuk akal kalau cabang baru harus bisa berjualan sangat cepat dan PR lanjutan ditunda.

## 8. Keputusan

1. **Opsi:** **A** — `store_nbr` jadi kunci bisnis resmi, `branches` jadi master (dipilih user, 17 Desember 2026).
2. **`store_nbr` tidak bisa diubah setelah cabang dibuat.** Mengikuti rancangan Opsi A. Kalau salah ketik, cabang dinonaktifkan lalu dibuat ulang.
3. **Pemetaan ML:**
   - `ml_store_nbr` diisi otomatis saat backfill kalau nomornya ada di `stores` (Opsi A, langkah migrasi 2).
   - Untuk cabang baru, defaultnya sama dan bisa diganti atau dikosongkan di form cabang.

   Poin 2 dan 3 adalah default rancangan Opsi A dan belum dikonfirmasi terpisah oleh user. Ubah di sini kalau ingin berbeda sebelum PR 2a dimulai.
4. **Data nyata:** belum diketahui. Sebelum migrasi PR 2a dijalankan di staging atau laptop dengan data, jalankan query di lampiran dan uji migrasinya pada salinan database.

### Urutan implementasi

Satu PR per sesi, masing-masing dengan test:

- **PR 2a — Migrasi + backfill + FK** (revisi Alembic `f6a7b8c9d0e1`).
  - Baris `branches` dibuat untuk setiap `store_nbr` yang belum punya cabang:
    - aktif kalau dipakai stok, transaksi, atau sesi kas;
    - nonaktif (ditinjau admin) kalau hanya dipakai user atau undangan;
    - nomor ≤ 0 dilewati, dan filter export laporan tidak dianggap cabang.

    `ml_store_nbr` juga diisi.
  - `transactions.store_nbr` (NOT NULL) diisi lewat `stores.id`; migrasi berhenti kalau ada transaksi yang tidak bisa dipetakan. Checkout langsung menulis kolom ini.
  - `cash_sessions.store_nbr` (nullable) diisi dari UUID palsu atau `stores.id`.
  - FK `inventory.store_nbr` dipindah ke `branches`. FK baru dari `transactions.store_nbr` dan `cash_sessions.store_nbr` ke `branches`, serta dari `branches.ml_store_nbr` ke `stores`.
  - **`store_nbr` cabang tidak bisa diubah** (`PATCH /branches/{id}` menjawab 409 `BRANCH_STORE_NBR_IMMUTABLE`). Aturan ini dimajukan dari PR 2b, karena setelah FK dipasang perubahan nomor menghasilkan error 500.
  - Test migrasi di `backend/tests/integration/test_alembic_upgrade.py`: upgrade → downgrade ke `e5f6a7b8c9d0` → isi data lama → upgrade, termasuk kasus transaksi yang tidak bisa dipetakan.
  - **Digeser ke PR 2b:**
    - FK `users`, `user_invites`, dan `report_exports` ke `branches`. Kode penulisnya belum memvalidasi `store_nbr`, jadi FK saja akan mengubah input salah menjadi error 500.
    - Pemindahan FK `audit_events` ke `branches`, karena audit finance masih memakai toko 1.
    - `cash_sessions.store_nbr` NOT NULL, karena API finance masih mengirim `store_id` palsu.
- **PR 2b — Backend** (revisi Alembic `a7b8c9d0e1f2`).
  - **Backfill ulang** untuk data yang ditulis setelah PR 2a:
    - `store_nbr` ≤ 0 di user dan undangan dikosongkan;
    - `cash_sessions.store_nbr` diisi dari UUID palsu, `stores.id`, atau toko kasirnya, lalu dijadikan NOT NULL (migrasi berhenti kalau ada sesi yang tidak bisa dipetakan);
    - cabang nonaktif dibuat untuk nomor yang hanya dipakai user, undangan, atau audit;
    - filter export laporan yang tidak dikenal dikosongkan.
  - **FK baru:** `users`, `user_invites`, dan `report_exports` ke `branches.store_nbr`. FK `audit_events` dipindah dari `stores` ke `branches`.
  - **Kolom lama dibuat nullable:** `transactions.branch_id` dan `cash_sessions.store_id`, keduanya akan dihapus di PR 2d.
  - **Checkout tidak lagi butuh baris `stores`.**
    - Cabang diambil dari `branches`.
    - `branch_id` kiriman client boleh berupa `branches.id` atau `stores.id` lama, dan harus milik cabang itu.
    - Admin boleh mengirim `branch_id` saja.
    - Respons memuat `store_nbr`.
  - **Pembaca transaksi** (ringkasan, laporan, dashboard, anomaly detector) memakai `transactions.store_nbr`. Pembanding cabang di dashboard menampilkan cabang aktif beserta namanya.
  - **Sesi kas:**
    - cabangnya disimpan di `store_nbr`: kasir/inventory manager memakai tokonya sendiri, sedangkan admin/owner memilih `store_nbr` (atau `store_id` lama);
    - cabang yang tidak dikenal atau nonaktif ditolak 400;
    - audit memakai cabang sesi, tidak lagi toko 1.
  - **Validasi cabang:**
    - user dan undangan hanya boleh ditugaskan ke cabang aktif yang ada (400 `CABANG_TIDAK_VALID`);
    - export laporan menolak filter cabang yang tidak dikenal.
  - **API cabang:** `ml_store_nbr` bisa diisi atau dikosongkan. Kalau tidak dikirim saat membuat cabang, terisi otomatis kalau nomornya ada di data Kaggle. Toko Kaggle yang tidak ada ditolak 400 `ML_STORE_NOT_FOUND`.
  - **ML:** prediksi per toko Kaggle disalin ke setiap cabang aktif yang `ml_store_nbr`-nya menunjuk toko itu, sebelum disaggregation. Prediksi toko Kaggle tanpa cabang tidak disimpan.
  - **Test:** engine SQLite bersama memeriksa FK, dan `backend/tests/factories.py` membuat cabang untuk fixture.
  - **Hasil review:**
    - checkout menolak cabang nonaktif (400 `CABANG_TIDAK_AKTIF`), dan undangan untuk cabang yang dinonaktifkan tidak bisa diterima;
    - petty cash di export laba-rugi mengikuti cabang sesi kas;
    - skor anomali cabang tidak ikut daftar dan export prediksi;
    - export SALES dan audit transaksi membawa `store_nbr`;
    - downgrade berhenti kalau ada transaksi cabang tanpa baris `stores`.
  - **Ditunda:**
    - peringatan kalau tidak ada cabang aktif yang punya `ml_store_nbr` (batch ML menyimpan 0 prediksi);
    - log nama user yang `store_nbr`-nya dikosongkan;
    - FK `NOT VALID` lalu `VALIDATE` untuk tabel besar;
    - aturan sesi kas saat kasir pindah cabang di tengah shift;
    - memperbaiki `store_nbr` audit finance lama (masih tercatat toko 1).
- **PR 2c — Frontend.**
  - `BranchFormModal`: `store_nbr` read-only saat edit, plus pilihan toko referensi ML.
  - Filter dan pembanding cabang di dashboard memakai nama cabang.
  - `finance-client.ts` memakai `store_nbr`.
  - Dropdown cabang di form user dan undangan.
- **PR 2d — Bersih-bersih (setelah satu rilis).** Hapus `transactions.branch_id` dan `cash_sessions.store_id`, serta field `branch_id` di request checkout.

## 9. Temuan sampingan (di luar keputusan ini)

Ditemukan selama audit. Sebaiknya jadi tugas terpisah, karena tidak bergantung pada pilihan opsi.

- **Endpoint tanpa login:**
  - `/api/analytics/predictions` dan `/api/analytics/metrics` (test `backend/tests/domains/test_intelligence.py` malah mengunci perilaku publik ini);
  - `/transactions/summary/today`;
  - endpoint finance `open`, `petty-cash`, `close`.
- **Filter toko tidak dibatasi per user:**
  - `/dashboard/overview`, `/reporting/dashboard-stats`, dan `/transactions/summary` menerima `store_nbr` apa pun dari user yang login;
  - `GET /transactions/` tidak dibatasi per toko;
  - export laporan hanya membatasi kasir, dan export SALES serta PROFIT_LOSS mengabaikan `store_nbr`.
- **Dashboard:** `store_nbr` yang tidak dikenal menghasilkan angka "hari ini" global, bukan kosong (`backend/domains/dashboard/service.py:39-43`).
- **Inventaris:**
  - `InventarisPage` memanggil `POST /inventory/stock` yang tidak ada di backend;
  - fallback-nya ke toko 1.
- **Halaman kasir sebagai admin** (tanpa `store_nbr`) memuat stok semua toko, sehingga produk tampil ganda.
- **ML:** `ai_model_metrics.store_nbr` selalu NULL, jadi metrik model kosong untuk user per toko; disaggregation mengabaikan `store_nbr`.

## Lampiran — cek data (read-only)

Jalankan di database lokal atau staging sebelum implementasi:

```sql
SELECT 'stores' AS t, count(*) FROM stores
UNION ALL SELECT 'branches', count(*) FROM branches
UNION ALL SELECT 'users per toko', count(*) FROM users WHERE store_nbr IS NOT NULL
UNION ALL SELECT 'inventory', count(*) FROM inventory
UNION ALL SELECT 'transactions', count(*) FROM transactions
UNION ALL SELECT 'cash_sessions', count(*) FROM cash_sessions;

-- store_nbr operasional yang belum punya baris branches
SELECT DISTINCT n FROM (
  SELECT store_nbr AS n FROM inventory
  UNION SELECT store_nbr FROM users WHERE store_nbr IS NOT NULL
  UNION SELECT store_nbr FROM user_invites WHERE store_nbr IS NOT NULL
  UNION SELECT s.store_nbr FROM transactions t JOIN stores s ON s.id = t.branch_id
) used
WHERE n NOT IN (SELECT store_nbr FROM branches)
ORDER BY n;

-- transaksi yang branch_id-nya tidak cocok dengan stores.id mana pun
SELECT count(*) FROM transactions t LEFT JOIN stores s ON s.id = t.branch_id WHERE s.id IS NULL;

-- cabang yang store_nbr-nya tidak ada di stores (tidak bisa punya stok hari ini)
SELECT b.store_nbr, b.name FROM branches b LEFT JOIN stores s ON s.store_nbr = b.store_nbr WHERE s.id IS NULL;
```
