"""Barcode di PostgreSQL sungguhan: migrasi, dan barcode yang sama dikirim bersamaan."""
from __future__ import annotations

import uuid

from sqlalchemy import create_engine, inspect
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session

from domains.inventory import service as inv_service
from domains.inventory.exceptions import BarcodeTakenError
from domains.inventory.schemas import ProductCreate, ProductUpdate
from tests.integration.test_alembic_upgrade import (  # noqa: F401  (fixture)
    _alembic,
    _assert_ok,
    fresh_alembic_database,
)
from tests.integration.test_discount_approval_postgres import _shape
from tests.integration.test_stock_guard_postgres import _seed_cashier, _seed_inventory
from tests.integration.test_stock_movements_postgres import _run_together

PREVIOUS = "d6f7a8b9c0e1"


def test_migration_can_be_undone_and_matches_the_model(
    fresh_alembic_database: str, integration_engine: Engine,  # noqa: F811
) -> None:
    _assert_ok(_alembic(fresh_alembic_database, "upgrade", "head"))
    _assert_ok(_alembic(fresh_alembic_database, "downgrade", PREVIOUS))
    migrated = create_engine(fresh_alembic_database, pool_pre_ping=True)
    try:
        with migrated.connect() as conn:
            assert "barcode" not in {column["name"] for column in inspect(conn).get_columns("products")}
        _assert_ok(_alembic(fresh_alembic_database, "upgrade", "head"))
        with migrated.connect() as from_migration, integration_engine.connect() as from_models:
            assert _shape(from_migration, "products") == _shape(from_models, "products")
    finally:
        migrated.dispose()


def _product(barcode: str) -> ProductCreate:
    return ProductCreate(
        sku=f"PG-{uuid.uuid4().hex[:8]}", barcode=barcode, name="Barang", category="Sembako", base_price=1_000
    )


def test_the_same_barcode_at_once_is_accepted_once(pg_session: Session) -> None:
    product_id, store_nbr = _seed_inventory(pg_session, stock=1)
    user_id = _seed_cashier(pg_session, store_nbr).user_id
    code = uuid.uuid4().hex[:13]

    results = _run_together(
        pg_session,
        [lambda db: inv_service.create_product(db, _product(code), user_id).barcode] * 3
        + [lambda db: inv_service.update_product(db, product_id, ProductUpdate(barcode=code), user_id).barcode],
    )

    assert [result for result in results if isinstance(result, str)] == [code]
    assert [type(result) for result in results if not isinstance(result, str)] == [BarcodeTakenError] * 3
