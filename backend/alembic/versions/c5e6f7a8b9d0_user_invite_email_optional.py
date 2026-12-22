"""Undangan pegawai boleh tanpa email (SPEC 9)

Revision ID: c5e6f7a8b9d0
Revises: b4d5e6f7a8c9

Undangan dikirim sebagai tautan, jadi `user_invites.email` boleh kosong. Tidak ada baris
yang diubah saat upgrade.

Downgrade mewajibkan email lagi. Undangan tanpa email tidak dihapus: kolomnya diisi alamat
`.invalid`, yang memang tidak bisa dikirimi email.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "c5e6f7a8b9d0"
down_revision: Union[str, Sequence[str], None] = "b4d5e6f7a8c9"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

TABLE = "user_invites"


def upgrade() -> None:
    op.alter_column(TABLE, "email", existing_type=sa.String(255), nullable=True)


def downgrade() -> None:
    op.execute(
        f"UPDATE {TABLE} SET email = 'undangan-' || id::text || '@tanpa-email.invalid' WHERE email IS NULL"
    )
    op.alter_column(TABLE, "email", existing_type=sa.String(255), nullable=False)
