"""Sesi yang diakhiri lewat Keluar (SPEC 4.12, T12-03)

Revision ID: f1a2b3c4d5e6
Revises: e0f1a2b3c4d5
Create Date: 2026-12-26 11:10:00.000000

Access token tidak bisa ditarik kembali, jadi id sesinya (klaim `sid`) dicatat di
sini sampai tokennya kedaluwarsa. Barisnya dihapus sendiri setelah itu.

Idempotent: tabel yang sudah ada (database baru dibuat dari model terbaru di
revisi awal) dilewati.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "f1a2b3c4d5e6"
down_revision: Union[str, Sequence[str], None] = "e0f1a2b3c4d5"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    if sa.inspect(op.get_bind()).has_table("revoked_sessions"):
        return
    op.create_table(
        "revoked_sessions",
        sa.Column("session_id", sa.String(length=36), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("session_id"),
    )
    op.create_index("ix_revoked_sessions_expires_at", "revoked_sessions", ["expires_at"], unique=False)


def downgrade() -> None:
    op.drop_table("revoked_sessions")
