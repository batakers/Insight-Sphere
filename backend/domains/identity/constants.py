"""Canonical identity role constants.

Values mirror the frontend role contract in `frontend/src/app/domain/constants.ts`.
"""
from datetime import timedelta

ROLE_ADMIN = "admin"
ROLE_OWNER = "owner"
ROLE_INVENTORY_MANAGER = "inventory_manager"
ROLE_CASHIER = "cashier"

ROLE_VALUES = (
    ROLE_ADMIN,
    ROLE_OWNER,
    ROLE_INVENTORY_MANAGER,
    ROLE_CASHIER,
)

ADMIN_OWNER_ROLES = (ROLE_ADMIN, ROLE_OWNER)
STORE_SCOPED_ROLES = (ROLE_CASHIER, ROLE_INVENTORY_MANAGER)
# Boleh membuka Inventaris, mengubah barang, mencatat stok, dan melihat harga modal serta nilai stok
# (SPEC 4.6; frontend ROLE_SETS.inventoryAccess).
STOCK_ROLES = (*ADMIN_OWNER_ROLES, ROLE_INVENTORY_MANAGER)
# Boleh menyetujui diskon dan refund di layar kasir (SPEC 4.1), jadi punya PIN persetujuan.
APPROVER_ROLES = STOCK_ROLES

# ---- Batas percobaan gagal per username ----
# (jumlah gagal, dalam waktu): terkunci selama salah satunya terpenuhi, dari IP mana pun.
# Kuncinya makin lama kalau tebakannya diteruskan, jadi paling banyak 30 tebakan sehari.
# Dihitung dari tabel login_activities (lihat domains.identity.repository).
LOGIN_LOCK_TIERS = (
    (10, timedelta(minutes=15)),
    (20, timedelta(hours=6)),
    (30, timedelta(hours=24)),
)

# PIN atasan salah saat menyetujui di layar kasir (domains.identity.supervisor). Dicatat dua kali:
# atas nama atasannya, dan atas nama akun yang mengetik. Yang terkunci adalah akun yang mengetik;
# atasannya baru terkunci setelah tebakan dari banyak akun mencapai batas sehari.
SUPERVISOR_APPROVAL_FAILED_REASON = "supervisor_approval_failed"
APPROVAL_GUESS_REASON = "approval_guess"
MAX_APPROVAL_FAILURES_PER_DAY = 100
APPROVER_LOCK_TIERS = ((MAX_APPROVAL_FAILURES_PER_DAY, timedelta(hours=24)),)

GRANT_REAUTH_FAILED_REASON = "grant_reauth_failed"
EMAIL_TAKEN_REASON = "email_taken"
APPROVAL_PIN_REAUTH_FAILED_REASON = "approval_pin_reauth_failed"

# `failure_reason` di riwayat masuk yang dihitung sebagai percobaan gagal. Tiap kelompok
# dihitung sendiri, jadi orang yang menebak di halaman Masuk tidak bisa menghalangi
# pemilik akun yang sesinya masih terbuka, atau persetujuan di layar kasir.
# "awaiting_2fa" (PIN benar, menunggu kode) dan LOGIN_LOCKED_REASON tidak dihitung,
# jadi percobaan saat terkunci tidak memperpanjang kunci.
SIGN_IN_FAILURE_REASONS = (
    "user_not_found",
    "invalid_pin",
    "user_inactive",
    "invalid_2fa_code",
)
# PIN atau kode yang diminta lagi di sesi yang sudah masuk.
CONFIRM_FAILURE_REASONS = (
    "change_password_invalid_pin",
    "2fa_disable_failed",
    # R9: PIN (dan kode) untuk ganti email, PIN di langkah 2 aktivasi 2FA.
    "email_reauth_failed",
    "2fa_setup_failed",
    # T12-04: PIN sebelum memberi hak pemilik atau admin, dan mencoba email akun lain di Profil.
    GRANT_REAUTH_FAILED_REASON,
    EMAIL_TAKEN_REASON,
    APPROVAL_PIN_REAUTH_FAILED_REASON,
)
APPROVAL_FAILURE_REASONS = (SUPERVISOR_APPROVAL_FAILED_REASON,)
LOGIN_LOCKED_REASON = "too_many_attempts"
AWAITING_CODE_REASON = "awaiting_2fa"
# Baris SUCCESS tanpa user_id yang mengosongkan semua hitungan: kunci dibuka admin/pemilik, atau
# PIN-nya baru. Masuk yang berhasil tidak mengosongkannya, supaya penebak tidak mendapat jatah baru.
LOGIN_UNLOCK_REASON = "admin_unlock"
PIN_CHANGED_REASON = "pin_changed"
LOGIN_CLEARING_REASONS = (LOGIN_UNLOCK_REASON, PIN_CHANGED_REASON)

# Percobaan masuk yang gagal dihapus setelah ini (SPEC 4.12). PIN salah di sesi yang sudah masuk,
# seperti persetujuan di kasir, bukan percobaan masuk dan tetap disimpan.
FAILED_LOGIN_RETENTION = timedelta(days=90)
FORGOTTEN_LOGIN_REASONS = (*SIGN_IN_FAILURE_REASONS, LOGIN_LOCKED_REASON)

# ---- Lupa PIN ----
# Jarak antar email untuk satu akun. Setelah PIN_RESETS_PER_DAY kali dalam sehari jaraknya satu
# jam, sama dengan umur tautannya, jadi pemilik akun selalu punya tautan yang masih berlaku.
PIN_RESET_INTERVAL = timedelta(minutes=2)
PIN_RESETS_PER_DAY = 5
PIN_RESET_SLOW_INTERVAL = timedelta(hours=1)
