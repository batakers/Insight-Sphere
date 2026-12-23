"""Layanan di PostgreSQL sungguhan: migrasinya bisa dibatalkan, sama dengan model, dan barang lama bukan layanan."""
from __future__ import annotations

from sqlalchemy import create_engine, inspect, text
from sqlalchemy.engine import Engine

from tests.integration.test_alembic_upgrade import (  # noqa: F401  (fixture)
    _alembic,
    _assert_ok,
    _product,
    fresh_alembic_database,
)
from tests.integration.test_discount_approval_postgres import _shape

PREVIOUS = "f9b0c1d2e3a4"
TABLES = ("service_price_tiers", "service_off_branches")


def test_migration_can_be_undone_and_matches_the_model(
    fresh_alembic_database: str, integration_engine: Engine,  # noqa: F811
) -> None:
    _assert_ok(_alembic(fresh_alembic_database, "upgrade", "head"))
    _assert_ok(_alembic(fresh_alembic_database, "downgrade", PREVIOUS))
    migrated = create_engine(fresh_alembic_database, pool_pre_ping=True)
    try:
        with migrated.begin() as conn:
            assert not set(TABLES) & set(inspect(conn).get_table_names())
            assert "is_service" not in {column["name"] for column in inspect(conn).get_columns("products")}
            _product(conn, "BARANG-LAMA")
        _assert_ok(_alembic(fresh_alembic_database, "upgrade", "head"))
        with migrated.connect() as from_migration, integration_engine.connect() as from_models:
            old = from_migration.execute(text("SELECT is_service, needs_waiting FROM products")).one()
            assert old == (False, False)
            for table in (*TABLES, "products"):
                assert _shape(from_migration, table) == _shape(from_models, table), table
    finally:
        migrated.dispose()
