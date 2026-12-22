
def test_list_templates_unauthorized(client):
    response = client.get("/reporting/templates")
    assert response.status_code == 401

def test_list_templates_authorized(admin_client):
    response = admin_client.get("/reporting/templates")
    assert response.status_code == 200
    data = response.json()
    assert isinstance(data, list)
    assert any("export_type" in t for t in data)


def test_reporting_dashboard_stats_authorized(admin_client):
    response = admin_client.get("/reporting/dashboard-stats?period=month")
    assert response.status_code == 200
    data = response.json()
    assert "revenue" in data
    assert "transactions" in data
    assert "inventory_value" in data


def test_export_report_and_history(admin_client):
    # Corrected export_type based on enum
    payload = {
        "export_type": "SALES",
        "period": "month",
        "export_format": "CSV",
        "store_nbr": None
    }
    
    export_res = admin_client.post("/reporting/export", json=payload)
    assert export_res.status_code == 200, export_res.text
    assert export_res.headers["content-type"] in ["text/csv", "text/csv; charset=utf-8"]
    
    history_res = admin_client.get("/reporting/history")
    assert history_res.status_code == 200
    data = history_res.json()
    assert len(data) >= 1
    assert data[0]["export_type"] == "SALES"

def test_export_unauthorized(client):
    payload = {
        "export_type": "PROFIT_LOSS",
        "period": "month",
        "export_format": "CSV",
    }
    response = client.post("/reporting/export", json=payload)
    assert response.status_code == 401


# ---------------------------------------------------------------------------
# Akses per toko: admin/owner semua toko, role cabang hanya tokonya sendiri.
# ---------------------------------------------------------------------------

import csv  # noqa: E402
import io  # noqa: E402
import uuid  # noqa: E402
from datetime import datetime, time, timezone  # noqa: E402

import pytest  # noqa: E402

from core import clock  # noqa: E402
from domains.dataset.models import Store  # noqa: E402
from domains.finance.models import CashSession, PettyCashTransaction  # noqa: E402
from domains.identity.models import User  # noqa: E402
from domains.inventory.models import Product  # noqa: E402
from domains.sales.models import Transaction, TransactionItem  # noqa: E402
from tests.factories import add_branch, add_sale_today  # noqa: E402

STORE_SCOPED_ROLE_CASES = ["cashier", "inventory_manager"]


@pytest.fixture
def two_stores_with_sales_and_expenses(db_session):
    """Hari ini (UTC): toko 1 omzet 10.000 + petty cash 1.000; toko 2 omzet 70.000 + petty cash 5.000."""
    now = datetime.now(timezone.utc)
    product = Product(
        sku="REP-SCOPE-SKU",
        name="Report Scope Item",
        family="G",
        category="C",
        unit="pcs",
        base_price=1000.0,
        cost_price=500.0,
    )
    db_session.add(product)
    db_session.flush()
    for store_nbr, amount, expense in ((1, 10000.0, 1000.0), (2, 70000.0, 5000.0)):
        store = Store(store_nbr=store_nbr, city="Kota", state="Prov", type="A", cluster=1)
        cashier = User(
            username=f"report_cashier_{store_nbr}",
            email=f"report_cashier_{store_nbr}@test.com",
            role="cashier",
            store_nbr=store_nbr,
            pin_hash="hashed_pass",
        )
        db_session.add(store)
        add_branch(db_session, store.store_nbr)
        db_session.add(cashier)
        db_session.flush()
        transaction = Transaction(
            branch_id=store.id,
            store_nbr=store.store_nbr,
            date=now.date(),
            time=time(9, 0),
            total_amount=amount,
            payment_method="CASH",
        )
        cash_session = CashSession(
            cashier_id=cashier.id,
            store_id=uuid.uuid4(),
            store_nbr=store.store_nbr,
            start_time=now,
            opening_balance=0.0,
        )
        db_session.add_all([transaction, cash_session])
        db_session.flush()
        db_session.add_all([
            TransactionItem(
                transaction_id=transaction.id,
                product_id=product.id,
                quantity=1,
                unit_price_at_time=amount,
                subtotal=amount,
            ),
            PettyCashTransaction(
                cash_session_id=cash_session.id,
                amount=expense,
                description="Lakban",
                type="expense",
            ),
        ])
    db_session.commit()


