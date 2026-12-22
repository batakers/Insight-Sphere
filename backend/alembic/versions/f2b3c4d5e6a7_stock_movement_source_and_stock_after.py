"""Sisa stok dan sumber di setiap catatan pergerakan stok (SPEC 4.6)

Revision ID: f2b3c4d5e6a7
Revises: e1a2b3c4d5f6
Create Date: 2026-12-22 08:00:00.000000

- `stock_movements.stock_after`: sisa stok setelah catatan. NULL untuk catatan lama.
- `stock_movements.source`: "staff" atau "cashier". Catatan lama diisi "staff", karena
  sebelum revisi ini penjualan kasir belum menulis catatan.
- Indeks `created_at` untuk daftar per hari.

Idempotent: kolom yang sudah ada (database baru dibuat dari model terbaru di revisi awal)
dilewati. Downgrade menghapus kedua kolom; catatan dan jumlahnya tetap ada.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "f2b3c4d5e6a7"
down_revision: Union[str, Sequence[str], None] = "e1a2b3c4d5f6"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

TABLE = "stock_movements"
DAY_INDEX = "ix_stock_movements_created_at"


def _columns() -> set[str]:
    return {column["name"] for column in sa.inspect(op.get_bind()).get_columns(TABLE)}


def _indexes() -> set[str]:
    return {index["name"] for index in sa.inspect(op.get_bind()).get_indexes(TABLE)}


def upgrade() -> None:
    if "stock_after" not in _columns():
        op.add_column(TABLE, sa.Column("stock_after", sa.Integer(), nullable=True))
    if "source" not in _columns():
        op.add_column(TABLE, sa.Column("source", sa.String(), server_default="staff", nullable=False))
    if DAY_INDEX not in _indexes():
        op.create_index(DAY_INDEX, TABLE, ["created_at"], unique=False)


def downgrade() -> None:
    if DAY_INDEX in _indexes():
        op.drop_index(DAY_INDEX, table_name=TABLE)
    for column in ("source", "stock_after"):
        if column in _columns():
            op.drop_column(TABLE, column)
