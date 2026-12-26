"""Canonical identity role constants.

Values mirror the frontend role contract in `frontend/src/app/domain/constants.ts`.
"""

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

# ---- Batas percobaan masuk per username ----
# Setelah LOGIN_FAILURE_LIMIT percobaan gagal untuk username yang sama dalam
# LOGIN_FAILURE_WINDOW_MINUTES, /auth/login, /auth/login/verify-2fa,
# /auth/change-password, /auth/2fa/disable, /auth/2fa/setup/verify, ganti email di
# PATCH /auth/me, dan persetujuan diskon di layar kasir menjawab 429 dari IP mana pun.
# Baris SUCCESS (masuk berhasil, atau buka kunci oleh admin/pemilik) mengosongkan
# hitungan. Dihitung dari tabel login_activities (lihat domains.identity.repository).
LOGIN_FAILURE_LIMIT = 10
LOGIN_FAILURE_WINDOW_MINUTES = 15

# PIN atasan salah saat menyetujui diskon di layar kasir (domains.identity.supervisor).
SUPERVISOR_APPROVAL_FAILED_REASON = "supervisor_approval_failed"

GRANT_REAUTH_FAILED_REASON = "grant_reauth_failed"
EMAIL_TAKEN_REASON = "email_taken"

# `failure_reason` di riwayat masuk yang dihitung sebagai percobaan gagal.
# "awaiting_2fa" (PIN benar, menunggu kode) dan LOGIN_LOCKED_REASON tidak dihitung,
# jadi percobaan saat terkunci tidak memperpanjang kunci.
LOGIN_COUNTED_FAILURE_REASONS = (
    "user_not_found",
    "invalid_pin",
    "user_inactive",
    "invalid_2fa_code",
    "change_password_invalid_pin",
    "2fa_disable_failed",
    # R9: PIN (dan kode) untuk ganti email, PIN di langkah 2 aktivasi 2FA.
    "email_reauth_failed",
    "2fa_setup_failed",
    # T12-04: PIN sebelum memberi hak pemilik atau admin, dan mencoba email akun lain di Profil.
    GRANT_REAUTH_FAILED_REASON,
    EMAIL_TAKEN_REASON,
    SUPERVISOR_APPROVAL_FAILED_REASON,
)
LOGIN_LOCKED_REASON = "too_many_attempts"
# Baris SUCCESS tanpa user_id yang dicatat saat admin/pemilik membuka kunci.
LOGIN_UNLOCK_REASON = "admin_unlock"
