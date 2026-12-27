"""Waktu kirim pesan WhatsApp antrian (SPEC 4.8, T13-08)

Revision ID: e9f0a1b2c3d4
Revises: d8e9f0a1b2c3
Create Date: 2026-12-28 03:00:00.000000

Batas harian dihitung dari waktu ini, yang tidak pernah dikosongkan. Pesan yang sudah
terkirim sebelum revisi ini memakai waktu status terakhirnya.

Idempotent: kolom yang sudah ada (database baru dibuat dari model terbaru di
revisi awal) dilewati.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "e9f0a1b2c3d4"
down_revision: Union[str, Sequence[str], None] = "d8e9f0a1b2c3"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    columns = {column["name"] for column in sa.inspect(op.get_bind()).get_columns("queue_messages")}
    if "sent_at" in columns:
        return
    op.add_column("queue_messages", sa.Column("sent_at", sa.DateTime(timezone=True), nullable=True))
    op.create_index("ix_queue_messages_sent_at", "queue_messages", ["sent_at"])
    op.execute(
        "UPDATE queue_messages SET sent_at = at "
        "WHERE status = 'sent' OR (status = 'failed' AND reason IS DISTINCT FROM 'expired')"
    )


def downgrade() -> None:
    op.drop_index("ix_queue_messages_sent_at", table_name="queue_messages")
    op.drop_column("queue_messages", "sent_at")
