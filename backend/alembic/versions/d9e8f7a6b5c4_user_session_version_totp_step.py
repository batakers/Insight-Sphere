"""Versi sesi, langkah TOTP terakhir, dan email unik tanpa beda huruf besar (review keamanan R9)

Revision ID: d9e8f7a6b5c4
Revises: a7b8c9d0e1f2
Create Date: 2026-12-21 05:00:00.000000

- `users.token_version` (int, NOT NULL, default 0): klaim `ver` di access token.
  Naik saat PIN atau 2FA berubah, jadi sesi lama ditolak. Token tanpa `ver`
  dihitung 0, jadi tidak ada yang keluar saat rilis.
- `users.last_totp_step` (bigint, NULL): langkah waktu TOTP terakhir yang
  dipakai; kode di langkah itu atau sebelumnya ditolak (anti-replay).
- Email disimpan huruf kecil, lalu indeks unik `ux_users_email_lower` pada
  `lower(email)`. Kalau ada dua akun yang emailnya hanya beda huruf besar,
  migrasi berhenti tanpa mengubah apa pun dan menyebut jumlahnya. Cek dan
  perbaiki dulu dengan query di lampiran SPEC.md ("Cek email kembar").

Catatan gabung: PR keamanan #23 menambah revisi `b8c9d0e1f2a3` di atas
`a7b8c9d0e1f2`. Kalau PR itu masuk main lebih dulu, `down_revision` revisi ini
harus diganti ke `b8c9d0e1f2a3` supaya tetap satu head.

Idempotent: kolom dan indeks yang sudah ada (database baru dibuat dari model
terbaru di revisi awal) dilewati. Downgrade menghapus indeks dan kedua kolom;
email yang sudah diubah ke huruf kecil tidak dikembalikan.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "d9e8f7a6b5c4"
down_revision: Union[str, Sequence[str], None] = "a7b8c9d0e1f2"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

EMAIL_INDEX = "ux_users_email_lower"

# Email yang disimpan: huruf kecil, tanpa spasi di ujung, kosong jadi NULL.
NORMALIZED_EMAIL = "NULLIF(lower(btrim(email)), '')"

DUPLICATE_EMAILS_SQL = f"""
    SELECT count(*) FROM (
        SELECT {NORMALIZED_EMAIL} FROM users
        WHERE {NORMALIZED_EMAIL} IS NOT NULL
        GROUP BY {NORMALIZED_EMAIL}
        HAVING count(*) > 1
    ) duplicated
"""


def _columns() -> set[str]:
    return {column["name"] for column in sa.inspect(op.get_bind()).get_columns("users")}


def _has_email_index() -> bool:
    # pg_indexes, karena indeks ekspresi tidak selalu muncul di inspector.
    return bool(
        op.get_bind()
        .execute(
            sa.text("SELECT 1 FROM pg_indexes WHERE tablename = 'users' AND indexname = :name"),
            {"name": EMAIL_INDEX},
        )
        .scalar()
    )


def upgrade() -> None:
    bind = op.get_bind()
    columns = _columns()
    if "token_version" not in columns:
        op.add_column(
            "users",
            sa.Column("token_version", sa.Integer(), nullable=False, server_default=sa.text("0")),
        )
    if "last_totp_step" not in columns:
        op.add_column("users", sa.Column("last_totp_step", sa.BigInteger(), nullable=True))

    if _has_email_index():
        return

    duplicated = bind.execute(sa.text(DUPLICATE_EMAILS_SQL)).scalar_one()
    if duplicated:
        raise RuntimeError(
            f"{duplicated} alamat email dipakai lebih dari satu akun bila huruf besar diabaikan, "
            "jadi indeks unik lower(email) tidak bisa dibuat. Tidak ada yang diubah. Jalankan query "
            "\"Cek email kembar\" di lampiran SPEC.md, ganti atau kosongkan email salah satu akun, "
            "lalu ulangi migrasi."
        )
    bind.execute(
        sa.text(f"UPDATE users SET email = {NORMALIZED_EMAIL} WHERE email IS DISTINCT FROM {NORMALIZED_EMAIL}")
    )
    op.create_index(EMAIL_INDEX, "users", [sa.text("lower(email)")], unique=True)


def downgrade() -> None:
    if _has_email_index():
        op.drop_index(EMAIL_INDEX, table_name="users")
    columns = _columns()
    if "last_totp_step" in columns:
        op.drop_column("users", "last_totp_step")
    if "token_version" in columns:
        op.drop_column("users", "token_version")
