"""Barcode kemasan di barang (SPEC 4.6)

Revision ID: e8a9b0c1d2f3
Revises: d6f7a8b9c0e1
Create Date: 2026-12-23 16:30:00.000000

`products.barcode` boleh kosong dan tidak boleh kembar di antara barang yang tidak dihapus.

Idempotent: kolom dan index yang sudah ada (database baru dibuat dari model terbaru di revisi
awal) dilewati. Downgrade menghapus semua barcode yang sudah diisi.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "e8a9b0c1d2f3"
down_revision: Union[str, Sequence[str], None] = "d6f7a8b9c0e1"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

INDEX = "uq_products_barcode"


def _names(kind: str) -> set[str]:
    return {entry["name"] for entry in getattr(sa.inspect(op.get_bind()), f"get_{kind}")("products")}


def upgrade() -> None:
    if "barcode" not in _names("columns"):
        op.add_column("products", sa.Column("barcode", sa.String(), nullable=True))
    if INDEX not in _names("indexes"):
        op.create_index(INDEX, "products", ["barcode"], unique=True, postgresql_where=sa.text("deleted_at IS NULL"))


def downgrade() -> None:
    op.drop_index(INDEX, table_name="products")
    op.drop_column("products", "barcode")
