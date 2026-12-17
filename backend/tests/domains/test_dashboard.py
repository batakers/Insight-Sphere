from datetime import datetime, time, timezone

import pytest

from domains.dataset.models import Store
from domains.inventory.models import Product
from domains.sales.models import Transaction, TransactionItem
from tests.factories import add_branch, add_sale_today

STORE_SCOPED_ROLE_CASES = ["cashier", "inventory_manager"]


def test_dashboard_overview_returns_expected_shape(admin_client):
    response = admin_client.get("/dashboard/overview")

    assert response.status_code == 200
    data = response.json()
    assert set(data) == {"today", "inventory", "model", "branch_comparison", "period_kpis"}
    assert "revenue" in data["today"]
    assert "total_products" in data["inventory"]
    assert isinstance(data["branch_comparison"], list)
    assert isinstance(data["period_kpis"], list)


def test_dashboard_overview_aggregates_today_branch_comparison(admin_client, db_session):
    store = Store(store_nbr=101, city="Jakarta", state="DKI", type="A", cluster=1)
    db_session.add(store)
    add_branch(db_session, store.store_nbr)
    db_session.flush()

    now = datetime.now(timezone.utc)
    db_session.add(
        Transaction(
            branch_id=store.id,
            store_nbr=store.store_nbr,
            date=now.date(),
            time=now.time(),
            total_amount=125000,
            payment_method="CASH",
        )
    )
    db_session.commit()

    response = admin_client.get("/dashboard/overview")

    assert response.status_code == 200
    branch = response.json()["branch_comparison"][0]
    assert branch["store_nbr"] == 101
    assert branch["revenue"] == 125000
    assert branch["transactions"] == 1


# ---------------------------------------------------------------------------
# Akses per toko: admin/owner semua toko, role cabang hanya tokonya sendiri.
# ---------------------------------------------------------------------------


@pytest.fixture
def two_stores_with_sales(db_session):
    """Hari ini (UTC): toko 1 omzet 10.000 (2 item), toko 2 omzet 70.000 (5 item)."""
    today = datetime.now(timezone.utc).date()
    product = Product(
        sku="DASH-SCOPE-SKU",
        name="Dash Scope Item",
        family="G",
        category="C",
        unit="pcs",
        base_price=1000.0,
        cost_price=500.0,
    )
    db_session.add(product)
    db_session.flush()
    for store_nbr, amount, quantity in ((1, 10000.0, 2), (2, 70000.0, 5)):
        store = Store(store_nbr=store_nbr, city="Kota", state="Prov", type="A", cluster=1)
        db_session.add(store)
        add_branch(db_session, store.store_nbr)
        db_session.flush()
        transaction = Transaction(
            branch_id=store.id,
            store_nbr=store.store_nbr,
            date=today,
            time=time(9, 0),
            total_amount=amount,
            payment_method="CASH",
        )
        db_session.add(transaction)
        db_session.flush()
        db_session.add(
            TransactionItem(
                transaction_id=transaction.id,
                product_id=product.id,
                quantity=quantity,
                unit_price_at_time=amount / quantity,
                subtotal=amount,
            )
        )
    db_session.commit()


def test_dashboard_overview_requires_login(client):
    response = client.get("/dashboard/overview")
    assert response.status_code == 401


@pytest.mark.parametrize("role", STORE_SCOPED_ROLE_CASES)
def test_dashboard_overview_defaults_to_own_store(login_as, two_stores_with_sales, role):
    response = login_as(role, store_nbr=1).get("/dashboard/overview")
    assert response.status_code == 200, response.text
    data = response.json()
    assert data["today"] == {"revenue": 10000.0, "transactions": 1, "items_sold": 2}
    assert [branch["store_nbr"] for branch in data["branch_comparison"]] == [1]


@pytest.mark.parametrize("role", STORE_SCOPED_ROLE_CASES)
def test_dashboard_overview_rejects_other_store(login_as, two_stores_with_sales, role):
    response = login_as(role, store_nbr=1).get("/dashboard/overview?store_nbr=2")
    assert response.status_code == 403


def test_dashboard_overview_rejects_store_role_without_store(login_as, two_stores_with_sales):
    response = login_as("cashier", store_nbr=None).get("/dashboard/overview")
    assert response.status_code == 403


@pytest.mark.parametrize("role", ["admin", "owner"])
def test_dashboard_overview_admin_owner_see_all_stores(login_as, two_stores_with_sales, role):
    response = login_as(role).get("/dashboard/overview")
    assert response.status_code == 200, response.text
    data = response.json()
    assert data["today"] == {"revenue": 80000.0, "transactions": 2, "items_sold": 7}
    assert [branch["store_nbr"] for branch in data["branch_comparison"]] == [1, 2]


def test_dashboard_overview_unknown_own_store_is_not_global(login_as, two_stores_with_sales):
    """Toko tanpa baris `stores` dan tanpa penjualan tidak boleh jatuh ke angka semua toko.

    Sejak FK `users.store_nbr` -> `branches`, cabang 3 pasti ada (dibuat `login_as`),
    jadi pembanding cabang memuat cabang itu sendiri dengan angka nol.
    """
    response = login_as("cashier", store_nbr=3).get("/dashboard/overview")
    assert response.status_code == 200, response.text
    data = response.json()
    assert data["today"] == {"revenue": 0.0, "transactions": 0, "items_sold": 0}
    assert [(row["store_nbr"], row["revenue"]) for row in data["branch_comparison"]] == [(3, 0.0)]


def test_dashboard_overview_admin_unknown_store_is_not_global(login_as, two_stores_with_sales):
    response = login_as("admin").get("/dashboard/overview?store_nbr=99")
    assert response.status_code == 200, response.text
    assert response.json()["today"] == {"revenue": 0.0, "transactions": 0, "items_sold": 0}



def test_dashboard_branch_comparison_lists_branches_by_name(admin_client, db_session):
    add_branch(db_session, 150, name="Cabang Baru")
    add_sale_today(db_session, 150, 42000.0)
    db_session.commit()

    response = admin_client.get("/dashboard/overview")

    assert response.status_code == 200, response.text
    rows = {row["store_nbr"]: row for row in response.json()["branch_comparison"]}
    assert rows[150]["name"] == "Cabang Baru"
    assert rows[150]["revenue"] == 42000.0
    assert rows[150]["transactions"] == 1



def test_dashboard_branch_comparison_leaves_out_inactive_branches(admin_client, db_session):
    add_branch(db_session, 151, name="Cabang Tutup", is_active=False)
    add_sale_today(db_session, 151, 9000.0)
    db_session.commit()

    response = admin_client.get("/dashboard/overview")

    assert response.status_code == 200, response.text
    assert 151 not in {row["store_nbr"] for row in response.json()["branch_comparison"]}
