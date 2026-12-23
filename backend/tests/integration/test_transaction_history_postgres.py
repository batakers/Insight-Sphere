"""Uang diterima, dan riwayat transaksi di PostgreSQL sungguhan (nomor dicari di kolom uuid)."""
from __future__ import annotations

import uuid
from datetime import date, time

from sqlalchemy import create_engine, inspect, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session

from domains.sales import history
from domains.sales.models import Transaction
from domains.sales.service import CheckoutActor
from tests.factories import add_branch
from tests.integration.test_alembic_upgrade import (  # noqa: F401  (fixture)
    _alembic,
    _assert_ok,
    _insert,
    fresh_alembic_database,
)
from tests.integration.test_discount_approval_postgres import _shape
from tests.integration.test_stock_guard_postgres import _seed_cashier

PREVIOUS = "a3c4d5e6f7b8"
CASH_COLUMNS = {"cash_received", "change_amount"}
DAY = date(2031, 5, 4)  # jauh dari data test lain di database yang sama


def test_migration_keeps_old_sales_and_can_be_undone(
    fresh_alembic_database: str, integration_engine: Engine,  # noqa: F811
) -> None:
    _assert_ok(_alembic(fresh_alembic_database, "upgrade", "head"))
    _assert_ok(_alembic(fresh_alembic_database, "downgrade", PREVIOUS))
    engine = create_engine(fresh_alembic_database, pool_pre_ping=True)

    def columns(conn) -> set[str]:
        return {column["name"] for column in inspect(conn).get_columns("transactions")}

    try:
        with engine.begin() as conn:
            assert not CASH_COLUMNS & columns(conn)
            _insert(conn, "branches", store_nbr=1, branch_code="MDN-1", name="Cabang", address="-", is_active=True)
            _insert(conn, "transactions", store_nbr=1, date=DAY, time=time(9), total_amount=95_000,
                    payment_method="CASH", tax_rate=0, tax_amount=0)

        _assert_ok(_alembic(fresh_alembic_database, "upgrade", "head"))
        read = text("SELECT total_amount, cash_received, change_amount FROM transactions")
        with engine.begin() as conn:
            assert tuple(conn.execute(read).one()) == (95_000, None, None)
            conn.execute(text("UPDATE transactions SET cash_received = 100000"))
            assert tuple(conn.execute(read).one()) == (95_000, 100_000, 5_000)
        with engine.connect() as migrated, integration_engine.connect() as from_models:
            assert _shape(migrated, "transactions") == _shape(from_models, "transactions")

        _assert_ok(_alembic(fresh_alembic_database, "downgrade", PREVIOUS))
        with engine.connect() as conn:
            assert not CASH_COLUMNS & columns(conn)
            assert conn.execute(text("SELECT total_amount FROM transactions")).scalar_one() == 95_000
    finally:
        engine.dispose()


def test_history_finds_a_number_and_counts_the_day(pg_session: Session) -> None:
    store_nbr = 987
    add_branch(pg_session, store_nbr)
    actor = _seed_cashier(pg_session, store_nbr)
    ids = [uuid.UUID("ab12cd34-0000-4000-8000-000000000001"), uuid.UUID("ef56ab78-0000-4000-8000-000000000002")]
    for number, (sale_id, method) in enumerate(zip(ids, ("CASH", "QRIS"))):
        pg_session.add(Transaction(
            id=sale_id, store_nbr=store_nbr, date=DAY, time=time(9 + number), total_amount=10_000,
            payment_method=method, cashier_id=actor.user_id,
        ))
    pg_session.commit()
    owner = CheckoutActor(user_id=uuid.uuid4(), role="owner", store_nbr=None)
    try:
        everything = history.list_history(pg_session, owner, day=DAY)
        assert [item.id for item in everything["items"]] == ids[::-1]
        assert everything["counts"] == {"all": 2, "cash": 1, "qris": 1, "discount": 0, "refund": 0}
        assert everything["summary"] == {"count": 2, "branches": 1, "revenue": 20_000, "discount": 0, "refund": 0}

        assert history.list_history(pg_session, owner, day=DAY, query="AB")["total"] == 2
        assert history.list_history(pg_session, owner, day=DAY, query="cd34")["items"][0].id == ids[0]
        assert history.list_history(pg_session, owner, day=DAY, query=str(ids[1]).upper())["total"] == 1
        assert history.list_history(pg_session, actor, day=DAY, tab="qris")["total"] == 1
    finally:
        pg_session.query(Transaction).filter(Transaction.id.in_(ids)).delete()
        pg_session.commit()
