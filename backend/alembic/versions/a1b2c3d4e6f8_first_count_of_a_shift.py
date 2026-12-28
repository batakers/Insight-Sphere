"""Hitungan laci yang paling pertama, dan kekurangan serta kelebihan terbesarnya (SPEC 4.3, T14-05)

Revision ID: a1b2c3d4e6f8
Revises: f0a1b2c3d4e6
Create Date: 2026-12-28 21:00:00.000000

Pemilik melihat hitungan pertama dan terakhir berdampingan. Shift sebelum revisi ini tidak
menyimpan angka-angka ini, jadi kolomnya kosong.

Idempotent: kolom yang sudah ada (database baru dibuat dari model terbaru di
revisi awal) dilewati.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "a1b2c3d4e6f8"
down_revision: Union[str, Sequence[str], None] = "f0a1b2c3d4e6"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

COLUMNS = ("first_counted_balance", "first_counted_difference", "largest_shortage", "largest_overage")


def upgrade() -> None:
    existing = {column["name"] for column in sa.inspect(op.get_bind()).get_columns("cash_sessions")}
    for name in COLUMNS:
        if name not in existing:
            op.add_column("cash_sessions", sa.Column(name, sa.Float(), nullable=True))


def downgrade() -> None:
    for name in reversed(COLUMNS):
        op.drop_column("cash_sessions", name)
