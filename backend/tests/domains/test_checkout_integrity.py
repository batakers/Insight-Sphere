"""Integritas checkout kasir: harga dari server, stok tidak minus, rollback per transaksi.

Test di file ini memakai engine SQLite sendiri dengan session biasa (commit dan
rollback sungguhan), bukan session conftest yang dibungkus satu transaksi luar.
Dengan begitu rollback di service benar-benar diuji seperti di produksi.
"""
import uuid

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from core.database import Base, get_db
from domains.dataset.models import Store
from domains.inventory.models import Inventory, Product
from domains.sales import service as sales_service
from domains.sales.models import Transaction, TransactionItem
from domains.sales.schemas import TransactionItemCreate
from main import app

STORE_NBR = 1


@pytest.fixture
def session_factory():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    factory = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    with factory() as db:
        db.add(Store(store_nbr=STORE_NBR, city="Medan", state="Sumatera Utara", type="A", cluster=1))
        db.commit()
    yield factory
    Base.metadata.drop_all(bind=engine)
    engine.dispose()


@pytest.fixture
def checkout_client(session_factory):
    def override_get_db():
        db = session_factory()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.pop(get_db, None)


def _add_product(session_factory, *, sku, base_price, default_price=None, stock=10, version=1):
    with session_factory() as db:
        product = Product(
            sku=sku,
            name=f"Produk {sku}",
            family="GROCERY I",
            category="Sembako",
            unit="pcs",
            base_price=base_price,
            default_price=default_price,
            cost_price=1.0,
        )
        db.add(product)
        db.flush()
        product_id = str(product.id)
        db.add(
            Inventory(
                product_id=product.id,
                store_nbr=STORE_NBR,
                current_stock=stock,
                min_stock=1,
                max_stock=100,
                reorder_point=5,
                version=version,
            )
        )
        db.commit()
    return product_id


def _stock(session_factory, product_id):
    with session_factory() as db:
        row = (
            db.query(Inventory.current_stock, Inventory.version)
            .filter(Inventory.product_id == uuid.UUID(product_id), Inventory.store_nbr == STORE_NBR)
            .one()
        )
    return row.current_stock, row.version


def _transaction_count(session_factory):
    with session_factory() as db:
        return db.query(Transaction).count()


def _item(product_id, quantity, unit_price=10_000.0, version=1):
    return {
        "product_id": product_id,
        "quantity": quantity,
        "unit_price_at_time": unit_price,
        "version_at_transaction": version,
    }


def _transaction(items, client_txn_id=None):
    payload = {
        "store_nbr": STORE_NBR,
        "date": "2026-12-16",
        "time": "10:00:00",
        "payment_method": "CASH",
        "items": items,
    }
    if client_txn_id:
        payload["client_txn_id"] = client_txn_id
    return payload


@pytest.mark.parametrize(
    ("base_price", "default_price", "expected_unit_price"),
    [
        (15_000.0, 12_000.0, 12_000.0),
        (15_000.0, None, 15_000.0),
    ],
)
def test_checkout_uses_database_price_not_client_price(
    checkout_client, session_factory, base_price, default_price, expected_unit_price
):
    product_id = _add_product(session_factory, sku="HRG-1", base_price=base_price, default_price=default_price)

    response = checkout_client.post("/transactions/", json=_transaction([_item(product_id, 2, unit_price=1.0)]))

    assert response.status_code == 201, response.text
    assert response.json()["total_amount"] == expected_unit_price * 2
    with session_factory() as db:
        item = db.query(TransactionItem).one()
        assert item.unit_price_at_time == expected_unit_price
        assert item.subtotal == expected_unit_price * 2


def test_checkout_quantity_above_stock_returns_409_and_keeps_stock(checkout_client, session_factory):
    product_id = _add_product(session_factory, sku="STK-1", base_price=5_000.0, stock=2)

    response = checkout_client.post("/transactions/", json=_transaction([_item(product_id, 3)]))

    assert response.status_code == 409, response.text
    detail = response.json()["detail"]
    assert detail["code"] == "STOK_TIDAK_CUKUP"
    assert detail["product_id"] == product_id
    assert detail["available"] == 2
    assert detail["requested"] == 3
    assert _stock(session_factory, product_id) == (2, 1)
    assert _transaction_count(session_factory) == 0


def test_checkout_version_conflict_returns_409_with_its_own_code(checkout_client, session_factory):
    product_id = _add_product(session_factory, sku="VER-1", base_price=5_000.0, stock=10, version=2)

    response = checkout_client.post("/transactions/", json=_transaction([_item(product_id, 1, version=1)]))

    assert response.status_code == 409, response.text
    detail = response.json()["detail"]
    assert detail["code"] == "STOK_CONFLICT"
    assert detail["product_id"] == product_id
    assert _stock(session_factory, product_id) == (10, 2)


