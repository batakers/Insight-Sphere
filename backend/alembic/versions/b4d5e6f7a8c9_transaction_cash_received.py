"""Uang diterima dan kembalian per transaksi (SPEC 4.2)

Revision ID: b4d5e6f7a8c9
Revises: a3c4d5e6f7b8

`cash_received` kosong untuk QRIS dan untuk penjualan sebelum revisi ini. `change_amount`
dihitung database dari uang diterima dan total, jadi selalu cocok.

Idempotent: kolom yang sudah ada (database baru dibuat dari model terbaru di revisi awal)
dilewati. Downgrade menghapus kedua kolom beserta isinya; transaksinya tetap ada.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "b4d5e6f7a8c9"
down_revision: Union[str, Sequence[str], None] = "a3c4d5e6f7b8"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

TABLE = "transactions"


def _columns() -> set[str]:
    return {column["name"] for column in sa.inspect(op.get_bind()).get_columns(TABLE)}


def upgrade() -> None:
    if "cash_received" not in _columns():
        op.add_column(TABLE, sa.Column("cash_received", sa.Float(), nullable=True))
    if "change_amount" not in _columns():
        op.add_column(
            TABLE,
            sa.Column(
                "change_amount",
                sa.Float(),
                sa.Computed("cash_received - total_amount", persisted=True),
                nullable=True,
            ),
        )


def downgrade() -> None:
    # Dihitung dari cash_received, jadi dihapus lebih dulu.
    if "change_amount" in _columns():
        op.drop_column(TABLE, "change_amount")
    if "cash_received" in _columns():
        op.drop_column(TABLE, "cash_received")
