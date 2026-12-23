"""Promo otomatis: tabel promo, dan potongannya di transaksi (SPEC 4.1, T4-05)

Revision ID: b1c2d3e4f5a6
Revises: a0c1d2e3f4b5
Create Date: 2026-12-23 20:00:00.000000

- Tabel `promos`, `promo_targets` (barang, layanan, atau kategori), dan `promo_branches`
  (tanpa baris berarti semua cabang).
- `transaction_items.promo_id` dan `promo_amount`, serta `transactions.promo_amount`.
  Penjualan lama bernilai 0.
- `transactions.subtotal_amount` dihitung ulang database sebagai total + diskon + promo.
  Kolom itu turunan, jadi membuangnya lalu membuatnya lagi tidak menghilangkan data.

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "b1c2d3e4f5a6"
down_revision: Union[str, Sequence[str], None] = "a0c1d2e3f4b5"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

UUID = postgresql.UUID(as_uuid=True)
ITEM_PROMO_FK = "fk_transaction_items_promo_id"
ITEM_PROMO_INDEX = "ix_transaction_items_promo_id"


def _base_columns() -> list[sa.Column]:
    now = sa.text("now()")
    return [
        sa.Column("id", UUID, server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=now, nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=now, nullable=False),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
    ]


def _columns(table: str) -> set[str]:
    return {column["name"] for column in sa.inspect(op.get_bind()).get_columns(table)}


def _recompute_subtotal(expression: str) -> None:
    op.drop_column("transactions", "subtotal_amount")
    op.add_column(
        "transactions",
        sa.Column("subtotal_amount", sa.Float(), sa.Computed(expression, persisted=True), nullable=False),
    )


def upgrade() -> None:
    tables = sa.inspect(op.get_bind()).get_table_names()
    if "promos" not in tables:
        op.create_table(
            "promos",
            sa.Column("name", sa.String(length=120), nullable=False),
            sa.Column("kind", sa.String(length=10), nullable=False),
            sa.Column("value", sa.Float(), nullable=False),
            sa.Column("target", sa.String(length=10), nullable=False),
            sa.Column("starts_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("ends_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("created_by", UUID, nullable=False),
            *_base_columns(),
            sa.ForeignKeyConstraint(["created_by"], ["users.id"]),
            sa.PrimaryKeyConstraint("id"),
        )
        for column in ("id", "starts_at", "ends_at"):
            op.create_index(f"ix_promos_{column}", "promos", [column], unique=False)
    if "promo_targets" not in tables:
        op.create_table(
            "promo_targets",
            sa.Column("promo_id", UUID, nullable=False),
            sa.Column("product_id", UUID, nullable=True),
            sa.Column("category", sa.String(), nullable=True),
            *_base_columns(),
            sa.ForeignKeyConstraint(["promo_id"], ["promos.id"]),
            sa.ForeignKeyConstraint(["product_id"], ["products.id"]),
            sa.PrimaryKeyConstraint("id"),
        )
        for column in ("id", "promo_id"):
            op.create_index(f"ix_promo_targets_{column}", "promo_targets", [column], unique=False)
    if "promo_branches" not in tables:
        op.create_table(
            "promo_branches",
            sa.Column("promo_id", UUID, nullable=False),
            sa.Column("store_nbr", sa.Integer(), nullable=False),
            *_base_columns(),
            sa.ForeignKeyConstraint(["promo_id"], ["promos.id"]),
            sa.ForeignKeyConstraint(["store_nbr"], ["branches.store_nbr"]),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("promo_id", "store_nbr", name="uq_promo_branches_branch"),
        )
        op.create_index("ix_promo_branches_id", "promo_branches", ["id"], unique=False)

    zero = sa.text("'0'")
    if "promo_id" not in _columns("transaction_items"):
        op.add_column("transaction_items", sa.Column("promo_id", UUID, nullable=True))
        op.create_foreign_key(ITEM_PROMO_FK, "transaction_items", "promos", ["promo_id"], ["id"])
        op.create_index(ITEM_PROMO_INDEX, "transaction_items", ["promo_id"], unique=False)
        op.add_column("transaction_items", sa.Column("promo_amount", sa.Float(), server_default=zero, nullable=False))
    if "promo_amount" not in _columns("transactions"):
        op.add_column("transactions", sa.Column("promo_amount", sa.Float(), server_default=zero, nullable=False))
        _recompute_subtotal("total_amount + discount_amount + promo_amount")


def downgrade() -> None:
    _recompute_subtotal("total_amount + discount_amount")
    op.drop_column("transactions", "promo_amount")
    op.drop_index(ITEM_PROMO_INDEX, table_name="transaction_items")
    op.drop_constraint(ITEM_PROMO_FK, "transaction_items", type_="foreignkey")
    op.drop_column("transaction_items", "promo_id")
    op.drop_column("transaction_items", "promo_amount")
    op.drop_table("promo_branches")
    op.drop_table("promo_targets")
    op.drop_table("promos")