def test_checkout_second_item_failure_keeps_first_item_stock(checkout_client, session_factory):
    first_id = _add_product(session_factory, sku="ROL-1", base_price=5_000.0, stock=10)
    second_id = _add_product(session_factory, sku="ROL-2", base_price=5_000.0, stock=1)

    response = checkout_client.post(
        "/transactions/",
        json=_transaction([_item(first_id, 2), _item(second_id, 5)]),
    )

    assert response.status_code == 409, response.text
    assert response.json()["detail"]["product_id"] == second_id
    assert _stock(session_factory, first_id) == (10, 1)
    assert _stock(session_factory, second_id) == (1, 1)
    assert _transaction_count(session_factory) == 0


def test_checkout_rejects_inactive_product_without_touching_stock(checkout_client, session_factory):
    product_id = _add_product(session_factory, sku="OFF-1", base_price=5_000.0, stock=10)
    with session_factory() as db:
        db.query(Product).filter(Product.id == uuid.UUID(product_id)).update({"is_active": False})
        db.commit()

    response = checkout_client.post("/transactions/", json=_transaction([_item(product_id, 1)]))

    assert response.status_code == 400, response.text
    assert response.json()["detail"]["code"] == "PRODUK_TIDAK_TERSEDIA"
    assert _stock(session_factory, product_id) == (10, 1)
    assert _transaction_count(session_factory) == 0

def test_batch_sync_rolls_back_partially_deducted_transaction(checkout_client, session_factory):
    first_id = _add_product(session_factory, sku="BAT-1", base_price=5_000.0, stock=10)
    stale_id = _add_product(session_factory, sku="BAT-2", base_price=5_000.0, stock=10, version=3)
    other_id = _add_product(session_factory, sku="BAT-3", base_price=5_000.0, stock=10)

    response = checkout_client.post(
        "/transactions/batch",
        json={
            "transactions": [
                _transaction([_item(first_id, 2), _item(stale_id, 1, version=1)], client_txn_id="offline-1"),
                _transaction([_item(other_id, 1)], client_txn_id="offline-2"),
            ]
        },
    )

    assert response.status_code == 207, response.text
    data = response.json()
    assert (data["synced"], data["failed"]) == (1, 1)
    assert data["details"][0]["status"] == "failed"
    assert data["details"][0]["error_code"] == "STOK_CONFLICT"
    assert _stock(session_factory, first_id) == (10, 1)
    assert _stock(session_factory, stale_id) == (10, 3)
    assert _stock(session_factory, other_id) == (9, 2)
    assert _transaction_count(session_factory) == 1


def test_batch_sync_applies_stock_and_price_rules(checkout_client, session_factory):
    scarce_id = _add_product(session_factory, sku="BAT-4", base_price=5_000.0, stock=2)
    priced_id = _add_product(session_factory, sku="BAT-5", base_price=8_000.0, default_price=7_500.0, stock=10)

    response = checkout_client.post(
        "/transactions/batch",
        json={
            "transactions": [
                _transaction([_item(scarce_id, 3)], client_txn_id="offline-3"),
                _transaction([_item(priced_id, 2, unit_price=1.0)], client_txn_id="offline-4"),
            ]
        },
    )

    assert response.status_code == 207, response.text
    data = response.json()
    assert (data["synced"], data["failed"]) == (1, 1)
    assert data["details"][0]["error_code"] == "STOK_TIDAK_CUKUP"
    assert _stock(session_factory, scarce_id) == (2, 1)
    assert _stock(session_factory, priced_id) == (8, 2)
    with session_factory() as db:
        transaction = db.query(Transaction).one()
        assert transaction.client_txn_id == "offline-4"
        assert transaction.total_amount == 15_000.0


def test_price_items_loads_all_products_in_one_query(session_factory):
    product_ids = [_add_product(session_factory, sku=f"NQ-{n}", base_price=1_000.0 + n) for n in range(3)]
    engine = session_factory.kw["bind"]
    product_queries = []

    def record(conn, cursor, statement, parameters, context, executemany):
        if "FROM products" in statement:
            product_queries.append(statement)

    event.listen(engine, "before_cursor_execute", record)
    try:
        with session_factory() as db:
            items = [
                TransactionItemCreate(product_id=pid, quantity=1, unit_price_at_time=1.0, version_at_transaction=1)
                for pid in product_ids
            ]
            priced = sales_service.price_items(db, items)
    finally:
        event.remove(engine, "before_cursor_execute", record)

    assert [item.unit_price for item in priced] == [1_000.0, 1_001.0, 1_002.0]
    assert len(product_queries) == 1
