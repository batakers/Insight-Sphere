"""Indeks login_activities (username_attempted, timestamp) untuk batas login per username

Revision ID: b8c9d0e1f2a3
Revises: a7b8c9d0e1f2
Create Date: 2026-12-21 12:00:00.000000

Batas percobaan gagal per username (`domains.identity.repository.count_login_failures_since`)
menghitung baris per `username_attempted` dalam 15 menit terakhir di setiap
percobaan masuk. Indeks gabungan ini membuat dua query agregatnya cukup membaca
rentang indeks.

Aman untuk data produksi:
- Di Postgres indeks dibangun `CONCURRENTLY` (di luar transaksi, lewat
  `autocommit_block`), jadi tabel tidak dikunci untuk tulis selama dibangun:
  login tetap bisa mencatat riwayat masuk.
- Idempotent: `IF NOT EXISTS` / `IF EXISTS`. Build CONCURRENTLY yang gagal
  meninggalkan indeks INVALID bernama sama; itu dibuang dulu supaya tidak
  dilewati oleh `IF NOT EXISTS`.
- Database kosong dibuat dari model terbaru oleh revisi awal, yang sudah memuat
  indeks ini.
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


revision: str = "b8c9d0e1f2a3"
down_revision: Union[str, Sequence[str], None] = "a7b8c9d0e1f2"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

INDEX_NAME = "ix_login_activities_username_time"


def _is_postgres() -> bool:
    return op.get_bind().dialect.name == "postgresql"


def upgrade() -> None:
    if not _is_postgres():
        op.create_index(
            INDEX_NAME, "login_activities", ["username_attempted", "timestamp"], if_not_exists=True
        )
        return

    with op.get_context().autocommit_block():
        invalid = op.get_bind().execute(
            sa.text(
                "SELECT 1 FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid "
                "WHERE c.relname = :name AND NOT i.indisvalid"
            ),
            {"name": INDEX_NAME},
        ).first()
        if invalid:
            op.execute(f"DROP INDEX CONCURRENTLY IF EXISTS {INDEX_NAME}")
        op.execute(
            f"CREATE INDEX CONCURRENTLY IF NOT EXISTS {INDEX_NAME} "
            "ON login_activities (username_attempted, timestamp)"
        )


def downgrade() -> None:
    if not _is_postgres():
        op.drop_index(INDEX_NAME, table_name="login_activities", if_exists=True)
        return

    with op.get_context().autocommit_block():
        op.execute(f"DROP INDEX CONCURRENTLY IF EXISTS {INDEX_NAME}")
