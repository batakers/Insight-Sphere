"""Antrian pekerjaan (SPEC 4.8, T4-02)

Revision ID: c2d3e4f5a6b7
Revises: b1c2d3e4f5a6
Create Date: 2026-12-23 21:30:00.000000

- `queue_orders`: satu nomor per penjualan, mulai lagi setiap hari di tiap cabang.
- `queue_jobs`: baris penjualan yang harus dikerjakan.
- `queue_events`: setiap perubahan status dengan orang dan jamnya.

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "c2d3e4f5a6b7"
down_revision: Union[str, Sequence[str], None] = "b1c2d3e4f5a6"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

UUID = postgresql.UUID(as_uuid=True)


def _base_columns() -> list[sa.Column]:
    now = sa.text("now()")
    return [
        sa.Column("id", UUID, server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=now, nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=now, nullable=False),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
    ]


def upgrade() -> None:
    tables = sa.inspect(op.get_bind()).get_table_names()
    if "queue_orders" not in tables:
        op.create_table(
            "queue_orders",
            sa.Column("transaction_id", UUID, nullable=False),
            sa.Column("store_nbr", sa.Integer(), nullable=False),
            sa.Column("day", sa.Date(), nullable=False),
            sa.Column("number", sa.Integer(), nullable=False),
            sa.Column("status", sa.String(length=10), nullable=False),
            sa.Column("customer_name", sa.String(length=100), nullable=False),
            sa.Column("customer_phone", sa.String(length=20), nullable=True),
            sa.Column("due_at", sa.DateTime(timezone=True), nullable=False),
            *_base_columns(),
            sa.ForeignKeyConstraint(["transaction_id"], ["transactions.id"]),
            sa.ForeignKeyConstraint(["store_nbr"], ["branches.store_nbr"]),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("transaction_id"),
            sa.UniqueConstraint("store_nbr", "day", "number", name="uq_queue_orders_number"),
        )
        for column in ("id", "status"):
            op.create_index(f"ix_queue_orders_{column}", "queue_orders", [column], unique=False)
    if "queue_jobs" not in tables:
        op.create_table(
            "queue_jobs",
            sa.Column("order_id", UUID, nullable=False),
            sa.Column("transaction_item_id", UUID, nullable=False),
            *_base_columns(),
            sa.ForeignKeyConstraint(["order_id"], ["queue_orders.id"]),
            sa.ForeignKeyConstraint(["transaction_item_id"], ["transaction_items.id"]),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("transaction_item_id"),
        )
        for column in ("id", "order_id"):
            op.create_index(f"ix_queue_jobs_{column}", "queue_jobs", [column], unique=False)
    if "queue_events" not in tables:
        op.create_table(
            "queue_events",
            sa.Column("order_id", UUID, nullable=False),
            sa.Column("status", sa.String(length=10), nullable=False),
            sa.Column("at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("user_id", UUID, nullable=True),
            *_base_columns(),
            sa.ForeignKeyConstraint(["order_id"], ["queue_orders.id"]),
            sa.ForeignKeyConstraint(["user_id"], ["users.id"]),
            sa.PrimaryKeyConstraint("id"),
        )
        for column in ("id", "order_id"):
            op.create_index(f"ix_queue_events_{column}", "queue_events", [column], unique=False)


def downgrade() -> None:
    op.drop_table("queue_events")
    op.drop_table("queue_jobs")
    op.drop_table("queue_orders")
