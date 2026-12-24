import uuid
from datetime import date, datetime, time

import pytest

from core import clock
from core.clock import WIB
from domains.dataset.models import Store
from domains.inventory.models import Inventory
from domains.sales import service as sales_service
from domains.sales.models import Transaction
from tests.factories import add_branch, add_open_shift, add_sale_today

STORE_SCOPED_ROLE_CASES = ["cashier", "inventory_manager"]


def _create_store_inventory(db_session, product_id, store_nbr=1):
    store = Store(
        store_nbr=store_nbr,
        city="Test City",
        state="Test State",
        type="A",
        cluster=1,
    )
    db_session.add(store)
    add_branch(db_session, store.store_nbr)
    db_session.flush()

    inventory = Inventory(
        product_id=uuid.UUID(product_id),
        store_nbr=store_nbr,
        current_stock=100,
        min_stock=1,
        max_stock=200,
        reorder_point=10,
        version=1,
    )
    db_session.add(inventory)
    db_session.commit()
    return store_nbr

def test_fetch_transactions_authorized(admin_client):
    response = admin_client.get("/transactions/")
    assert response.status_code == 200
    assert isinstance(response.json(), list)

def test_create_transaction_and_summary(admin_client, db_session):
    # Create a product
    prod_res = admin_client.post("/inventory/products", json={
        "sku": "TXN-SKU-2", "name": "Transact Item 2", "family": "G", "category": "C",
        "base_price": 50000.0, "cost_price": 40000.0
    })
    assert prod_res.status_code == 201
    product_id = prod_res.json()["id"]
    store_nbr = _create_store_inventory(db_session, product_id)
    add_open_shift(db_session, "admin_test", 1)

    payload = {
        "store_nbr": store_nbr,
        "date": "2026-04-19",
        "time": "14:30:00",
        "payment_method": "CASH",
        "items": [
            {
                "product_id": product_id,
                "quantity": 2,
                "unit_price_at_time": 50000.0,
                "version_at_transaction": 1
            }
        ]
    }
    
    response = admin_client.post("/transactions/", json=payload)
    assert response.status_code in [200, 201], response.text
    
    # Test summary endpoint
    summary_res = admin_client.get("/transactions/summary/today")
    assert summary_res.status_code == 200
    data = summary_res.json()
    assert "total_revenue" in data


def test_transactions_summary_range_authorized(admin_client, db_session, monkeypatch):
    # Server yang menetapkan tanggal checkout, jadi bekukan jamnya ke 2026-05-05 WIB.
    monkeypatch.setattr(sales_service, "now_wib", lambda: datetime(2026, 5, 5, 10, 0, tzinfo=WIB))
    prod_res = admin_client.post("/inventory/products", json={
        "sku": "SUM-TXN-SKU-2", "name": "Summary Item 2", "family": "G", "category": "C",
        "base_price": 10000.0, "cost_price": 7000.0
    })
    assert prod_res.status_code == 201
    product_id = prod_res.json()["id"]
    store_nbr = _create_store_inventory(db_session, product_id)
    add_open_shift(db_session, "admin_test", 1)

    payload = {
        "store_nbr": store_nbr,
        "date": "2026-05-05",
        "time": "10:00:00",
        "payment_method": "QRIS",
        "items": [
            {
                "product_id": product_id,
                "quantity": 3,
                "unit_price_at_time": 10000.0,
                "version_at_transaction": 1
            }
        ]
    }
    create_res = admin_client.post("/transactions/", json=payload)
    assert create_res.status_code in [200, 201], create_res.text

    response = admin_client.get("/transactions/summary?date_from=2026-05-01&date_to=2026-05-12&group_by=day")
    assert response.status_code == 200
    data = response.json()
    assert data["total_revenue"] == 30000.0
    assert data["total_transactions"] == 1
    assert data["total_items"] == 3
    assert data["payment_methods"] == [{"method": "QRIS", "count": 1, "total": 30000.0}]
    assert data["series"] == [{"date": "2026-05-05", "revenue": 30000.0, "transactions": 1}]


