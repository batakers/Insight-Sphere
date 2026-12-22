"""Hitungan, catatan selisih, dan pemeriksaan shift; pencatat kas kecil (SPEC 4.3)

Revision ID: a3c4d5e6f7b8
Revises: f2b3c4d5e6a7
Create Date: 2026-12-22 15:00:00.000000

- `cash_sessions`: `counted_at`, `count_attempts`, `first_difference`, `difference_note`,
  `checked_by`, `checked_at`.
- `petty_cash_transactions.recorded_by`. NULL untuk catatan lama.

Idempotent: kolom yang sudah ada (database baru dibuat dari model terbaru di revisi awal)
dilewati. Downgrade menghapus kolom-kolom ini beserta isinya; shift dan uangnya tetap ada.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "a3c4d5e6f7b8"
down_revision: Union[str, Sequence[str], None] = "f2b3c4d5e6a7"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

SHIFTS = "cash_sessions"
PETTY = "petty_cash_transactions"


def _columns(table: str) -> set[str]:
    return {column["name"] for column in sa.inspect(op.get_bind()).get_columns(table)}


def _user_column(name: str, constraint: str) -> sa.Column:
    return sa.Column(name, postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", name=constraint), nullable=True)


def upgrade() -> None:
    wanted = {
        SHIFTS: [
            sa.Column("counted_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("count_attempts", sa.Integer(), server_default="0", nullable=False),
            sa.Column("first_difference", sa.Float(), nullable=True),
            sa.Column("difference_note", sa.String(), nullable=True),
            _user_column("checked_by", "fk_cash_sessions_checked_by_users"),
            sa.Column("checked_at", sa.DateTime(timezone=True), nullable=True),
        ],
        PETTY: [_user_column("recorded_by", "fk_petty_cash_recorded_by_users")],
    }
    for table, columns in wanted.items():
        existing = _columns(table)
        for column in columns:
            if column.name not in existing:
                op.add_column(table, column)


def downgrade() -> None:
    for table, names in (
        (PETTY, ("recorded_by",)),
        (SHIFTS, ("checked_at", "checked_by", "difference_note", "first_difference", "count_attempts", "counted_at")),
    ):
        existing = _columns(table)
        for name in names:
            if name in existing:
                op.drop_column(table, name)
