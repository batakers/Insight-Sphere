"""Pengaturan toko dan struk (SPEC 4.15)

Revision ID: f9b0c1d2e3a4
Revises: e8a9b0c1d2f3
Create Date: 2026-12-23 18:30:00.000000

Tabel `store_settings` dengan satu baris untuk semua cabang.

Idempotent: tabel yang sudah ada (database baru dibuat dari model terbaru di revisi awal)
dilewati. Downgrade menghapus pengaturan yang sudah diisi.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "f9b0c1d2e3a4"
down_revision: Union[str, Sequence[str], None] = "e8a9b0c1d2f3"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

UUID = postgresql.UUID(as_uuid=True)


def upgrade() -> None:
    if "store_settings" in sa.inspect(op.get_bind()).get_table_names():
        return
    now = sa.text("now()")
    op.create_table(
        "store_settings",
        sa.Column("store_name", sa.String(), server_default="", nullable=False),
        sa.Column("receipt_name", sa.String(), server_default="", nullable=False),
        sa.Column("receipt_thanks", sa.String(), server_default="", nullable=False),
        sa.Column("receipt_show_cashier", sa.Boolean(), server_default="true", nullable=False),
        sa.Column("receipt_auto_print", sa.Boolean(), server_default="false", nullable=False),
        sa.Column("updated_by", UUID, nullable=True),
        sa.Column("id", UUID, server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=now, nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=now, nullable=False),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["updated_by"], ["users.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_store_settings_id", "store_settings", ["id"], unique=False)


def downgrade() -> None:
    op.drop_table("store_settings")