def test_sync_offline_transactions(admin_client, db_session):
    # Get valid product and branch
    prod_res = admin_client.post("/inventory/products", json={
        "sku": "OFF-TXN-SKU-2", "name": "Offline Item 2", "family": "G", "category": "C",
        "base_price": 10000, "cost_price": 5000
    })
    assert prod_res.status_code == 201
    product_id = prod_res.json()["id"]
    store_nbr = _create_store_inventory(db_session, product_id)
    add_open_shift(db_session, "admin_test", 1)
    client_txn_id = uuid.uuid4()
    payload = {
        "transactions": [
            {
                "store_nbr": store_nbr,
                "date": "2026-04-19",
                "time": "15:00:00",
                "payment_method": "QRIS",
                "client_txn_id": str(client_txn_id),
                "items": [
                    {
                        "product_id": product_id,
                        "quantity": 2,
                        "unit_price_at_time": 10000.0,
                        "version_at_transaction": 1
                    }
                ]
            }
        ]
    }
    response = admin_client.post("/transactions/batch", json=payload)
    assert response.status_code == 207, response.text # 207 Multi-Status is expected
    data = response.json()
    assert data["synced"] >= 0
    assert data["failed"] >= 0

def test_create_transaction_validation_errors(admin_client):
    payload = {
        "store_nbr": "bukan-angka",
        "date": "invalid-date",
        "time": "99:99:99",
        "payment_method": "",
        "items": []
    }
    response = admin_client.post("/transactions/", json=payload)
    assert response.status_code == 422


# ---------------------------------------------------------------------------
# Akses baca per toko: admin/owner semua toko, role cabang hanya tokonya sendiri.
# ---------------------------------------------------------------------------


@pytest.fixture
def two_stores_with_sales(db_session):
    """Toko 1 (omzet 10.000) dan toko 2 (omzet 70.000), keduanya hari ini (WIB)."""
    today = clock.today_wib()
    stores = {}
    for store_nbr, amount in ((1, 10000.0), (2, 70000.0)):
        store = Store(store_nbr=store_nbr, city="Kota", state="Prov", type="A", cluster=1)
        db_session.add(store)
        add_branch(db_session, store.store_nbr)
        db_session.flush()
        db_session.add(
            Transaction(
                store_nbr=store.store_nbr,
                date=today,
                time=time(9, 0),
                total_amount=amount,
                payment_method="CASH",
            )
        )
        stores[store_nbr] = store
    db_session.commit()
    return {"today": today, "stores": stores}


def _summary_url(day: date, **params) -> str:
    query = f"date_from={day.isoformat()}&date_to={day.isoformat()}"
    for key, value in params.items():
        query += f"&{key}={value}"
    return f"/transactions/summary?{query}"


def test_today_summary_requires_login(client, two_stores_with_sales):
    response = client.get("/transactions/summary/today")
    assert response.status_code == 401


@pytest.mark.parametrize("role", STORE_SCOPED_ROLE_CASES)
def test_today_summary_defaults_to_own_store(login_as, two_stores_with_sales, role):
    response = login_as(role, store_nbr=1).get("/transactions/summary/today")
    assert response.status_code == 200, response.text
    data = response.json()
    assert data["total_transactions"] == 1
    assert data["total_revenue"] == 10000.0


@pytest.mark.parametrize("role", STORE_SCOPED_ROLE_CASES)
def test_today_summary_rejects_other_store_nbr(login_as, two_stores_with_sales, role):
    response = login_as(role, store_nbr=1).get("/transactions/summary/today?store_nbr=2")
    assert response.status_code == 403


@pytest.mark.parametrize("role", STORE_SCOPED_ROLE_CASES)
def test_today_summary_rejects_other_store_branch_id(login_as, two_stores_with_sales, role):
    other_branch = two_stores_with_sales["stores"][2].id
    response = login_as(role, store_nbr=1).get(f"/transactions/summary/today?branch_id={other_branch}")
    assert response.status_code == 403


def test_today_summary_accepts_own_branch_id(login_as, two_stores_with_sales):
    own_branch = two_stores_with_sales["stores"][1].id
    response = login_as("cashier", store_nbr=1).get(f"/transactions/summary/today?branch_id={own_branch}")
    assert response.status_code == 200, response.text
    assert response.json()["total_revenue"] == 10000.0


def test_today_summary_rejects_store_role_without_store(login_as, two_stores_with_sales):
    response = login_as("cashier", store_nbr=None).get("/transactions/summary/today")
    assert response.status_code == 403


@pytest.mark.parametrize("role", ["admin", "owner"])
def test_today_summary_admin_owner_see_all_stores(login_as, two_stores_with_sales, role):
    response = login_as(role).get("/transactions/summary/today")
    assert response.status_code == 200, response.text
    data = response.json()
    assert data["branch_id"] == "GLOBAL"
    assert data["total_transactions"] == 2
    assert data["total_revenue"] == 80000.0


