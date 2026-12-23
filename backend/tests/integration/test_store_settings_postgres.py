"""Tabel pengaturan toko di PostgreSQL sungguhan: migrasinya bisa dibatalkan dan sama dengan model."""
from __future__ import annotations

from sqlalchemy import create_engine, inspect
from sqlalchemy.engine import Engine

from tests.integration.test_alembic_upgrade import (  # noqa: F401  (fixture)
    _alembic,
    _assert_ok,
    fresh_alembic_database,
)
from tests.integration.test_discount_approval_postgres import _shape

PREVIOUS = "e8a9b0c1d2f3"


def test_migration_can_be_undone_and_matches_the_model(
    fresh_alembic_database: str, integration_engine: Engine,  # noqa: F811
) -> None:
    _assert_ok(_alembic(fresh_alembic_database, "upgrade", "head"))
    _assert_ok(_alembic(fresh_alembic_database, "downgrade", PREVIOUS))
    migrated = create_engine(fresh_alembic_database, pool_pre_ping=True)
    try:
        with migrated.connect() as conn:
            assert "store_settings" not in inspect(conn).get_table_names()
        _assert_ok(_alembic(fresh_alembic_database, "upgrade", "head"))
        with migrated.connect() as from_migration, integration_engine.connect() as from_models:
            assert _shape(from_migration, "store_settings") == _shape(from_models, "store_settings")
    finally:
        migrated.dispose()
