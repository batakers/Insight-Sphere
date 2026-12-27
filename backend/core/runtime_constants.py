"""Runtime constants shared by backend configuration defaults.

Frontend mirrors these names in `frontend/src/app/domain/constants.ts`.
Keep the values aligned until a generated contract replaces this module.
"""

AUTH_SESSION_DAYS = 7
ACCESS_TOKEN_EXPIRE_MINUTES = 60 * 24 * AUTH_SESSION_DAYS
INVITE_TOKEN_EXPIRE_HOURS = 24 * AUTH_SESSION_DAYS
RESET_TOKEN_EXPIRE_HOURS = 1

# Isi permintaan terbesar, diperiksa sebelum dibaca dan sebelum login (SPEC 4.12).
# Yang terbesar secara wajar adalah lembar opname 5.000 barang, sekitar 0,6 MB.
MAX_BODY_BYTES = 1_000_000
# Halaman tanpa login hanya mengirim username, PIN, kode, atau email.
PUBLIC_BODY_BYTES = 16_000
