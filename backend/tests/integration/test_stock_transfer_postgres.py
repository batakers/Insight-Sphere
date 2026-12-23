"""Transfer stok di PostgreSQL sungguhan: kiriman kembar, kiriman berlawanan arah, dan ringkasan daftarnya."""
from __future__ import annotations

import random
import time
import uuid

from sqlalchemy.orm import Session

from domains.branches.models import Branch
from domains.inventory import service as inv_service
from domains.inventory.models import Inventory
from domains.inventory.schemas import StockTransferCreate
from tests.integration.test_stock_guard_postgres import _seed_cashier, _seed_inventory
from tests.integration.test_stock_movements_postgres import _run_together


def _two_branches(session: Session) -> tuple[str, int, int]:
    """Satu barang, 50 di cabang pertama dan 50 di cabang kedua."""
    product_id, first = _seed_inventory(session, stock=50)
    second = random.randint(1_000_000, 9_999_999)
    session.add(Branch(store_nbr=second, branch_code=f"PG-{second}", name="Cabang Tujuan", address="Jl. Tujuan"))
    session.flush()
    session.add(Inventory(product_id=uuid.UUID(product_id), store_nbr=second, current_stock=50, version=1))
    session.commit()
    return product_id, first, second


def _transfer(product_id: str, from_store: int, to_store: int, quantity: int) -> StockTransferCreate:
    return StockTransferCreate(
        product_id=product_id, from_store=from_store, to_store=to_store, quantity=quantity,
        reason="Uji serentak", client_id=uuid.uuid4(),
    )


def _levels(session: Session, product_id: str) -> dict[int, int]:
    session.rollback()
    rows = session.query(Inventory).filter(Inventory.product_id == uuid.UUID(product_id))
    return {row.store_nbr: row.current_stock for row in rows}


def test_the_same_transfer_sent_twice_at_once_counts_once(pg_session: Session) -> None:
    product_id, first, second = _two_branches(pg_session)
    user_id = _seed_cashier(pg_session, first).user_id
    transfer = _transfer(product_id, first, second, 20)

    results = _run_together(
        pg_session, [lambda db: inv_service.record_stock_transfer(db, transfer, user_id)["stock_after"]] * 4
    )

    assert results == [30] * 4
    assert _levels(pg_session, product_id) == {first: 30, second: 70}
    listed = inv_service.list_stock_movements(pg_session, product_id=uuid.UUID(product_id))
    assert [(row["movement_type"], row["count"]) for row in listed["summary"]] == [("TRANSFER", 1)]
    assert (listed["total"], listed["items"][0]["other_stock_after"]) == (1, 70)


def test_two_branches_sending_to_each_other_do_not_block(pg_session: Session, monkeypatch) -> None:
    product_id, first, second = _two_branches(pg_session)
    user_id = _seed_cashier(pg_session, first).user_id
    there, back = _transfer(product_id, first, second, 20), _transfer(product_id, second, first, 5)
    lock = inv_service.inv_repo.lock_active_stock

    def lock_and_pause(*args):
        row = lock(*args)
        time.sleep(0.3)  # memberi waktu kiriman lawan mengambil baris pertamanya
        return row

    monkeypatch.setattr(inv_service.inv_repo, "lock_active_stock", lock_and_pause)

    results = _run_together(
        pg_session,
        [
            lambda db: inv_service.record_stock_transfer(db, there, user_id)["quantity"],
            lambda db: inv_service.record_stock_transfer(db, back, user_id)["quantity"],
        ],
    )

    assert results == [-20, -5]
    assert _levels(pg_session, product_id) == {first: 35, second: 65}
