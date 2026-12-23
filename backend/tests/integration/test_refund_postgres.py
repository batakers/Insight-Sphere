"""Refund di PostgreSQL sungguhan: migrasi, dan beberapa refund untuk penjualan yang sama pada saat yang sama."""
from __future__ import annotations

import uuid

from sqlalchemy import create_engine, inspect
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session

from domains.finance import service as finance_service
from domains.finance.models import CashSession
from domains.finance.schemas import CashSessionCount
from domains.identity.models import User
from domains.inventory.models import Inventory
from domains.sales import refunds
from domains.sales import service as sales_service
from domains.sales.exceptions import RefundQuantityError, RefundTotalMismatchError
from domains.sales.models import Refund, TransactionItem
from domains.sales.schemas import RefundCreate, TransactionCreate, TransactionItemCreate
from tests.factories import add_open_shift
from tests.integration.test_alembic_upgrade import (  # noqa: F401  (fixture)
    _alembic,
    _assert_ok,
    fresh_alembic_database,
)
from tests.integration.test_discount_approval_postgres import _shape
from tests.integration.test_stock_guard_postgres import _seed_inventory
from tests.integration.test_stock_movements_postgres import _run_together

PREVIOUS = "c5e6f7a8b9d0"
TABLES = ("refunds", "refund_items")
PRICE = 10_000


def test_migration_can_be_undone_and_builds_the_same_tables_as_the_models(
    fresh_alembic_database: str, integration_engine: Engine,  # noqa: F811
) -> None:
    _assert_ok(_alembic(fresh_alembic_database, "upgrade", "head"))
    _assert_ok(_alembic(fresh_alembic_database, "downgrade", PREVIOUS))
    migrated = create_engine(fresh_alembic_database, pool_pre_ping=True)
    try:
        with migrated.connect() as conn:
            assert not set(TABLES) & set(inspect(conn).get_table_names())
            assert "unit_cost_at_time" not in {c["name"] for c in inspect(conn).get_columns("transaction_items")}
        _assert_ok(_alembic(fresh_alembic_database, "upgrade", "head"))
        with migrated.connect() as from_migration, integration_engine.connect() as from_models:
            for table in (*TABLES, "transaction_items"):
                assert _shape(from_migration, table) == _shape(from_models, table), table
    finally:
        migrated.dispose()


def _owner(session: Session, store_nbr: int) -> uuid.UUID:
    user = User(username=f"pg-pemilik-{uuid.uuid4().hex[:8]}", role="owner", pin_hash="hashed_pin")
    session.add(user)
    session.commit()
    add_open_shift(session, user.username, store_nbr)
    return user.id


def _actor(db: Session, user_id: uuid.UUID) -> sales_service.CheckoutActor:
    return sales_service.CheckoutActor(user_id=user_id, role="owner", store_nbr=None, user=db.get(User, user_id))


def _sell(session: Session, owner: uuid.UUID, store_nbr: int, product_id: str, quantity: int, method: str):
    sale = sales_service.create_single_transaction(
        session,
        TransactionCreate(
            store_nbr=store_nbr,
            payment_method=method,
            items=[TransactionItemCreate(
                product_id=uuid.UUID(product_id), quantity=quantity, unit_price_at_time=PRICE, version_at_transaction=1
            )],
        ),
        _actor(session, owner),
    )
    line = session.query(TransactionItem).filter_by(transaction_id=sale.id).one()
    ids = sale.id, line.id
    session.commit()
    return ids


def _refund(db: Session, owner: uuid.UUID, sale_id, item_id, **extra):
    request = RefundCreate(
        items=[{"item_id": item_id, "quantity": 1}], reason="wrong_item", total_amount=PRICE, **extra
    )
    return refunds.create_refund(db, sale_id, request, _actor(db, owner), ip_address=None, user_agent=None).id


def test_refunds_at_the_same_moment_never_exceed_what_was_bought(pg_session: Session) -> None:
    product_id, store_nbr = _seed_inventory(pg_session, stock=10)
    owners = [_owner(pg_session, store_nbr) for _ in range(5)]
    sale_id, item_id = _sell(pg_session, owners[0], store_nbr, product_id, 2, "QRIS")

    results = _run_together(
        pg_session, [lambda db, owner=owner: _refund(db, owner, sale_id, item_id) for owner in owners]
    )

    refused = [result for result in results if isinstance(result, (RefundQuantityError, RefundTotalMismatchError))]
    assert len(refused) == 3, results
    pg_session.rollback()
    assert pg_session.query(Refund).filter_by(transaction_id=sale_id).count() == 2
    assert pg_session.query(Inventory).filter_by(store_nbr=store_nbr).one().current_stock == 10


def test_the_same_refund_sent_twice_at_once_is_recorded_once(pg_session: Session) -> None:
    product_id, store_nbr = _seed_inventory(pg_session, stock=10)
    owner = _owner(pg_session, store_nbr)
    sale_id, item_id = _sell(pg_session, owner, store_nbr, product_id, 3, "CASH")
    key = uuid.uuid4().hex

    results = _run_together(
        pg_session, [lambda db: _refund(db, owner, sale_id, item_id, client_refund_id=key)] * 3
    )

    assert len(set(results)) == 1, results
    pg_session.rollback()
    assert pg_session.query(Refund).filter_by(transaction_id=sale_id).count() == 1


def test_refund_during_the_count_is_never_missing_from_the_shift(pg_session: Session) -> None:
    """Refund masuk sebelum hitungan (ikut dihitung), atau sesudahnya (hitungan batal)."""
    for _ in range(5):
        product_id, store_nbr = _seed_inventory(pg_session, stock=5)
        owner = _owner(pg_session, store_nbr)
        sale_id, item_id = _sell(pg_session, owner, store_nbr, product_id, 1, "CASH")
        shift_id = pg_session.query(CashSession.id).filter_by(cashier_id=owner).scalar()
        pg_session.rollback()

        def count(db):
            payload = {"role": "owner", "store_nbr": None}
            count_data = CashSessionCount(actual_closing_balance=0)
            return finance_service.count_shift(db, shift_id, count_data, db.get(User, owner), payload).difference

        difference, refund_id = _run_together(pg_session, [count, lambda db: _refund(db, owner, sale_id, item_id)])

        assert isinstance(refund_id, uuid.UUID), refund_id
        pg_session.rollback()
        shift = pg_session.get(CashSession, shift_id, populate_existing=True)
        # Dihitung sesudah refund: laci kosong dan cocok. Sebelum refund: hitungannya sudah tidak berlaku.
        assert (difference == 0 and shift.counted_at) or (difference == -PRICE and shift.counted_at is None)
