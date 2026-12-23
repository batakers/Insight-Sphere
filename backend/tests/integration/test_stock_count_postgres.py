"""Stock opname di PostgreSQL sungguhan: kiriman kembar, dan opname yang berjalan bersama penjualan."""
from __future__ import annotations

import uuid
from threading import Event

from sqlalchemy.orm import Session

from domains.inventory import service as inv_service
from domains.inventory.models import Inventory, Product
from domains.inventory.schemas import StockCountCreate, StockCountItem
from domains.sales import service as sales_service
from domains.sales.exceptions import CheckoutError
from domains.sales.schemas import TransactionCreate, TransactionItemCreate
from tests.integration.test_stock_guard_postgres import _seed_cashier, _seed_inventory, _wait_for_lock_waiter
from tests.integration.test_stock_movements_postgres import _movements, _run_together, _stock_row


def _sheet(store_nbr: int, product_ids: list[str], quantity: int) -> StockCountCreate:
    return StockCountCreate(
        client_id=uuid.uuid4(),
        store_nbr=store_nbr,
        items=[StockCountItem(product_id=item, quantity=quantity, version=1) for item in product_ids],
    )


def _sale(store_nbr: int, product_ids: list[str]) -> TransactionCreate:
    return TransactionCreate(
        store_nbr=store_nbr,
        payment_method="CASH",
        items=[
            TransactionItemCreate(
                product_id=uuid.UUID(item), quantity=1, unit_price_at_time=10_000.0, version_at_transaction=1
            )
            for item in product_ids
        ],
    )


def test_the_same_sheet_sent_twice_at_once_counts_once(pg_session: Session) -> None:
    product_id, store_nbr = _seed_inventory(pg_session, stock=10)
    user_id = _seed_cashier(pg_session, store_nbr).user_id
    sheet = _sheet(store_nbr, [product_id], 7)

    results = _run_together(pg_session, [lambda db: inv_service.record_stock_count(db, sheet, user_id)] * 4)

    assert results == [{"saved": 1, "changed": []}] * 4
    row = _stock_row(pg_session, product_id)
    assert (row.current_stock, row.version, len(_movements(pg_session, row.id))) == (7, 2, 1)


def test_a_count_never_overwrites_a_sale_made_at_the_same_moment(pg_session: Session) -> None:
    product_id, store_nbr = _seed_inventory(pg_session, stock=50)
    cashier = _seed_cashier(pg_session, store_nbr)

    counted, sold = _run_together(
        pg_session,
        [
            lambda db: inv_service.record_stock_count(db, _sheet(store_nbr, [product_id], 45), cashier.user_id),
            lambda db: sales_service.create_single_transaction(db, _sale(store_nbr, [product_id]), cashier).id,
        ],
    )

    stock = _stock_row(pg_session, product_id).current_stock
    if isinstance(sold, uuid.UUID):  # penjualan lebih dulu: hitungan lama tidak dipakai
        assert (counted["saved"], len(counted["changed"]), stock) == (0, 1, 49)
    else:  # opname lebih dulu: keranjang kasir ditolak dengan pesan yang jelas
        assert isinstance(sold, CheckoutError), sold
        assert (counted["saved"], stock) == (1, 45)


def test_a_sale_and_a_count_of_the_same_items_do_not_block_each_other(pg_session: Session, monkeypatch) -> None:
    """Penjualan ditahan setelah barang pertamanya sampai opname menunggu.

    Keranjangnya berurutan terbalik: tanpa urutan kunci yang sama, opname sudah memegang
    barang lain yang masih dibutuhkan penjualan, dan PostgreSQL membatalkan salah satunya.
    """
    first, store_nbr = _seed_inventory(pg_session, stock=50)
    product_ids = [first]
    for number in range(2):
        product = Product(
            sku=f"PG-OPNAME-{uuid.uuid4().hex[:8]}", name=f"Barang {number}", family="GROCERY I",
            category="Sembako", base_price=10_000.0,
        )
        pg_session.add(product)
        pg_session.flush()
        pg_session.add(Inventory(product_id=product.id, store_nbr=store_nbr, current_stock=50, version=1))
        product_ids.append(str(product.id))
    pg_session.commit()
    cashier = _seed_cashier(pg_session, store_nbr)
    ordered = sorted(product_ids)

    took_first_item = Event()
    deduct = sales_service.deduct_item_stock

    def deduct_and_hold(db, item, *args, **kwargs):
        deduct(db, item, *args, **kwargs)
        if not took_first_item.is_set():
            took_first_item.set()
            assert _wait_for_lock_waiter(pg_session), "opname should be waiting for the sale"

    monkeypatch.setattr(sales_service, "deduct_item_stock", deduct_and_hold)

    def count(db):
        assert took_first_item.wait(5)
        return inv_service.record_stock_count(db, _sheet(store_nbr, ordered, 45), cashier.user_id)

    sold, counted = _run_together(
        pg_session,
        [
            lambda db: sales_service.create_single_transaction(db, _sale(store_nbr, ordered[::-1]), cashier).id,
            count,
        ],
    )

    assert isinstance(sold, uuid.UUID), sold
    assert isinstance(counted, dict), counted
    assert (counted["saved"], len(counted["changed"])) == (0, 3)
    assert {_stock_row(pg_session, item).current_stock for item in ordered} == {49}