def _export(client, export_type, **extra):
    return client.post(
        "/reporting/export",
        json={"export_type": export_type, "period": "month", "export_format": "CSV", **extra},
    )


def _column_total(response, column):
    return sum(float(row[column]) for row in csv.DictReader(io.StringIO(response.text)))


@pytest.mark.parametrize("role", STORE_SCOPED_ROLE_CASES)
def test_dashboard_stats_defaults_to_own_store(login_as, two_stores_with_sales_and_expenses, role):
    response = login_as(role, store_nbr=1).get("/reporting/dashboard-stats")

    assert response.status_code == 200, response.text
    assert response.json()["revenue"] == 10000.0
    assert response.json()["transactions"] == 1


@pytest.mark.parametrize("role", STORE_SCOPED_ROLE_CASES)
def test_dashboard_stats_rejects_other_store(login_as, two_stores_with_sales_and_expenses, role):
    response = login_as(role, store_nbr=1).get("/reporting/dashboard-stats", params={"store_nbr": 2})

    assert response.status_code == 403


def test_dashboard_stats_admin_sees_all_stores(login_as, two_stores_with_sales_and_expenses):
    response = login_as("admin").get("/reporting/dashboard-stats")

    assert response.status_code == 200, response.text
    assert response.json()["revenue"] == 80000.0


@pytest.mark.parametrize("role", STORE_SCOPED_ROLE_CASES)
def test_export_rejects_other_store(login_as, two_stores_with_sales_and_expenses, role):
    response = _export(login_as(role, store_nbr=1), "SALES", store_nbr=2)

    assert response.status_code == 403


def test_export_rejects_store_role_without_store(login_as, two_stores_with_sales_and_expenses):
    response = _export(login_as("cashier", store_nbr=None), "SALES")

    assert response.status_code == 403


@pytest.mark.parametrize("role", STORE_SCOPED_ROLE_CASES)
def test_sales_export_defaults_to_own_store(login_as, two_stores_with_sales_and_expenses, role):
    response = _export(login_as(role, store_nbr=1), "SALES")

    assert response.status_code == 200, response.text
    assert response.headers["X-Row-Count"] == "1"
    assert _column_total(response, "subtotal") == 10000.0


def test_sales_export_admin_filters_by_store(login_as, two_stores_with_sales_and_expenses):
    response = _export(login_as("admin"), "SALES", store_nbr=2)

    assert response.status_code == 200, response.text
    assert _column_total(response, "subtotal") == 70000.0


@pytest.mark.parametrize("role", STORE_SCOPED_ROLE_CASES)
def test_profit_loss_export_defaults_to_own_store(login_as, two_stores_with_sales_and_expenses, role):
    response = _export(login_as(role, store_nbr=1), "PROFIT_LOSS")

    assert response.status_code == 200, response.text
    assert _column_total(response, "revenue") == 10000.0
    assert _column_total(response, "expenses") == 1000.0


def test_profit_loss_export_admin_sees_all_stores(login_as, two_stores_with_sales_and_expenses):
    response = _export(login_as("admin"), "PROFIT_LOSS")

    assert response.status_code == 200, response.text
    assert _column_total(response, "revenue") == 80000.0
    assert _column_total(response, "expenses") == 6000.0



def test_sales_export_filters_branch_without_stores_row(login_as, db_session):
    product = Product(
        sku="NEW-EXP", name="Baru", family="G", category="C", unit="pcs", base_price=1000.0, cost_price=500.0,
    )
    db_session.add(product)
    add_branch(db_session, 150, name="Cabang Baru")
    add_sale_today(db_session, 150, 33000.0, product=product)
    db_session.commit()

    response = _export(login_as("admin"), "SALES", store_nbr=150)

    assert response.status_code == 200, response.text
    assert _column_total(response, "subtotal") == 33000.0
    assert {row["store_nbr"] for row in csv.DictReader(io.StringIO(response.text))} == {"150"}



