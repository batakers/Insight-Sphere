"""Siapa yang menjalankan satu impor barang (SPEC 4.6, T14-02)

Revision ID: f0a1b2c3d4e6
Revises: e9f0a1b2c3d4
Create Date: 2026-12-28 20:00:00.000000

Dipakai untuk menyimpan baris gagal hanya dari beberapa impor terakhir tiap akun. Impor sebelum revisi
ini tidak punya pemilik; baris gagalnya terhapus setelah 30 hari.

Idempotent: kolom yang sudah ada (database baru dibuat dari model terbaru di
revisi awal) dilewati.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "f0a1b2c3d4e6"
down_revision: Union[str, Sequence[str], None] = "e9f0a1b2c3d4"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    columns = {column["name"] for column in sa.inspect(op.get_bind()).get_columns("etl_job_logs")}
    if "started_by" in columns:
        return
    op.add_column(
        "etl_job_logs",
        sa.Column(
            "started_by", sa.UUID(), sa.ForeignKey("users.id", name="etl_job_logs_started_by_fkey"), nullable=True
        ),
    )
    op.create_index("ix_etl_job_logs_started_by", "etl_job_logs", ["started_by"])


def downgrade() -> None:
    op.drop_index("ix_etl_job_logs_started_by", table_name="etl_job_logs")
    op.drop_column("etl_job_logs", "started_by")
