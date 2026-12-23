"""Catatan batch AI: tabel ai_batch_runs (SPEC 4.7, T6-05)

Revision ID: d9e0f1a2b3c4
Revises: c8d9e0f1a2b3
Create Date: 2026-12-24 09:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "d9e0f1a2b3c4"
down_revision: Union[str, Sequence[str], None] = "c8d9e0f1a2b3"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    if "ai_batch_runs" in sa.inspect(op.get_bind()).get_table_names():
        return
    now = sa.text("now()")
    op.create_table(
        "ai_batch_runs",
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("finished_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("trigger", sa.String(), nullable=False),
        sa.Column("error", sa.String(), nullable=True),
        sa.Column("log_url", sa.String(), nullable=True),
        sa.Column("model_version", sa.String(), nullable=True),
        sa.Column("replayed_day", sa.Date(), nullable=True),
        sa.Column("forecasts", sa.Integer(), server_default="0", nullable=False),
        sa.Column("branches", sa.Integer(), server_default="0", nullable=False),
        sa.Column("accuracy", sa.JSON(), nullable=True),
        sa.Column(
            "id", postgresql.UUID(as_uuid=True), server_default=sa.text("gen_random_uuid()"), nullable=False
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=now, nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=now, nullable=False),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_ai_batch_runs_id", "ai_batch_runs", ["id"], unique=False)
    op.create_index("ix_ai_batch_runs_started_at", "ai_batch_runs", ["started_at"], unique=False)


def downgrade() -> None:
    op.drop_table("ai_batch_runs")
