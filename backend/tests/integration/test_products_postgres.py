"""Barang baru dan stok awal di PostgreSQL sungguhan: dua kiriman bersamaan hanya tersimpan sekali."""
from __future__ import annotations

import time
import uuid

import pytest
from fastapi import HTTPException
from sqlalchemy import text
from sqlalchemy.orm import Session, sessionmaker

from domains.inventory import repository as inv_repo
from domains.inventory import service as inv_service
from domains.inventory.exceptions import SkuTakenError, StockExistsError, TooManyProductsError
from domains.inventory.models import Inventory, Product, StockMovement
from domains.inventory.schemas import ProductCreate, ProductUpdate, StockStart
from tests.integration.test_stock_guard_postgres import _seed_cashier, _seed_inventory
from tests.integration.test_stock_movements_postgres import _run_together


def _stock_and_records(session: Session, product_id) -> tuple[list[int], int]:
    session.rollback()
    rows = session.query(Inventory).filter(Inventory.product_id == product_id).all()
    records = session.query(StockMovement).filter(StockMovement.inventory_id.in_([row.id for row in rows])).count()
    return [row.current_stock for row in rows], records


def test_the_same_new_product_sent_twice_at_once_is_saved_once(pg_session: Session) -> None:
    _, store_nbr = _seed_inventory(pg_session, stock=1)
    user_id = _seed_cashier(pg_session, store_nbr).user_id
    sku = f"PG-NEW-{uuid.uuid4().hex[:8]}"
    data = ProductCreate(
        sku=sku, name="Kertas", category="Kertas", base_price=48_000,
        initial_stocks=[StockStart(store_nbr=store_nbr, quantity=12)],
    )

    results = _run_together(pg_session, [lambda db: inv_service.create_product(db, data, user_id).id] * 2)

    assert [type(r) for r in results if isinstance(r, Exception)] == [SkuTakenError], results
    pg_session.rollback()
    product = pg_session.query(Product).filter(Product.sku == sku).one()
    assert _stock_and_records(pg_session, product.id) == ([12], 1)


def test_first_stock_for_a_branch_sent_twice_at_once_counts_once(pg_session: Session) -> None:
    _, store_nbr = _seed_inventory(pg_session, stock=1)
    user_id = _seed_cashier(pg_session, store_nbr).user_id
    data = ProductCreate(sku=f"PG-ADD-{uuid.uuid4().hex[:8]}", name="Kertas", category="Kertas", base_price=48_000)
    product_id = inv_service.create_product(pg_session, data, user_id).id
    change = ProductUpdate(initial_stocks=[StockStart(store_nbr=store_nbr, quantity=30)])

    results = _run_together(
        pg_session, [lambda db: inv_service.update_product(db, str(product_id), change, user_id).id] * 2
    )

    assert [type(r) for r in results if isinstance(r, Exception)] == [StockExistsError], results
    assert _stock_and_records(pg_session, product_id) == ([30], 1)


def test_two_new_products_at_once_do_not_pass_the_limit(pg_session: Session, monkeypatch) -> None:
    _, store_nbr = _seed_inventory(pg_session, stock=1)
    user_id = _seed_cashier(pg_session, store_nbr).user_id
    count = inv_repo.count_products
    monkeypatch.setattr(inv_service, "MAX_PRODUCTS", count(pg_session) + 1)

    def slow_count(db):
        found = count(db)
        time.sleep(0.3)  # tanpa kunci, keduanya sudah menghitung sebelum ada yang menyimpan
        return found

    monkeypatch.setattr(inv_repo, "count_products", slow_count)

    def job(db):
        data = ProductCreate(sku=f"PG-MAX-{uuid.uuid4().hex[:8]}", name="Pena", category="Alat tulis", base_price=1_000)
        return inv_service.create_product(db, data, user_id).id

    results = _run_together(pg_session, [job, job])

    assert [type(result) for result in results if isinstance(result, Exception)] == [TooManyProductsError], results


def test_a_long_import_does_not_hold_up_everyone_who_waits_for_it(pg_session: Session) -> None:
    """Yang menunggu memegang koneksi database, dan kasir memakai koneksi yang sama."""
    factory = sessionmaker(bind=pg_session.get_bind(), autoflush=False)

    with factory() as importing, factory() as adding:
        inv_service.lock_room(importing)
        started = time.monotonic()
        with pytest.raises(HTTPException) as busy:
            inv_service.lock_room(adding)

        assert (busy.value.status_code, busy.value.detail["code"]) == (503, "SERVER_PENUH")
        assert time.monotonic() - started < 5
        importing.commit()
        inv_service.lock_room(adding)
        assert adding.execute(text("SHOW lock_timeout")).scalar() == "0", "batasnya hanya untuk kunci ini"
