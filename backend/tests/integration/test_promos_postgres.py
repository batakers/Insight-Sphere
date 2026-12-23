"""Promo di PostgreSQL sungguhan: migrasinya bisa dibatalkan, sama dengan model, dan subtotal lama tetap benar."""
from __future__ import annotations

from sqlalchemy import create_engine, inspect, text
from sqlalchemy.engine import Engine

from tests.integration.test_alembic_upgrade import (  # noqa: F401  (fixture)
    _alembic,
    _assert_ok,
    fresh_alembic_database,
)
from tests.integration.test_discount_approval_postgres import _shape

PREVIOUS = "a0c1d2e3f4b5"
TABLES = ("promos", "promo_targets", "promo_branches")


def test_migration_can_be_undone_and_keeps_old_totals(
    fresh_alembic_database: str, integration_engine: Engine,  # noqa: F811
) -> None:
    _assert_ok(_alembic(fresh_alembic_database, "upgrade", "head"))
    _assert_ok(_alembic(fresh_alembic_database, "downgrade", PREVIOUS))
    migrated = create_engine(fresh_alembic_database, pool_pre_ping=True)
    try:
        with migrated.begin() as conn:
            assert not set(TABLES) & set(inspect(conn).get_table_names())
            assert "promo_amount" not in {column["name"] for column in inspect(conn).get_columns("transactions")}
            conn.execute(text(
                "INSERT INTO branches (store_nbr, branch_code, name, address, is_active) "
                "VALUES (1, 'P', 'Pusat', '-', true)"
            ))
            conn.execute(text(
                "INSERT INTO transactions (store_nbr, date, time, total_amount, discount_amount, payment_method, "
                "tax_rate, tax_amount) VALUES (1, '2026-12-01', '10:00', 90000, 10000, 'CASH', 0, 0)"
            ))
        _assert_ok(_alembic(fresh_alembic_database, "upgrade", "head"))
        with migrated.begin() as from_migration, integration_engine.connect() as from_models:
            old = from_migration.execute(text("SELECT subtotal_amount, promo_amount FROM transactions")).one()
            assert old == (100_000, 0)
            from_migration.execute(text("UPDATE transactions SET promo_amount = 5000, total_amount = 85000"))
            assert from_migration.execute(text("SELECT subtotal_amount FROM transactions")).scalar() == 100_000
            for table in (*TABLES, "transactions", "transaction_items"):
                assert _shape(from_migration, table) == _shape(from_models, table), table
    finally:
        migrated.dispose()
