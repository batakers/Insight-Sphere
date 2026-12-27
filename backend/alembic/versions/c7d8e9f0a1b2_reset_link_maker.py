"""Pembuat tautan atur ulang PIN (SPEC 4.12, T13-03)

Revision ID: c7d8e9f0a1b2
Revises: b6c7d8e9f0a1
Create Date: 2026-12-28 01:40:00.000000

Tautan dari admin atau pemilik berakhir bersama hak pembuatnya. Tautan yang sudah ada tidak
punya pembuat dan berlaku paling lama satu jam lagi.

Idempotent: kolom yang sudah ada (database baru dibuat dari model terbaru di
revisi awal) dilewati.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "c7d8e9f0a1b2"
down_revision: Union[str, Sequence[str], None] = "b6c7d8e9f0a1"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    columns = {column["name"] for column in sa.inspect(op.get_bind()).get_columns("password_resets")}
    if "issued_by" not in columns:
        op.add_column(
            "password_resets",
            sa.Column(
                "issued_by", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=True
            ),
        )


def downgrade() -> None:
    op.drop_column("password_resets", "issued_by")
