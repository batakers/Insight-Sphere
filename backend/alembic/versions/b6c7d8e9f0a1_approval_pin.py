"""PIN persetujuan atasan, terpisah dari PIN masuk (SPEC 4.1, T12-07)

Revision ID: b6c7d8e9f0a1
Revises: a4b5c6d7e8f0
Create Date: 2026-12-26 12:20:00.000000

Kosong untuk semua akun lama: PIN masuk tidak pernah diketik di layar kasir lagi, jadi
setiap atasan membuat PIN persetujuannya sendiri di Profil.

Idempotent: kolom yang sudah ada (database baru dibuat dari model terbaru di
revisi awal) dilewati.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "b6c7d8e9f0a1"
down_revision: Union[str, Sequence[str], None] = "a4b5c6d7e8f0"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    columns = {column["name"] for column in sa.inspect(op.get_bind()).get_columns("users")}
    if "approval_pin_hash" not in columns:
        op.add_column("users", sa.Column("approval_pin_hash", sa.String(), nullable=True))


def downgrade() -> None:
    op.drop_column("users", "approval_pin_hash")
