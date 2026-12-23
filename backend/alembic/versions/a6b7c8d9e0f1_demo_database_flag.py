"""Penanda database demo: store_settings.is_demo (SPEC 4.14, T5-07)

Revision ID: a6b7c8d9e0f1
Revises: f5a6b7c8d9e0
Create Date: 2026-12-24 02:00:00.000000

Hanya `python -m scripts.demo_data --mark-demo` yang menyalakannya, dan hanya di database kosong.

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "a6b7c8d9e0f1"
down_revision: Union[str, Sequence[str], None] = "f5a6b7c8d9e0"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    columns = {column["name"] for column in sa.inspect(op.get_bind()).get_columns("store_settings")}
    if "is_demo" not in columns:
        op.add_column("store_settings", sa.Column("is_demo", sa.Boolean(), server_default="false", nullable=False))


def downgrade() -> None:
    op.drop_column("store_settings", "is_demo")
