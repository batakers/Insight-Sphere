"""Antrian di PostgreSQL: penjualan yang bersamaan mendapat nomor berbeda, dan migrasinya sama dengan model."""
from __future__ import annotations

import time
import uuid

import pytest
from sqlalchemy import create_engine, inspect
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session

from core import fonnte
from core.config import settings
from domains.identity.models import User
from domains.inventory.models import Product
from domains.queue import messages
from domains.queue import service as queue_service
from domains.queue.models import NOTED, PENDING, READY, WORKING, QueueMessage, QueueOrder
from domains.queue.schemas import QueueMove, QueueRequest
from domains.sales import service as sales_service
from domains.sales.schemas import TransactionCreate, TransactionItemCreate
from tests.integration.test_alembic_upgrade import (  # noqa: F401  (fixture)
    _alembic,
    _assert_ok,
    fresh_alembic_database,
)
from tests.integration.test_discount_approval_postgres import _shape
from tests.integration.test_stock_guard_postgres import _seed_cashier, _seed_inventory
from tests.integration.test_stock_movements_postgres import _run_together

PREVIOUS = "b1c2d3e4f5a6"
TABLES = ("queue_orders", "queue_jobs", "queue_events", "queue_messages")


def test_sales_at_the_same_moment_get_different_numbers(pg_session: Session) -> None:
    _, store_nbr = _seed_inventory(pg_session, stock=1)
    service = Product(
        sku=f"PG-JILID-{uuid.uuid4().hex[:8]}", name="Jilid", category="Jilid", family="LAYANAN", unit="buku",
        base_price=15_000, is_service=True, needs_waiting=True, work_minutes=60,
    )
    pg_session.add(service)
    pg_session.commit()
    service_id = service.id

    def sell(actor):
        return lambda session: sales_service.create_single_transaction(session, TransactionCreate(
            store_nbr=store_nbr,
            payment_method="QRIS",
            queue=QueueRequest(customer_name="Rina"),
            items=[TransactionItemCreate(
                product_id=service_id, quantity=1, unit_price_at_time=1, version_at_transaction=0, queued=True,
            )],
        ), actor).id

    results = _run_together(pg_session, [sell(_seed_cashier(pg_session, store_nbr)) for _ in range(5)])

    assert all(isinstance(result, uuid.UUID) for result in results), results
    pg_session.rollback()
    numbers = [row.number for row in pg_session.query(QueueOrder.number).filter_by(store_nbr=store_nbr)]
    assert sorted(numbers) == [1, 2, 3, 4, 5]


def test_two_senders_at_once_send_each_message_once(pg_session: Session, monkeypatch) -> None:
    _, store_nbr = _seed_inventory(pg_session, stock=1)
    service = Product(
        sku=f"PG-JILID-{uuid.uuid4().hex[:8]}", name="Jilid", category="Jilid", family="LAYANAN", unit="buku",
        base_price=15_000, is_service=True, needs_waiting=True, work_minutes=60,
    )
    pg_session.add(service)
    pg_session.commit()
    actor, sent = _seed_cashier(pg_session, store_nbr), []
    monkeypatch.setattr(settings, "FONNTE_TOKEN", "token-uji")
    monkeypatch.setattr(messages, "SEND_DELAY_SECONDS", 0)

    def slow_send(phone, text):
        sent.append(text)
        time.sleep(0.2)
        return fonnte.Result(ok=True)

    monkeypatch.setattr(fonnte, "send", slow_send)
    for _ in range(3):
        sales_service.create_single_transaction(pg_session, TransactionCreate(
            store_nbr=store_nbr,
            payment_method="QRIS",
            queue=QueueRequest(customer_name="Rina", customer_phone="081234567890"),
            items=[TransactionItemCreate(
                product_id=service.id, quantity=1, unit_price_at_time=1, version_at_transaction=0, queued=True,
            )],
        ), actor)

    results = _run_together(pg_session, [messages.send_pending, messages.send_pending])

    assert sum(results) == 3, results
    assert len(sent) == len(set(sent)) == 3


@pytest.mark.parametrize("same,limit,allowed", [("phone", "MAX_PER_PHONE", 6), ("cashier", "MAX_PER_CASHIER", 4)])
def test_ten_orders_ready_at_once_stay_within_the_daily_limit(
    pg_session: Session, monkeypatch, same: str, limit: str, allowed: int
) -> None:
    _, store_nbr = _seed_inventory(pg_session, stock=1)
    service = Product(
        sku=f"PG-JILID-{uuid.uuid4().hex[:8]}", name="Jilid", category="Jilid", family="LAYANAN", unit="buku",
        base_price=15_000, is_service=True, needs_waiting=True, work_minutes=60,
    )
    pg_session.add(service)
    pg_session.commit()
    first, orders, start = _seed_cashier(pg_session, store_nbr), [], uuid.uuid4().int % 10**6
    for number in range(10):  # tanpa token, jadi pesan "dibuat" hanya dicatat dan tidak ikut dihitung
        actor = first if same == "cashier" else _seed_cashier(pg_session, store_nbr)
        phone = f"0812{start:06d}{0 if same == 'phone' else number}"
        sale = sales_service.create_single_transaction(pg_session, TransactionCreate(
            store_nbr=store_nbr,
            payment_method="QRIS",
            queue=QueueRequest(customer_name="Rina", customer_phone=phone),
            items=[TransactionItemCreate(
                product_id=service.id, quantity=1, unit_price_at_time=1, version_at_transaction=0, queued=True,
            )],
        ), actor)
        orders.append((sale.queue.id, actor.user_id))
    pg_session.query(QueueOrder).filter(QueueOrder.id.in_([order for order, _ in orders])).update({"status": WORKING})
    pg_session.commit()
    monkeypatch.setattr(settings, "FONNTE_TOKEN", "token-uji")
    monkeypatch.setattr(messages, limit, allowed)

    def ready(order_id, user_id):
        step = QueueMove(current=WORKING, status=READY)
        return lambda session: queue_service.move(
            session, order_id, step, user=session.get(User, user_id), store_nbr=store_nbr
        ).status

    results = _run_together(pg_session, [ready(*order) for order in orders])

    assert results == [READY] * 10
    pg_session.rollback()
    statuses = [
        row.status for row in pg_session.query(QueueMessage.status)
        .filter(QueueMessage.order_id.in_([order for order, _ in orders]), QueueMessage.kind == READY)
    ]
    assert (statuses.count(PENDING), statuses.count(NOTED)) == (allowed, 10 - allowed)


def test_migration_can_be_undone_and_matches_the_model(
    fresh_alembic_database: str, integration_engine: Engine,  # noqa: F811
) -> None:
    _assert_ok(_alembic(fresh_alembic_database, "upgrade", "head"))
    _assert_ok(_alembic(fresh_alembic_database, "downgrade", PREVIOUS))
    migrated = create_engine(fresh_alembic_database, pool_pre_ping=True)
    try:
        with migrated.connect() as conn:
            assert not set(TABLES) & set(inspect(conn).get_table_names())
        _assert_ok(_alembic(fresh_alembic_database, "upgrade", "head"))
        with migrated.connect() as from_migration, integration_engine.connect() as from_models:
            for table in TABLES:
                assert _shape(from_migration, table) == _shape(from_models, table), table
    finally:
        migrated.dispose()
