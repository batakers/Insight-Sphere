"""Integritas checkout kasir: harga dari server, stok tidak minus, rollback per transaksi.

Test di file ini memakai engine SQLite sendiri dengan session biasa (commit dan
rollback sungguhan), bukan session conftest yang dibungkus satu transaksi luar.
Dengan begitu rollback di service benar-benar diuji seperti di produksi.

`checkout_client` login sebagai kasir toko 1 dan `admin_checkout_client` sebagai
admin (override payload JWT); `anonymous_client` tanpa login, untuk menguji
endpoint checkout menolak 401.

SQLite dijalankan dengan `PRAGMA foreign_keys=ON` supaya FK (mis. stok dan
transaksi ke `branches.store_nbr`) ikut diuji, seperti di Postgres.
"""
import uuid
from datetime import datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from core.clock import WIB
from core.database import Base, get_db
from core.security import get_current_user_payload
from domains.branches.models import Branch
from domains.dataset.models import Store
from domains.identity import service as identity_service
from domains.identity.models import User
from domains.inventory.models import Inventory, Product, StockMovement
from domains.observability.models import AuditEvent
from domains.sales import service as sales_service
from domains.sales.models import Transaction, TransactionItem
from domains.sales.schemas import TransactionItemCreate
from main import app
from tests.factories import add_open_shift

STORE_NBR = 1
OTHER_STORE_NBR = 2
CASHIER_USERNAME = "kasir_toko_1"
ADMIN_USERNAME = "admin_checkout"


@pytest.fixture
def session_factory():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    event.listen(engine, "connect", lambda conn, _: conn.execute("PRAGMA foreign_keys=ON"))
    Base.metadata.create_all(bind=engine)
    factory = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    with factory() as db:
        db.add(Store(store_nbr=STORE_NBR, city="Medan", state="Sumatera Utara", type="A", cluster=1))
        db.add(Store(store_nbr=OTHER_STORE_NBR, city="Binjai", state="Sumatera Utara", type="B", cluster=2))
        db.add(Branch(store_nbr=STORE_NBR, branch_code="MDN-01", name="Cabang Medan", address="Jl. Medan"))
        db.add(Branch(store_nbr=OTHER_STORE_NBR, branch_code="BNJ-01", name="Cabang Binjai", address="Jl. Binjai"))
        db.add(
            User(
                username=CASHIER_USERNAME,
                email="kasir1@test.com",
                full_name="Kasir Toko 1",
                role="cashier",
                store_nbr=STORE_NBR,
                pin_hash="hashed_pin",
            )
        )
        db.add(
            User(
                username=ADMIN_USERNAME,
                email="admin.checkout@test.com",
                full_name="Admin Checkout",
                role="admin",
                pin_hash="hashed_pin",
            )
        )
        db.commit()
        # Keduanya sudah membuka shift di toko 1; test cabang lain memindahkan shift-nya.
        for username in (CASHIER_USERNAME, ADMIN_USERNAME):
            add_open_shift(db, username, STORE_NBR)
    yield factory
    Base.metadata.drop_all(bind=engine)
    engine.dispose()


@pytest.fixture
def anonymous_client(session_factory):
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


@pytest.fixture
def checkout_client(anonymous_client):
    app.dependency_overrides[get_current_user_payload] = lambda: {
        "sub": CASHIER_USERNAME,
        "role": "cashier",
        "store_nbr": STORE_NBR,
    }
    yield anonymous_client
    app.dependency_overrides.pop(get_current_user_payload, None)


@pytest.fixture
def admin_checkout_client(anonymous_client):
    app.dependency_overrides[get_current_user_payload] = lambda: {
        "sub": ADMIN_USERNAME,
        "role": "admin",
        "store_nbr": None,
    }
    yield anonymous_client
    app.dependency_overrides.pop(get_current_user_payload, None)


def _move_shift(session_factory, username, store_nbr):
    with session_factory() as db:
        add_open_shift(db, username, store_nbr)


def _user_id(session_factory, username):
    with session_factory() as db:
        return db.query(User.id).filter(User.username == username).scalar()


def _store_id(session_factory, store_nbr):
    with session_factory() as db:
        return db.query(Store.id).filter(Store.store_nbr == store_nbr).scalar()


