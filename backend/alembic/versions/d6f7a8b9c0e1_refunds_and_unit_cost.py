"""Refund, dan harga modal di setiap baris penjualan (SPEC 4.2 dan 4.4)

Revision ID: d6f7a8b9c0e1
Revises: c5e6f7a8b9d0
Create Date: 2026-12-23 09:00:00.000000

- Tabel `refunds` dan `refund_items`. Penjualan asalnya tidak diubah.
- `transaction_items.unit_cost_at_time`: harga modal saat terjual. Penjualan lama tetap
  kosong, karena harga modal waktu itu tidak pernah dicatat.

Idempotent: tabel dan kolom yang sudah ada (database baru dibuat dari model terbaru di
revisi awal) dilewati. Downgrade menghapus catatan refund; stok yang sudah kembali tetap,
tetapi saldo shift dihitung tanpa refund lagi.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "d6f7a8b9c0e1"
down_revision: Union[str, Sequence[str], None] = "c5e6f7a8b9d0"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

UUID = postgresql.UUID(as_uuid=True)


def _has_table(name: str) -> bool:
    return name in sa.inspect(op.get_bind()).get_table_names()


def _has_unit_cost() -> bool:
    columns = sa.inspect(op.get_bind()).get_columns("transaction_items")
    return any(column["name"] == "unit_cost_at_time" for column in columns)


def _base_columns() -> list[sa.Column]:
    now = sa.text("now()")
    return [
        sa.Column("id", UUID, server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=now, nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=now, nullable=False),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
    ]


def _create_refunds() -> None:
    op.create_table(
        "refunds",
        sa.Column("transaction_id", UUID, nullable=False),
        sa.Column("store_nbr", sa.Integer(), nullable=False),
        sa.Column("date", sa.Date(), nullable=False),
        sa.Column("time", sa.Time(), nullable=False),
        sa.Column("total_amount", sa.Float(), nullable=False),
        sa.Column("payment_method", sa.String(), nullable=False),
        sa.Column("reason", sa.String(), nullable=False),
        sa.Column("note", sa.String(), nullable=True),
        sa.Column("processed_by", UUID, nullable=False),
        sa.Column("approved_by", UUID, nullable=False),
        sa.Column("cash_session_id", UUID, nullable=True),
        sa.Column("client_refund_id", sa.String(length=64), nullable=True),
        *_base_columns(),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["transaction_id"], ["transactions.id"], name="fk_refunds_transaction_id_transactions"),
        sa.ForeignKeyConstraint(["store_nbr"], ["branches.store_nbr"], name="fk_refunds_store_nbr_branches"),
        sa.ForeignKeyConstraint(["processed_by"], ["users.id"], name="fk_refunds_processed_by_users"),
        sa.ForeignKeyConstraint(["approved_by"], ["users.id"], name="fk_refunds_approved_by_users"),
        sa.ForeignKeyConstraint(
            ["cash_session_id"], ["cash_sessions.id"], name="fk_refunds_cash_session_id_cash_sessions"
        ),
    )
    op.create_index("ix_refunds_client_refund_id", "refunds", ["client_refund_id"], unique=True)
    for column in ("id", "transaction_id", "store_nbr", "date", "processed_by", "cash_session_id"):
        op.create_index(f"ix_refunds_{column}", "refunds", [column], unique=False)


def _create_refund_items() -> None:
    op.create_table(
        "refund_items",
        sa.Column("refund_id", UUID, nullable=False),
        sa.Column("transaction_item_id", UUID, nullable=False),
        sa.Column("quantity", sa.Integer(), nullable=False),
        sa.Column("amount", sa.Float(), nullable=False),
        sa.Column("damaged", sa.Boolean(), nullable=False),
        *_base_columns(),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["refund_id"], ["refunds.id"], name="fk_refund_items_refund_id_refunds"),
        sa.ForeignKeyConstraint(
            ["transaction_item_id"], ["transaction_items.id"],
            name="fk_refund_items_transaction_item_id_transaction_items",
        ),
    )
    for column in ("id", "refund_id", "transaction_item_id"):
        op.create_index(f"ix_refund_items_{column}", "refund_items", [column], unique=False)


def upgrade() -> None:
    if not _has_unit_cost():
        op.add_column("transaction_items", sa.Column("unit_cost_at_time", sa.Float(), nullable=True))
    if not _has_table("refunds"):
        _create_refunds()
    if not _has_table("refund_items"):
        _create_refund_items()


def downgrade() -> None:
    for table in ("refund_items", "refunds"):
        if _has_table(table):
            op.drop_table(table)
    if _has_unit_cost():
        op.drop_column("transaction_items", "unit_cost_at_time")
