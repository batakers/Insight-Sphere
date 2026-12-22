"""Shift dan kas di PostgreSQL sungguhan: migrasi, dan uang yang bergerak saat laci dihitung."""
from __future__ import annotations

import uuid

from sqlalchemy import create_engine, inspect, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session

from domains.finance import service as finance_service
from domains.finance.exceptions import ShiftAlreadyOpenError, ShiftNotCountedError
from domains.finance.models import CashSession, PettyCashTransaction
from domains.finance.schemas import CashSessionClose, CashSessionCount, CashSessionCreate, PettyCashCreate
from domains.identity.models import User
from domains.sales import service as sales_service
from domains.sales.exceptions import CheckoutError
from domains.sales.models import Transaction
from tests.integration.test_alembic_upgrade import (  # noqa: F401  (fixture)
    _alembic,
    _assert_ok,
    _insert,
    fresh_alembic_database,
)
from tests.integration.test_discount_approval_postgres import _shape
from tests.integration.test_stock_guard_postgres import _offline_transaction, _seed_cashier, _seed_inventory
from tests.integration.test_stock_movements_postgres import _run_together

PREVIOUS = "f2b3c4d5e6a7"
SHIFT_COLUMNS = {
    "counted_at", "count_attempts", "first_difference", "difference_note", "checked_by", "checked_at",
}
ROUNDS = 5


def _columns(conn, table: str) -> set[str]:
    return {column["name"] for column in inspect(conn).get_columns(table)}


def test_migration_keeps_old_shifts_and_can_be_undone(fresh_alembic_database: str) -> None:  # noqa: F811
    _assert_ok(_alembic(fresh_alembic_database, "upgrade", "head"))
    _assert_ok(_alembic(fresh_alembic_database, "downgrade", PREVIOUS))
    engine = create_engine(fresh_alembic_database, pool_pre_ping=True)
    cashier, shift = uuid.uuid4(), uuid.uuid4()
    try:
        with engine.begin() as conn:
            assert not SHIFT_COLUMNS & _columns(conn, "cash_sessions")
            assert "recorded_by" not in _columns(conn, "petty_cash_transactions")
            _insert(conn, "branches", store_nbr=1, branch_code="MDN-1", name="Cabang", address="-", is_active=True)
            _insert(conn, "users", id=cashier, username="lama", role="cashier", store_nbr=1, pin_hash="hashed_pin",
                    two_factor_enabled=False)
            _insert(conn, "cash_sessions", id=shift, cashier_id=cashier, store_nbr=1, opening_balance=200_000,
                    start_time="2026-12-20 01:00:00+00", status="open")

        _assert_ok(_alembic(fresh_alembic_database, "upgrade", "head"))
        with engine.connect() as conn:
            row = conn.execute(
                text("SELECT opening_balance, status, counted_at, count_attempts FROM cash_sessions")
            ).one()
        assert tuple(row) == (200_000, "open", None, 0)

        _assert_ok(_alembic(fresh_alembic_database, "downgrade", PREVIOUS))
        with engine.connect() as conn:
            assert conn.execute(text("SELECT opening_balance FROM cash_sessions")).scalar_one() == 200_000
            assert not SHIFT_COLUMNS & _columns(conn, "cash_sessions")
    finally:
        engine.dispose()


def test_migration_builds_the_same_tables_as_the_models(
    fresh_alembic_database: str, integration_engine: Engine,  # noqa: F811
) -> None:
    _assert_ok(_alembic(fresh_alembic_database, "upgrade", "head"))
    _assert_ok(_alembic(fresh_alembic_database, "downgrade", PREVIOUS))
    _assert_ok(_alembic(fresh_alembic_database, "upgrade", "head"))
    migrated = create_engine(fresh_alembic_database, pool_pre_ping=True)
    try:
        with migrated.connect() as from_migration, integration_engine.connect() as from_models:
            for table in ("cash_sessions", "petty_cash_transactions"):
                assert _shape(from_migration, table) == _shape(from_models, table), table
    finally:
        migrated.dispose()


def _payload(actor) -> dict:
    return {"role": actor.role, "store_nbr": actor.store_nbr}


def _shift_of(session: Session, actor) -> CashSession:
    session.rollback()
    return session.query(CashSession).filter_by(cashier_id=actor.user_id).one()


def test_opening_twice_at_once_leaves_one_shift(pg_session: Session) -> None:
    _, store_nbr = _seed_inventory(pg_session, stock=1)
    actor = _seed_cashier(pg_session, store_nbr)
    pg_session.delete(_shift_of(pg_session, actor))
    pg_session.commit()

    def open_one(db):
        user = db.get(User, actor.user_id)
        return finance_service.open_shift(db, CashSessionCreate(opening_balance=100_000), user, _payload(actor)).id

    results = _run_together(pg_session, [open_one] * 4)

    refused = [result for result in results if isinstance(result, ShiftAlreadyOpenError)]
    assert len(refused) == 3, results
    assert _shift_of(pg_session, actor).status == "open"


def test_sale_during_the_count_is_never_missing_from_the_shift(pg_session: Session) -> None:
    """Penjualan masuk sebelum hitungan (ikut dihitung), atau sesudahnya (hitungan batal)."""
    for _ in range(ROUNDS):
        product_id, store_nbr = _seed_inventory(pg_session, stock=5)
        actor = _seed_cashier(pg_session, store_nbr)
        shift_id = _shift_of(pg_session, actor).id
        sale = _offline_transaction(store_nbr, product_id, f"pg-shift-{uuid.uuid4().hex}")

        def count_and_close(db):
            user = db.get(User, actor.user_id)
            finance_service.count_shift(
                db, shift_id, CashSessionCount(actual_closing_balance=0), user, _payload(actor)
            )
            return finance_service.close_shift(db, shift_id, CashSessionClose(note="uji"), user, _payload(actor))

        closed, sold = _run_together(
            pg_session, [count_and_close, lambda db: sales_service.create_single_transaction(db, sale, actor).id]
        )

        shift = _shift_of(pg_session, actor)
        in_shift = (
            pg_session.query(Transaction).filter_by(cash_session_id=shift_id, payment_method="CASH").count()
        )
        if isinstance(sold, Exception):
            assert isinstance(sold, CheckoutError), sold
            assert in_shift == 0
        else:
            assert in_shift == 1
        if isinstance(closed, Exception):
            assert isinstance(closed, ShiftNotCountedError), closed
            assert shift.status == "open"
        else:
            assert shift.expected_closing_balance == in_shift * 10_000


def test_same_petty_cash_sent_twice_at_once_is_recorded_once(pg_session: Session) -> None:
    _, store_nbr = _seed_inventory(pg_session, stock=1)
    actor = _seed_cashier(pg_session, store_nbr)
    data = PettyCashCreate(
        cash_session_id=_shift_of(pg_session, actor).id, amount=15_000, description="Es batu", client_id=uuid.uuid4()
    )

    def record(db):
        return finance_service.record_petty_cash(db, data, db.get(User, actor.user_id), _payload(actor)).id

    assert _run_together(pg_session, [record] * 3) == [data.client_id] * 3
    assert pg_session.query(PettyCashTransaction).filter_by(cash_session_id=data.cash_session_id).count() == 1
