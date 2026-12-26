"""Username tanpa beda huruf besar (SPEC 4.12, K-17)

Revision ID: e0f1a2b3c4d5
Revises: d9e0f1a2b3c4
Create Date: 2026-12-26 05:30:00.000000

Username disimpan huruf kecil tanpa spasi di ujung, lalu indeks unik
`ux_users_username_lower` pada `lower(username)`. Spasi di tengah username lama
dibiarkan, supaya pemiliknya tetap bisa masuk.

Kalau ada dua akun yang username-nya hanya beda huruf besar, migrasi berhenti
tanpa mengubah apa pun dan menyebut jumlahnya. Cek dan perbaiki dulu dengan
query di lampiran SPEC.md ("Cek username kembar").

Idempotent: kalau indeksnya sudah ada (database baru dibuat dari model terbaru
di revisi awal), tidak ada yang dijalankan. Downgrade menghapus indeks; username
yang sudah diubah ke huruf kecil tidak dikembalikan.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "e0f1a2b3c4d5"
down_revision: Union[str, Sequence[str], None] = "d9e0f1a2b3c4"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

USERNAME_INDEX = "ux_users_username_lower"
NORMALIZED_USERNAME = "lower(btrim(username))"

DUPLICATE_USERNAMES_SQL = f"""
    SELECT count(*) FROM (
        SELECT {NORMALIZED_USERNAME} FROM users
        GROUP BY {NORMALIZED_USERNAME}
        HAVING count(*) > 1
    ) duplicated
"""


def _has_username_index() -> bool:
    # pg_indexes, karena indeks ekspresi tidak selalu muncul di inspector.
    return bool(
        op.get_bind()
        .execute(
            sa.text("SELECT 1 FROM pg_indexes WHERE tablename = 'users' AND indexname = :name"),
            {"name": USERNAME_INDEX},
        )
        .scalar()
    )


def upgrade() -> None:
    if _has_username_index():
        return
    bind = op.get_bind()
    duplicated = bind.execute(sa.text(DUPLICATE_USERNAMES_SQL)).scalar_one()
    if duplicated:
        raise RuntimeError(
            f"{duplicated} username dipakai lebih dari satu akun bila huruf besar diabaikan, "
            "jadi indeks unik lower(username) tidak bisa dibuat. Tidak ada yang diubah. Jalankan query "
            "\"Cek username kembar\" di lampiran SPEC.md, ganti username salah satu akun, lalu ulangi migrasi."
        )
    bind.execute(
        sa.text(f"UPDATE users SET username = {NORMALIZED_USERNAME} WHERE username <> {NORMALIZED_USERNAME}")
    )
    op.create_index(USERNAME_INDEX, "users", [sa.text("lower(username)")], unique=True)


def downgrade() -> None:
    if _has_username_index():
        op.drop_index(USERNAME_INDEX, table_name="users")
