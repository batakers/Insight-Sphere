"""Tanda PIN wajib diganti, dan perangkat di riwayat masuk (SPEC 4.12, T12-05)

Revision ID: a4b5c6d7e8f0
Revises: f1a2b3c4d5e6
Create Date: 2026-12-26 11:40:00.000000

- `users.must_change_pin`: menyala saat akun masuk dengan PIN yang tidak lagi
  memenuhi aturan. PIN lama hanya tersimpan sebagai hash, jadi tidak bisa dicek di sini.
- `login_activities.device_id`: perangkat yang pernah masuk dengan benar, supaya
  percobaan gagalnya dihitung terpisah dari perangkat lain.

Idempotent: kolom yang sudah ada (database baru dibuat dari model terbaru di
revisi awal) dilewati.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "a4b5c6d7e8f0"
down_revision: Union[str, Sequence[str], None] = "f1a2b3c4d5e6"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _has_column(table: str, column: str) -> bool:
    return column in {found["name"] for found in sa.inspect(op.get_bind()).get_columns(table)}


def upgrade() -> None:
    if not _has_column("users", "must_change_pin"):
        op.add_column(
            "users", sa.Column("must_change_pin", sa.Boolean(), nullable=False, server_default=sa.text("false"))
        )
    if not _has_column("login_activities", "device_id"):
        op.add_column("login_activities", sa.Column("device_id", sa.String(length=36), nullable=True))


def downgrade() -> None:
    op.drop_column("login_activities", "device_id")
    op.drop_column("users", "must_change_pin")