def test_today_summary_admin_can_filter_any_store(login_as, two_stores_with_sales):
    response = login_as("admin").get("/transactions/summary/today?store_nbr=2")
    assert response.status_code == 200, response.text
    assert response.json()["total_revenue"] == 70000.0


@pytest.mark.parametrize("role", STORE_SCOPED_ROLE_CASES)
def test_list_transactions_forbidden_for_store_roles(login_as, two_stores_with_sales, role):
    response = login_as(role, store_nbr=1).get("/transactions/")
    assert response.status_code == 403


@pytest.mark.parametrize("role", ["admin", "owner"])
def test_list_transactions_admin_owner_see_all_stores(login_as, two_stores_with_sales, role):
    response = login_as(role).get("/transactions/")
    assert response.status_code == 200, response.text
    assert len(response.json()) == 2


def test_summary_is_not_for_cashiers(login_as, two_stores_with_sales):
    """Omzet cabang per rentang tanggal adalah laporan; kasir hanya melihat transaksinya sendiri (SPEC 2)."""
    response = login_as("cashier", store_nbr=1).get(_summary_url(two_stores_with_sales["today"]))
    assert response.status_code == 403


def test_summary_defaults_to_own_store(login_as, two_stores_with_sales):
    response = login_as("inventory_manager", store_nbr=1).get(_summary_url(two_stores_with_sales["today"]))
    assert response.status_code == 200, response.text
    data = response.json()
    assert data["total_transactions"] == 1
    assert data["total_revenue"] == 10000.0


def test_summary_rejects_other_store(login_as, two_stores_with_sales):
    response = login_as("inventory_manager", store_nbr=1).get(_summary_url(two_stores_with_sales["today"], store_nbr=2))
    assert response.status_code == 403


@pytest.mark.parametrize("role", ["admin", "owner"])
def test_summary_admin_owner_see_all_stores(login_as, two_stores_with_sales, role):
    response = login_as(role).get(_summary_url(two_stores_with_sales["today"]))
    assert response.status_code == 200, response.text
    assert response.json()["total_revenue"] == 80000.0



def test_today_summary_counts_branch_without_stores_row(login_as, db_session):
    add_branch(db_session, 150, name="Cabang Baru")
    add_sale_today(db_session, 150, 5000.0)
    db_session.commit()

    response = login_as("admin").get("/transactions/summary/today?store_nbr=150")

    assert response.status_code == 200, response.text
    assert response.json()["total_transactions"] == 1
    assert response.json()["total_revenue"] == 5000.0


def test_today_figures_follow_wib_date_after_midnight(admin_client, db_session, monkeypatch):
    """Pukul 00:30 WIB tanggal WIB sudah berganti, padahal UTC masih hari sebelumnya."""
    frozen = datetime(2026, 5, 6, 0, 30, tzinfo=WIB)
    monkeypatch.setattr(clock, "now_wib", lambda: frozen)
    monkeypatch.setattr(sales_service, "now_wib", lambda: frozen)
    product_id = admin_client.post("/inventory/products", json={
        "sku": "WIB-MIDNIGHT-SKU", "name": "Midnight Item", "family": "G", "category": "C",
        "base_price": 10000.0, "cost_price": 7000.0,
    }).json()["id"]
    store_nbr = _create_store_inventory(db_session, product_id)
    add_open_shift(db_session, "admin_test", store_nbr)

    checkout = admin_client.post("/transactions/", json={
        "store_nbr": store_nbr,
        "payment_method": "CASH",
        "items": [{
            "product_id": product_id, "quantity": 3,
            "unit_price_at_time": 10000.0, "version_at_transaction": 1,
        }],
    })
    assert checkout.status_code in [200, 201], checkout.text
    assert checkout.json()["date"] == "2026-05-06"

    summary = admin_client.get("/transactions/summary/today").json()
    assert summary["date"] == "2026-05-06"
    assert summary["total_transactions"] == 1
    assert summary["total_revenue"] == 30000

    overview = admin_client.get("/dashboard/overview").json()
    assert overview["today"]["transactions"] == 1
    assert overview["today"]["revenue"] == 30000
    assert overview["today"]["items_sold"] == 3
    branch = next(b for b in overview["branch_comparison"] if b["store_nbr"] == store_nbr)
    assert branch["transactions"] == 1
    assert branch["revenue"] == 30000