def test_sales_export_shows_the_discount_of_each_item(login_as, db_session):
    """Harga x jumlah - diskon = subtotal, dan jumlah subtotal = total yang dibayar."""
    product = Product(
        sku="DSC-EXP", name="Diskon", family="G", category="C", unit="pcs", base_price=10000.0, cost_price=500.0,
    )
    db_session.add(product)
    add_branch(db_session, 1)
    transaction = add_sale_today(db_session, 1, 15300.0)
    db_session.add(
        TransactionItem(
            transaction_id=transaction.id,
            product_id=product.id,
            quantity=2,
            unit_price_at_time=10000.0,
            discount_pct=15.0,
            discount_amount=3000.0,
            transaction_discount_amount=1700.0,
            subtotal=15300.0,
        )
    )
    db_session.commit()

    response = _export(login_as("admin"), "SALES", store_nbr=1)

    assert response.status_code == 200, response.text
    row = next(csv.DictReader(io.StringIO(response.text.lstrip("\ufeff"))))  # BOM untuk Excel
    assert float(row["discount"]) == 4700.0
    assert float(row["unit_price"]) * float(row["quantity"]) - float(row["discount"]) == float(row["subtotal"])
    templates = {item["export_type"]: item for item in login_as("owner").get("/reporting/templates").json()}
    assert templates["SALES"]["columns"] == list(row)


def test_export_rejects_unknown_branch_filter(login_as):
    response = _export(login_as("admin"), "SALES", store_nbr=404)

    assert response.status_code == 400, response.text



def test_profit_loss_expenses_follow_cash_session_branch(login_as, db_session):
    add_branch(db_session, 1)
    add_branch(db_session, 2)
    cashier = User(username="kasir_pl_pindah", email="kasir_pl@test.com", role="cashier", store_nbr=1, pin_hash="x")
    db_session.add(cashier)
    db_session.flush()
    session = CashSession(
        cashier_id=cashier.id, store_nbr=2, start_time=datetime.now(timezone.utc), opening_balance=0.0,
    )
    db_session.add(session)
    db_session.flush()
    db_session.add(
        PettyCashTransaction(cash_session_id=session.id, amount=5000.0, description="Lakban", type="expense")
    )
    db_session.commit()

    response = _export(login_as("admin"), "PROFIT_LOSS", store_nbr=2)

    assert response.status_code == 200, response.text
    assert _column_total(response, "expenses") == 5000.0


def test_prediction_export_leaves_out_branch_anomaly_rows(login_as, db_session):
    from domains.intelligence.models import AIPredictionLog

    add_branch(db_session, 1)
    today = datetime.now(timezone.utc).date()
    db_session.add_all([
        AIPredictionLog(store_nbr=1, family="GROCERY I", predicted_for_date=today, prediction_type="stock_demand",
                        predicted_value=12.0, reasoning_text="Prediksi"),
        AIPredictionLog(store_nbr=1, predicted_for_date=today, prediction_type="branch_anomaly",
                        predicted_value=-1.0, reasoning_text="ANOMALI"),
    ])
    db_session.commit()

    response = _export(login_as("admin"), "PREDICTION", store_nbr=1)

    assert response.status_code == 200, response.text
    rows = list(csv.DictReader(io.StringIO(response.text)))
    assert [row["family"] for row in rows] == ["GROCERY I"]


def test_export_file_name_uses_the_store_clock(admin_client, monkeypatch):
    """Diunduh lewat tengah malam WIB: tanggal di nama file ikut toko, bukan UTC."""
    monkeypatch.setattr(clock, "now_wib", lambda: datetime(2026, 12, 23, 0, 5, 22, tzinfo=clock.WIB))

    payload = {"export_type": "SALES", "export_format": "CSV", "period": "month"}
    response = admin_client.post("/reporting/export", json=payload)

    assert response.status_code == 200, response.text
    assert "sales_month_20261223-000522.csv" in response.headers["content-disposition"]
