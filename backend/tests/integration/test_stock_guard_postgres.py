"""Stok tidak pernah minus di Postgres, termasuk saat dua checkout berebut baris yang sama."""

from __future__ import annotations

import random
import threading
import time
import uuid

from sqlalchemy import text
from sqlalchemy.orm import Session, sessionmaker

from domains.branches.models import Branch
from domains.dataset.models import Store
from domains.identity.models import User
from domains.inventory import repository as inv_repo
from domains.inventory.models import Inventory, Product
from domains.sales import service as sales_service
from domains.sales.schemas import TransactionCreate, TransactionItemCreate
from tests.factories import add_open_shift


def _seed_inventory(session: Session, stock: int) -> tuple[str, int]:
    store_nbr = random.randint(100_000, 999_999)
    session.add(Store(store_nbr=store_nbr, city="Medan", state="Sumatera Utara", type="A", cluster=1))
    session.add(Branch(store_nbr=store_nbr, branch_code=f"PG-{store_nbr}", name="Cabang Guard", address="Jl. Guard"))
    product = Product(
        sku=f"PG-GUARD-{uuid.uuid4().hex[:8]}",
        name="Produk Guard",
        family="GROCERY I",
        category="Sembako",
        base_price=10_000.0,
        cost_price=1.0,
    )
    session.add(product)
    session.flush()
    session.add(Inventory(product_id=product.id, store_nbr=store_nbr, current_stock=stock, version=1))
    session.commit()
    return str(product.id), store_nbr


def _snapshot(session: Session, product_id: str, store_nbr: int) -> tuple[int, int]:
    row = inv_repo.get_stock_snapshot(session, product_id, store_nbr)
    return row.current_stock, row.version


def _wait_for_lock_waiter(session: Session, timeout: float = 5.0) -> bool:
    """True kalau ada koneksi lain di database ini yang sedang menunggu lock."""
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        waiting = session.execute(
            text(
                "SELECT count(*) FROM pg_stat_activity "
                "WHERE datname = current_database() AND wait_event_type = 'Lock'"
            )
        ).scalar()
        session.rollback()  # pg_stat_activity di-snapshot per transaksi
        if waiting:
            return True
        time.sleep(0.05)
    return False


def test_deduct_never_takes_stock_below_zero(pg_session: Session) -> None:
    product_id, store_nbr = _seed_inventory(pg_session, stock=2)

    assert inv_repo.deduct_stock_atomic(pg_session, product_id, store_nbr, 3, 1) is False
    assert _snapshot(pg_session, product_id, store_nbr) == (2, 1)

    assert inv_repo.deduct_stock_atomic(pg_session, product_id, store_nbr, 2, 1) is True
    pg_session.commit()
    assert _snapshot(pg_session, product_id, store_nbr) == (0, 2)

    assert inv_repo.deduct_stock_atomic(pg_session, product_id, store_nbr, 1, 2) is False
    assert _snapshot(pg_session, product_id, store_nbr) == (0, 2)


def test_concurrent_checkout_waits_for_row_lock_and_cannot_oversell(pg_session: Session) -> None:
    product_id, store_nbr = _seed_inventory(pg_session, stock=3)
    SessionLocal = sessionmaker(bind=pg_session.get_bind(), autoflush=False)

    first = SessionLocal()
    second = SessionLocal()
    second.execute(text("SET LOCAL lock_timeout = '10s'"))
    outcome: dict[str, object] = {}

    def second_checkout() -> None:
        try:
            outcome["deducted"] = inv_repo.deduct_stock_atomic(second, product_id, store_nbr, 2, 1)
            second.commit()
        except Exception as exc:  # pragma: no cover - surfaced by the assertion below
            outcome["error"] = exc
            second.rollback()

    try:
        # Checkout pertama memegang lock baris (belum commit); checkout kedua harus menunggu.
        assert inv_repo.deduct_stock_atomic(first, product_id, store_nbr, 2, 1) is True
        worker = threading.Thread(target=second_checkout)
        worker.start()
        assert _wait_for_lock_waiter(pg_session), "checkout kedua seharusnya menunggu lock baris"

        first.commit()
        worker.join(timeout=15)
        assert not worker.is_alive()
    finally:
        first.close()
        second.close()

    assert "error" not in outcome, outcome.get("error")
    assert outcome["deducted"] is False
    assert _snapshot(pg_session, product_id, store_nbr) == (1, 2)


def _seed_cashier(session: Session, store_nbr: int) -> sales_service.CheckoutActor:
    suffix = uuid.uuid4().hex[:8]
    user = User(username=f"pg-kasir-{suffix}", role="cashier", store_nbr=store_nbr, pin_hash="hashed_pin")
    session.add(user)
    session.commit()
    add_open_shift(session, user.username, store_nbr)
    return sales_service.CheckoutActor(user_id=user.id, role=user.role, store_nbr=store_nbr)


def _cash_sale(store_nbr: int, product_id: str, client_txn_id: str) -> TransactionCreate:
    line = TransactionItemCreate(
        product_id=uuid.UUID(product_id), quantity=1, unit_price_at_time=10_000.0, version_at_transaction=1
    )
    return TransactionCreate(store_nbr=store_nbr, payment_method="CASH", client_txn_id=client_txn_id, items=[line])
