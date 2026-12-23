"""Hapus kolom cabang lama: transactions.branch_id dan cash_sessions.store_id (T5-03)

Revision ID: f5a6b7c8d9e0
Revises: e4f5a6b7c8d9
Create Date: 2026-12-24 01:00:00.000000

Cabang keduanya sudah ada di `store_nbr` (NOT NULL sejak f6a7b8c9d0e1 dan a7b8c9d0e1f2),
jadi tidak ada baris yang kehilangan cabangnya.

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "f5a6b7c8d9e0"
down_revision: Union[str, Sequence[str], None] = "e4f5a6b7c8d9"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

OLD_COLUMNS = (("transactions", "branch_id"), ("cash_sessions", "store_id"))


def upgrade() -> None:
    for table, column in OLD_COLUMNS:
        # Indeksnya ikut terhapus bersama kolomnya.
        op.execute(f"ALTER TABLE {table} DROP COLUMN IF EXISTS {column}")


def downgrade() -> None:
    for table, column in OLD_COLUMNS:
        op.add_column(table, sa.Column(column, sa.Uuid(), nullable=True))
        op.create_index(f"ix_{table}_{column}", table, [column], unique=False)
    # `cash_sessions.store_id` diisi downgrade a7b8c9d0e1f2 kalau mundurnya sampai ke sana.
    op.execute("UPDATE transactions t SET branch_id = s.id FROM stores s WHERE s.store_nbr = t.store_nbr")
