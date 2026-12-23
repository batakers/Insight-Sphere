"""Struk digital: kode acak per penjualan (SPEC 4.9, T4-08)

Revision ID: d3e4f5a6b7c8
Revises: c2d3e4f5a6b7
Create Date: 2026-12-23 22:30:00.000000

`transactions.receipt_code` kosong untuk penjualan lama: penjualan itu tidak punya struk digital.

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "d3e4f5a6b7c8"
down_revision: Union[str, Sequence[str], None] = "c2d3e4f5a6b7"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

INDEX = "ix_transactions_receipt_code"


def upgrade() -> None:
    columns = {column["name"] for column in sa.inspect(op.get_bind()).get_columns("transactions")}
    if "receipt_code" not in columns:
        op.add_column("transactions", sa.Column("receipt_code", sa.String(length=32), nullable=True))
        op.create_index(INDEX, "transactions", ["receipt_code"], unique=True)


def downgrade() -> None:
    op.drop_index(INDEX, table_name="transactions")
    op.drop_column("transactions", "receipt_code")