def _add_product(session_factory, *, sku, base_price, default_price=None, stock=10, version=1, store_nbr=STORE_NBR):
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
                store_nbr=store_nbr,
                current_stock=stock,
                min_stock=1,
                max_stock=100,
                reorder_point=5,
                version=version,
            )
        )
        db.commit()
    return product_id


def _stock(session_factory, product_id, store_nbr=STORE_NBR):
    with session_factory() as db:
        row = (
            db.query(Inventory.current_stock, Inventory.version)
            .filter(Inventory.product_id == uuid.UUID(product_id), Inventory.store_nbr == store_nbr)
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


def _transaction(items, client_txn_id=None, store_nbr=STORE_NBR, **extra):
    payload = {
        "date": "2026-12-16",
        "time": "10:00:00",
        "payment_method": "CASH",
        "items": items,
        **extra,
    }
    if store_nbr is not None:
        payload["store_nbr"] = store_nbr
    if client_txn_id:
        payload["client_txn_id"] = client_txn_id
    return payload


CHECKOUT_ENDPOINTS = [
    pytest.param("/transactions/", lambda tx: tx, id="single"),
    pytest.param("/transactions/batch", lambda tx: {"transactions": [tx]}, id="batch"),
]


@pytest.mark.parametrize(("path", "body"), CHECKOUT_ENDPOINTS)
@pytest.mark.parametrize(
    "headers",
    [
        pytest.param({}, id="no-token"),
        pytest.param({"Authorization": "Bearer not-a-jwt"}, id="invalid-token"),
    ],
)
def test_checkout_endpoints_reject_unauthenticated_request(
    anonymous_client, session_factory, path, body, headers
):
    product_id = _add_product(session_factory, sku="AUTH-1", base_price=5_000.0, stock=10)

    response = anonymous_client.post(path, json=body(_transaction([_item(product_id, 1)])), headers=headers)

    assert response.status_code == 401, response.text
    assert "available" not in response.text
    assert _stock(session_factory, product_id) == (10, 1)
    assert _transaction_count(session_factory) == 0


def test_checkout_accepts_signed_cashier_token(anonymous_client, session_factory):
    product_id = _add_product(session_factory, sku="AUTH-2", base_price=5_000.0, stock=10)
    token = identity_service.create_access_token(
        {"sub": CASHIER_USERNAME, "role": "cashier", "store_nbr": STORE_NBR},
        expires_delta=timedelta(minutes=5),
    )

    response = anonymous_client.post(
        "/transactions/",
        json=_transaction([_item(product_id, 2)]),
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 201, response.text
    assert _stock(session_factory, product_id) == (8, 2)


@pytest.mark.parametrize(("path", "body"), CHECKOUT_ENDPOINTS)
@pytest.mark.parametrize("payload_cashier", ["other-user", "omitted"])
def test_checkout_records_logged_in_user_as_cashier(
    checkout_client, session_factory, path, body, payload_cashier
):
    product_id = _add_product(session_factory, sku="CSH-1", base_price=5_000.0, stock=10)
    extra = {}
    if payload_cashier == "other-user":
        extra["cashier_id"] = str(_user_id(session_factory, ADMIN_USERNAME))

    response = checkout_client.post(path, json=body(_transaction([_item(product_id, 1)], **extra)))

    assert response.status_code in (201, 207), response.text
    with session_factory() as db:
        transaction = db.query(Transaction).one()
        assert transaction.cashier_id == _user_id(session_factory, CASHIER_USERNAME)


def test_cashier_cannot_checkout_for_another_store(checkout_client, session_factory):
    product_id = _add_product(session_factory, sku="SCP-1", base_price=5_000.0, stock=10, store_nbr=OTHER_STORE_NBR)

    response = checkout_client.post(
        "/transactions/",
        json=_transaction([_item(product_id, 20)], store_nbr=OTHER_STORE_NBR),
    )

    assert response.status_code == 403, response.text
    assert response.json()["detail"]["code"] == "AKSES_TOKO_DITOLAK"
    assert "available" not in response.text
    assert _stock(session_factory, product_id, OTHER_STORE_NBR) == (10, 1)
    assert _transaction_count(session_factory) == 0


def test_cashier_checkout_without_store_nbr_uses_own_store(checkout_client, session_factory):
    product_id = _add_product(session_factory, sku="SCP-2", base_price=5_000.0, stock=10)

    response = checkout_client.post("/transactions/", json=_transaction([_item(product_id, 1)], store_nbr=None))

    assert response.status_code == 201, response.text
    assert response.json()["branch_id"] == str(_store_id(session_factory, STORE_NBR))
    assert _stock(session_factory, product_id) == (9, 2)


def test_admin_can_checkout_for_any_store(admin_checkout_client, session_factory):
    _move_shift(session_factory, ADMIN_USERNAME, OTHER_STORE_NBR)
    product_id = _add_product(session_factory, sku="SCP-3", base_price=5_000.0, stock=10, store_nbr=OTHER_STORE_NBR)

    response = admin_checkout_client.post(
        "/transactions/",
        json=_transaction([_item(product_id, 1)], store_nbr=OTHER_STORE_NBR),
    )

    assert response.status_code == 201, response.text
    assert response.json()["branch_id"] == str(_store_id(session_factory, OTHER_STORE_NBR))
    assert response.json()["cashier_id"] == str(_user_id(session_factory, ADMIN_USERNAME))
    assert _stock(session_factory, product_id, OTHER_STORE_NBR) == (9, 2)


def test_checkout_records_store_nbr_on_transaction(admin_checkout_client, session_factory):
    _move_shift(session_factory, ADMIN_USERNAME, OTHER_STORE_NBR)
    product_id = _add_product(session_factory, sku="SN-1", base_price=5_000.0, stock=10, store_nbr=OTHER_STORE_NBR)

    response = admin_checkout_client.post(
        "/transactions/",
        json=_transaction([_item(product_id, 1)], store_nbr=OTHER_STORE_NBR),
    )

    assert response.status_code == 201, response.text
    with session_factory() as db:
        transaction = db.query(Transaction).one()
        assert transaction.store_nbr == OTHER_STORE_NBR

NEW_BRANCH_STORE_NBR = 150


def _add_branch_without_store(session_factory, store_nbr=NEW_BRANCH_STORE_NBR):
    with session_factory() as db:
        branch = Branch(store_nbr=store_nbr, branch_code=f"NEW-{store_nbr}", name="Cabang Baru", address="Jl. Baru")
        db.add(branch)
        db.commit()
        return branch.id


def _branch_id(session_factory, store_nbr):
    with session_factory() as db:
        return db.query(Branch.id).filter(Branch.store_nbr == store_nbr).scalar()


def test_checkout_works_at_branch_without_stores_row(admin_checkout_client, session_factory):
    _add_branch_without_store(session_factory)
    _move_shift(session_factory, ADMIN_USERNAME, NEW_BRANCH_STORE_NBR)
    product_id = _add_product(session_factory, sku="NEW-1", base_price=5_000.0, stock=3, store_nbr=NEW_BRANCH_STORE_NBR)

    response = admin_checkout_client.post(
        "/transactions/",
        json=_transaction([_item(product_id, 2)], store_nbr=NEW_BRANCH_STORE_NBR),
    )

    assert response.status_code == 201, response.text
    assert response.json()["store_nbr"] == NEW_BRANCH_STORE_NBR
    assert response.json()["branch_id"] is None
    assert _stock(session_factory, product_id, NEW_BRANCH_STORE_NBR) == (1, 2)


def test_checkout_accepts_branches_id_of_its_branch(checkout_client, session_factory):
    product_id = _add_product(session_factory, sku="BID-1", base_price=5_000.0, stock=3)

    response = checkout_client.post(
        "/transactions/",
        json=_transaction([_item(product_id, 1)], branch_id=str(_branch_id(session_factory, STORE_NBR))),
    )

    assert response.status_code == 201, response.text
    assert response.json()["store_nbr"] == STORE_NBR


def test_admin_checkout_with_only_branch_id_uses_that_branch(admin_checkout_client, session_factory):
    _move_shift(session_factory, ADMIN_USERNAME, OTHER_STORE_NBR)
    product_id = _add_product(session_factory, sku="BID-2", base_price=5_000.0, stock=3, store_nbr=OTHER_STORE_NBR)
    body = _transaction([_item(product_id, 1)], branch_id=str(_branch_id(session_factory, OTHER_STORE_NBR)))
    body.pop("store_nbr")

    response = admin_checkout_client.post("/transactions/", json=body)

    assert response.status_code == 201, response.text
    assert response.json()["store_nbr"] == OTHER_STORE_NBR
    assert _stock(session_factory, product_id, OTHER_STORE_NBR) == (2, 2)

@pytest.mark.parametrize("client_fixture", ["checkout_client", "admin_checkout_client"])
def test_checkout_rejects_branch_id_of_another_store(request, session_factory, client_fixture):
    client = request.getfixturevalue(client_fixture)
    product_id = _add_product(session_factory, sku="BRN-1", base_price=5_000.0, stock=10)
    other_branch_id = str(_store_id(session_factory, OTHER_STORE_NBR))

    response = client.post(
        "/transactions/",
        json=_transaction([_item(product_id, 1)], branch_id=other_branch_id),
    )

    assert response.status_code == 400, response.text
    assert response.json()["detail"]["code"] == "CABANG_TIDAK_SESUAI"
    assert _stock(session_factory, product_id) == (10, 1)
    assert _transaction_count(session_factory) == 0


def test_batch_sync_fails_only_transactions_for_another_store(checkout_client, session_factory):
    foreign_id = _add_product(session_factory, sku="SCP-4", base_price=5_000.0, stock=10, store_nbr=OTHER_STORE_NBR)
    own_id = _add_product(session_factory, sku="SCP-5", base_price=5_000.0, stock=10)

    response = checkout_client.post(
        "/transactions/batch",
        json={
            "transactions": [
                _transaction([_item(foreign_id, 1)], client_txn_id="offline-foreign", store_nbr=OTHER_STORE_NBR),
                _transaction([_item(own_id, 1)], client_txn_id="offline-own"),
            ]
        },
    )

    assert response.status_code == 207, response.text
    data = response.json()
    assert (data["synced"], data["failed"]) == (1, 1)
    assert data["details"][0]["status"] == "failed"
    assert data["details"][0]["error_code"] == "AKSES_TOKO_DITOLAK"
    assert data["details"][1]["status"] == "success"
    assert _stock(session_factory, foreign_id, OTHER_STORE_NBR) == (10, 1)
    assert _stock(session_factory, own_id) == (9, 2)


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
            priced = sales_service.price_items(db, items, 1)
    finally:
        event.remove(engine, "before_cursor_execute", record)

    assert [item.unit_price for item in priced] == [1_000.0, 1_001.0, 1_002.0]
    assert len(product_queries) == 1



def test_checkout_rejects_inactive_branch(admin_checkout_client, session_factory):
    product_id = _add_product(session_factory, sku="INACT-1", base_price=5_000.0, stock=3, store_nbr=OTHER_STORE_NBR)
    with session_factory() as db:
        db.query(Branch).filter(Branch.store_nbr == OTHER_STORE_NBR).update({"is_active": False})
        db.commit()

    response = admin_checkout_client.post(
        "/transactions/", json=_transaction([_item(product_id, 1)], store_nbr=OTHER_STORE_NBR)
    )

    assert response.status_code == 400, response.text
    assert response.json()["detail"]["code"] == "CABANG_TIDAK_AKTIF"
    assert _stock(session_factory, product_id, OTHER_STORE_NBR) == (3, 1)


def test_checkout_audit_event_records_branch(admin_checkout_client, session_factory):
    _move_shift(session_factory, ADMIN_USERNAME, OTHER_STORE_NBR)
    product_id = _add_product(session_factory, sku="AUD-1", base_price=5_000.0, stock=3, store_nbr=OTHER_STORE_NBR)

    response = admin_checkout_client.post(
        "/transactions/", json=_transaction([_item(product_id, 1)], store_nbr=OTHER_STORE_NBR)
    )

    assert response.status_code == 201, response.text
    with session_factory() as db:
        audit = db.query(AuditEvent).filter(AuditEvent.event_type == "TRANSACTION_CREATED").one()
        assert audit.store_nbr == OTHER_STORE_NBR
        assert audit.event_data["store_nbr"] == OTHER_STORE_NBR


def _freeze_now(monkeypatch, moment):
    monkeypatch.setattr(sales_service, "now_wib", lambda: moment)


def _without_date_and_time(payload):
    return {key: value for key, value in payload.items() if key not in ("date", "time")}


def test_checkout_records_server_time_in_wib(checkout_client, session_factory, monkeypatch):
    # 00:30 WIB sudah tanggal 18, padahal di UTC masih tanggal 17.
    _freeze_now(monkeypatch, datetime(2026, 12, 18, 0, 30, tzinfo=WIB))
    product_id = _add_product(session_factory, sku="WIB-1", base_price=5_000.0, stock=10)

    response = checkout_client.post(
        "/transactions/",
        json=_transaction([_item(product_id, 1)], date="2026-12-17", time="23:59:00"),
    )

    assert response.status_code == 201, response.text
    data = response.json()
    assert (data["date"], data["time"]) == ("2026-12-18", "00:30:00")
    with session_factory() as db:
        transaction = db.query(Transaction).one()
        assert (transaction.date.isoformat(), transaction.time.isoformat()) == ("2026-12-18", "00:30:00")


def test_checkout_accepts_payload_without_date_and_time(checkout_client, session_factory, monkeypatch):
    _freeze_now(monkeypatch, datetime(2026, 12, 18, 9, 15, 42, 987654, tzinfo=WIB))
    product_id = _add_product(session_factory, sku="WIB-2", base_price=5_000.0, stock=10)

    response = checkout_client.post(
        "/transactions/",
        json=_without_date_and_time(_transaction([_item(product_id, 1)])),
    )

    assert response.status_code == 201, response.text
    data = response.json()
    assert (data["date"], data["time"]) == ("2026-12-18", "09:15:42")


def test_batch_sync_keeps_offline_sale_time(checkout_client, session_factory, monkeypatch):
    _freeze_now(monkeypatch, datetime(2026, 12, 20, 8, 0, tzinfo=WIB))
    product_id = _add_product(session_factory, sku="WIB-3", base_price=5_000.0, stock=10)

    response = checkout_client.post(
        "/transactions/batch",
        json={
            "transactions": [
                _transaction([_item(product_id, 1)], client_txn_id="offline-time", date="2026-12-16", time="10:00:00")
            ]
        },
    )

    assert response.status_code == 207, response.text
    assert response.json()["synced"] == 1
    with session_factory() as db:
        transaction = db.query(Transaction).one()
        assert (transaction.date.isoformat(), transaction.time.isoformat()) == ("2026-12-16", "10:00:00")


def test_batch_sync_without_time_uses_server_time(checkout_client, session_factory, monkeypatch):
    _freeze_now(monkeypatch, datetime(2026, 12, 20, 8, 5, 6, tzinfo=WIB))
    product_id = _add_product(session_factory, sku="WIB-4", base_price=5_000.0, stock=10)

    response = checkout_client.post(
        "/transactions/batch",
        json={
            "transactions": [
                _without_date_and_time(_transaction([_item(product_id, 1)], client_txn_id="offline-no-time"))
            ]
        },
    )

    assert response.status_code == 207, response.text
    assert response.json()["synced"] == 1
    with session_factory() as db:
        transaction = db.query(Transaction).one()
        assert (transaction.date.isoformat(), transaction.time.isoformat()) == ("2026-12-20", "08:05:06")


def test_checkout_response_lists_recorded_items_with_database_prices(checkout_client, session_factory):
    first_id = _add_product(session_factory, sku="ITM-1", base_price=5_000.0, stock=10)
    second_id = _add_product(session_factory, sku="ITM-2", base_price=7_500.0, stock=10)

    response = checkout_client.post(
        "/transactions/",
        json=_transaction([_item(first_id, 2, unit_price=1.0), _item(second_id, 1, unit_price=1.0)]),
    )

    assert response.status_code == 201, response.text
    data = response.json()
    items = {row["product_id"]: row for row in data["items"]}
    assert set(items) == {first_id, second_id}
    assert (items[first_id]["quantity"], items[first_id]["unit_price_at_time"], items[first_id]["subtotal"]) == (
        2,
        5000.0,
        10000.0,
    )
    assert (items[second_id]["quantity"], items[second_id]["unit_price_at_time"], items[second_id]["subtotal"]) == (
        1,
        7500.0,
        7500.0,
    )
    assert sum(row["subtotal"] for row in data["items"]) == data["total_amount"] == 17500.0


def test_checkout_retry_returns_same_items_and_time(checkout_client, session_factory, monkeypatch):
    product_id = _add_product(session_factory, sku="ITM-3", base_price=5_000.0, stock=10)
    payload = _without_date_and_time(_transaction([_item(product_id, 2)], client_txn_id="retry-items"))

    _freeze_now(monkeypatch, datetime(2026, 12, 18, 9, 0, 0, tzinfo=WIB))
    first = checkout_client.post("/transactions/", json=payload)
    _freeze_now(monkeypatch, datetime(2026, 12, 18, 9, 5, 0, tzinfo=WIB))
    second = checkout_client.post("/transactions/", json=payload)

    assert first.status_code == 201, first.text
    assert second.status_code == 201, second.text
    for key in ("id", "items", "date", "time"):
        assert second.json()[key] == first.json()[key]
    assert first.json()["items"]
    assert _transaction_count(session_factory) == 1


def test_transaction_lists_do_not_include_items(checkout_client, admin_checkout_client, session_factory):
    product_id = _add_product(session_factory, sku="ITM-4", base_price=5_000.0, stock=10)
    checkout_client.post("/transactions/", json=_transaction([_item(product_id, 1)]))

    for client, path in ((checkout_client, "/transactions/mine"), (admin_checkout_client, "/transactions/")):
        response = client.get(path)
        assert response.status_code == 200, response.text
        assert response.json()
        assert all("items" not in row for row in response.json())


# ---------------------------------------------------------------------------
# client_txn_id yang sama hanya untuk penjualan yang sama (review R4).
# Kasir yang mengubah pesanan setelah hasil bayar tidak pasti tidak boleh
# menerima penjualan lama seolah-olah penjualan barunya tersimpan.
# ---------------------------------------------------------------------------

REUSED_CODE = "TRANSAKSI_SUDAH_TERCATAT"


def test_checkout_replay_of_the_same_sale_returns_the_stored_transaction(checkout_client, session_factory):
    product_id = _add_product(session_factory, sku="IDEM-1", base_price=5_000.0, stock=10)
    first = checkout_client.post("/transactions/", json=_transaction([_item(product_id, 2)], client_txn_id="idem-same"))
    # Produk dimuat ulang di kasir: versi stok berbeda, isi penjualannya sama.
    replay = checkout_client.post(
        "/transactions/", json=_transaction([_item(product_id, 2, version=2)], client_txn_id="idem-same")
    )

    assert first.status_code == 201, first.text
    assert replay.status_code == 201, replay.text
    assert replay.json()["id"] == first.json()["id"]
    assert _transaction_count(session_factory) == 1
    assert _stock(session_factory, product_id) == (8, 2)


def test_checkout_replay_with_items_split_across_lines_is_the_same_sale(checkout_client, session_factory):
    product_id = _add_product(session_factory, sku="IDEM-2", base_price=5_000.0, stock=10)
    first = checkout_client.post(
        "/transactions/", json=_transaction([_item(product_id, 3)], client_txn_id="idem-lines")
    )
    replay = checkout_client.post(
        "/transactions/",
        json=_transaction(
            [_item(product_id, 1, version=2), _item(product_id, 2, version=2)], client_txn_id="idem-lines"
        ),
    )

    assert first.status_code == 201, first.text
    assert replay.status_code == 201, replay.text
    assert replay.json()["id"] == first.json()["id"]


@pytest.mark.parametrize(
    "changed",
    [
        pytest.param({"extra_item": True}, id="added-item"),
        pytest.param({"quantity": 3}, id="different-quantity"),
        pytest.param({"payment_method": "QRIS"}, id="different-method"),
    ],
)
def test_checkout_reused_client_txn_id_for_another_sale_returns_409_and_writes_nothing(
    checkout_client, session_factory, changed
):
    product_id = _add_product(session_factory, sku="IDEM-3", base_price=5_000.0, stock=10)
    other_id = _add_product(session_factory, sku="IDEM-4", base_price=2_000.0, stock=10)
    first = checkout_client.post("/transactions/", json=_transaction([_item(product_id, 2)], client_txn_id="idem-diff"))
    assert first.status_code == 201, first.text
    stocks_before = (_stock(session_factory, product_id), _stock(session_factory, other_id))

    items = [_item(product_id, changed.get("quantity", 2), version=2)]
    if changed.get("extra_item"):
        items.append(_item(other_id, 1))
    payload = _transaction(items, client_txn_id="idem-diff", payment_method=changed.get("payment_method", "CASH"))
    response = checkout_client.post("/transactions/", json=payload)

    assert response.status_code == 409, response.text
    detail = response.json()["detail"]
    assert detail["code"] == REUSED_CODE
    assert detail["client_txn_id"] == "idem-diff"
    assert detail["transaction_id"] == first.json()["id"]
    assert detail["total_amount"] == first.json()["total_amount"] == 10_000.0
    assert _transaction_count(session_factory) == 1
    assert (_stock(session_factory, product_id), _stock(session_factory, other_id)) == stocks_before


def test_checkout_reused_client_txn_id_from_another_store_does_not_reveal_that_sale(
    admin_checkout_client, session_factory
):
    _move_shift(session_factory, ADMIN_USERNAME, OTHER_STORE_NBR)
    foreign_id = _add_product(session_factory, sku="IDEM-5", base_price=5_000.0, stock=10, store_nbr=OTHER_STORE_NBR)
    own_id = _add_product(session_factory, sku="IDEM-6", base_price=5_000.0, stock=10)
    first = admin_checkout_client.post(
        "/transactions/",
        json=_transaction([_item(foreign_id, 1)], client_txn_id="idem-store", store_nbr=OTHER_STORE_NBR),
    )
    assert first.status_code == 201, first.text

    response = admin_checkout_client.post(
        "/transactions/", json=_transaction([_item(own_id, 1)], client_txn_id="idem-store")
    )

    assert response.status_code == 409, response.text
    detail = response.json()["detail"]
    assert detail["code"] == REUSED_CODE
    assert "transaction_id" not in detail
    assert "total_amount" not in detail
    assert _transaction_count(session_factory) == 1


def test_batch_sync_fails_a_reused_client_txn_id_with_another_sale(checkout_client, session_factory):
    product_id = _add_product(session_factory, sku="IDEM-7", base_price=5_000.0, stock=10)
    first = checkout_client.post(
        "/transactions/", json=_transaction([_item(product_id, 2)], client_txn_id="idem-batch")
    )
    assert first.status_code == 201, first.text

    response = checkout_client.post(
        "/transactions/batch",
        json={
            "transactions": [
                _transaction([_item(product_id, 2, version=2)], client_txn_id="idem-batch"),
                _transaction([_item(product_id, 5, version=2)], client_txn_id="idem-batch"),
            ]
        },
    )

    assert response.status_code == 207, response.text
    data = response.json()
    assert (data["duplicate"], data["failed"], data["synced"]) == (1, 1, 0)
    failed = [row for row in data["details"] if row["status"] == "failed"]
    assert failed[0]["error_code"] == REUSED_CODE
    assert _transaction_count(session_factory) == 1
    assert _stock(session_factory, product_id) == (8, 2)


# --- Setiap penjualan tercatat di stock_movements (SPEC 4.6) ---


def _movements(session_factory):
    with session_factory() as db:
        return db.query(StockMovement).order_by(StockMovement.quantity).all()


def test_sale_writes_one_stock_record_per_item(checkout_client, session_factory):
    pen = _add_product(session_factory, sku="MOVE-PEN", base_price=3_000, stock=10)
    book = _add_product(session_factory, sku="MOVE-BOOK", base_price=5_000, stock=4)

    response = checkout_client.post("/transactions/", json=_transaction([_item(pen, 3), _item(book, 4)]))

    assert response.status_code == 201, response.text
    rows = _movements(session_factory)
    assert [(row.movement_type, row.quantity, row.stock_after, row.source) for row in rows] == [
        ("OUT", -4, 0, "cashier"),
        ("OUT", -3, 7, "cashier"),
    ]
    assert {str(row.reference_id) for row in rows} == {response.json()["id"]}
    assert {row.performed_by for row in rows} == {_user_id(session_factory, CASHIER_USERNAME)}


def test_resent_sale_does_not_write_stock_records_again(checkout_client, session_factory):
    pen = _add_product(session_factory, sku="MOVE-ONCE", base_price=3_000, stock=10)
    sale = _transaction([_item(pen, 3)], client_txn_id="move-once-1")

    checkout_client.post("/transactions/", json=sale)
    checkout_client.post("/transactions/", json=sale)

    assert [row.quantity for row in _movements(session_factory)] == [-3]


def test_failed_sale_leaves_no_stock_record(checkout_client, session_factory):
    pen = _add_product(session_factory, sku="MOVE-OK", base_price=3_000, stock=10)
    book = _add_product(session_factory, sku="MOVE-SHORT", base_price=5_000, stock=1)

    response = checkout_client.post("/transactions/", json=_transaction([_item(pen, 3), _item(book, 2)]))

    assert response.status_code == 409, response.text
    assert _movements(session_factory) == []
    assert _stock(session_factory, pen) == (10, 1)
