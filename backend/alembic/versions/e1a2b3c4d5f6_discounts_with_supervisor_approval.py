"""Diskon tercatat di transaksi, dan persetujuan diskon dengan PIN atasan (SPEC 4.1)

Revision ID: e1a2b3c4d5f6
Revises: d9e8f7a6b5c4
Create Date: 2026-12-21 08:00:00.000000

- `transactions.discount_pct`, `discount_amount` (semua diskon), `discount_approved_by`
  (FK users), dan `subtotal_amount` sebelum diskon. Subtotal dihitung database
  (`total_amount + discount_amount`), jadi transaksi lama langsung terisi, dan backend
  dari sebelum revisi ini tetap bisa menyimpan penjualan (deploy dan rollback aman).
- `transaction_items.discount_pct`, `discount_amount`, dan `transaction_discount_amount`
  (bagian baris itu dari diskon transaksi). `subtotal` tetap uang yang dibayar.
- Tabel `discount_approvals`: persetujuan sekali pakai dari atasan.

Idempotent: kolom dan tabel yang sudah ada (database baru dibuat dari model terbaru di
revisi awal) dilewati. Downgrade menghapus semuanya; `total_amount` tidak berubah, jadi
omzet tetap sama, tetapi catatan diskon dan penyetujunya hilang.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "e1a2b3c4d5f6"
down_revision: Union[str, Sequence[str], None] = "d9e8f7a6b5c4"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

APPROVALS = "discount_approvals"
APPROVER_FK = "fk_transactions_discount_approved_by_users"
APPROVER_INDEX = "ix_transactions_discount_approved_by"

# Kolom angka dengan default 0: (tabel, kolom).
ZERO_COLUMNS = (
    ("transactions", "discount_pct"),
    ("transactions", "discount_amount"),
    ("transaction_items", "discount_pct"),
    ("transaction_items", "discount_amount"),
    ("transaction_items", "transaction_discount_amount"),
)


def _columns(table: str) -> set[str]:
    return {column["name"] for column in sa.inspect(op.get_bind()).get_columns(table)}


def _has_approvals_table() -> bool:
    return APPROVALS in sa.inspect(op.get_bind()).get_table_names()


def _create_approvals_table() -> None:
    uuid = postgresql.UUID(as_uuid=True)
    op.create_table(
        APPROVALS,
        sa.Column("code_hash", sa.String(length=64), nullable=False),
        sa.Column("store_nbr", sa.Integer(), nullable=False),
        sa.Column("cashier_id", uuid, nullable=False),
        sa.Column("approved_by", uuid, nullable=False),
        sa.Column("cart", postgresql.JSONB(), nullable=False),
        sa.Column("total_amount", sa.Float(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("used_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("transaction_id", uuid, nullable=True),
        sa.Column("id", uuid, server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["store_nbr"], ["branches.store_nbr"], name="fk_discount_approvals_store_nbr_branches"),
        sa.ForeignKeyConstraint(["cashier_id"], ["users.id"], name="fk_discount_approvals_cashier_id_users"),
        sa.ForeignKeyConstraint(["approved_by"], ["users.id"], name="fk_discount_approvals_approved_by_users"),
        sa.ForeignKeyConstraint(
            ["transaction_id"], ["transactions.id"], name="fk_discount_approvals_transaction_id_transactions"
        ),
    )
    op.create_index("ix_discount_approvals_code_hash", APPROVALS, ["code_hash"], unique=True)
    for column in ("id", "cashier_id", "approved_by", "transaction_id"):
        op.create_index(f"ix_discount_approvals_{column}", APPROVALS, [column], unique=False)


def upgrade() -> None:
    for table, column in ZERO_COLUMNS:
        if column not in _columns(table):
            op.add_column(table, sa.Column(column, sa.Float(), server_default=sa.text("'0'"), nullable=False))

    if "subtotal_amount" not in _columns("transactions"):
        op.add_column(
            "transactions",
            sa.Column(
                "subtotal_amount",
                sa.Float(),
                sa.Computed("total_amount + discount_amount", persisted=True),
                nullable=False,
            ),
        )

    if "discount_approved_by" not in _columns("transactions"):
        op.add_column("transactions", sa.Column("discount_approved_by", postgresql.UUID(as_uuid=True), nullable=True))
        op.create_foreign_key(APPROVER_FK, "transactions", "users", ["discount_approved_by"], ["id"])
        op.create_index(APPROVER_INDEX, "transactions", ["discount_approved_by"], unique=False)

    if not _has_approvals_table():
        _create_approvals_table()


def downgrade() -> None:
    if _has_approvals_table():
        op.drop_table(APPROVALS)
    if "discount_approved_by" in _columns("transactions"):
        op.drop_index(APPROVER_INDEX, table_name="transactions")
        op.drop_constraint(APPROVER_FK, "transactions", type_="foreignkey")
        op.drop_column("transactions", "discount_approved_by")
    # Dihitung dari discount_amount, jadi dihapus lebih dulu.
    if "subtotal_amount" in _columns("transactions"):
        op.drop_column("transactions", "subtotal_amount")
    for table, column in reversed(ZERO_COLUMNS):
        if column in _columns(table):
            op.drop_column(table, column)
