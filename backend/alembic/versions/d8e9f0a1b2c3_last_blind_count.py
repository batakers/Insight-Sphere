"""Selisih hitungan buta terakhir di shift (SPEC 4.3, T13-07)

Revision ID: d8e9f0a1b2c3
Revises: c7d8e9f0a1b2
Create Date: 2026-12-28 02:30:00.000000

Hitungan asal yang selisihnya besar tidak bisa lagi menutupi kekurangan yang sebenarnya.
Shift lama tidak punya angka ini; hitungannya tetap ada di log audit.

Idempotent: kolom yang sudah ada (database baru dibuat dari model terbaru di
revisi awal) dilewati.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "d8e9f0a1b2c3"
down_revision: Union[str, Sequence[str], None] = "c7d8e9f0a1b2"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    columns = {column["name"] for column in sa.inspect(op.get_bind()).get_columns("cash_sessions")}
    if "last_blind_difference" not in columns:
        op.add_column("cash_sessions", sa.Column("last_blind_difference", sa.Float(), nullable=True))


def downgrade() -> None:
    op.drop_column("cash_sessions", "last_blind_difference")
