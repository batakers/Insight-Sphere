"""Layanan: produk tanpa stok, harga bertingkat, dan mati per cabang (SPEC 4.8)

Revision ID: a0c1d2e3f4b5
Revises: f9b0c1d2e3a4
Create Date: 2026-12-23 19:00:00.000000

- `products.is_service`, `needs_waiting`, dan `work_minutes`. Semua barang yang sudah ada bukan layanan.
- Tabel `service_price_tiers` dan `service_off_branches`.

Idempotent: kolom dan tabel yang sudah ada (database baru dibuat dari model terbaru di revisi
awal) dilewati. Downgrade menghapus tingkat harga; layanannya sendiri tertinggal sebagai produk
tanpa stok.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "a0c1d2e3f4b5"
down_revision: Union[str, Sequence[str], None] = "f9b0c1d2e3a4"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

UUID = postgresql.UUID(as_uuid=True)
COLUMNS = ("is_service", "needs_waiting", "work_minutes")


def _base_columns() -> list[sa.Column]:
    now = sa.text("now()")
    return [
        sa.Column("id", UUID, server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=now, nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=now, nullable=False),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
    ]


def upgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    existing = {column["name"] for column in inspector.get_columns("products")}
    for name in COLUMNS:
        if name in existing:
            continue
        column = (
            sa.Column(name, sa.Integer(), nullable=True)
            if name == "work_minutes"
            else sa.Column(name, sa.Boolean(), server_default="false", nullable=False)
        )
        op.add_column("products", column)

    tables = inspector.get_table_names()
    if "service_price_tiers" not in tables:
        op.create_table(
            "service_price_tiers",
            sa.Column("product_id", UUID, nullable=False),
            sa.Column("min_quantity", sa.Integer(), nullable=False),
            sa.Column("price", sa.Float(), nullable=False),
            *_base_columns(),
            sa.ForeignKeyConstraint(["product_id"], ["products.id"]),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("product_id", "min_quantity", name="uq_service_price_tiers_quantity"),
        )
        op.create_index("ix_service_price_tiers_id", "service_price_tiers", ["id"], unique=False)
    if "service_off_branches" not in tables:
        op.create_table(
            "service_off_branches",
            sa.Column("product_id", UUID, nullable=False),
            sa.Column("store_nbr", sa.Integer(), nullable=False),
            *_base_columns(),
            sa.ForeignKeyConstraint(["product_id"], ["products.id"]),
            sa.ForeignKeyConstraint(["store_nbr"], ["branches.store_nbr"]),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("product_id", "store_nbr", name="uq_service_off_branches_branch"),
        )
        op.create_index("ix_service_off_branches_id", "service_off_branches", ["id"], unique=False)


def downgrade() -> None:
    op.drop_table("service_off_branches")
    op.drop_table("service_price_tiers")
    for name in COLUMNS:
        op.drop_column("products", name)
