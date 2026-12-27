"""Omzet setelah refund (SPEC 4.4): berkurang di hari refund, dan sama di semua layar dan unduhan."""
from datetime import date, datetime, time, timedelta

import pandas as pd
import pytest

from core import clock
from domains.dashboard.service import get_dashboard_beranda, get_dashboard_overview
from domains.identity.models import User
from domains.inventory.models import Product
from domains.reporting.models import ExportFormat, ExportPeriod, ExportType
from domains.reporting.service import ReportingService, get_sales_overview
from domains.sales.models import Refund, RefundItem, Transaction, TransactionItem
from domains.sales.service import get_today_summary, get_transaction_summary
from tests.factories import add_branch

# Rabu, jam 15.00 WIB. Penjualan kemarin 30.000 di-refund 20.000 hari ini, saat hari ini terjual 50.000.
NOW = datetime(2026, 12, 23, 15, 0, tzinfo=clock.WIB)
TODAY = NOW.date()
YESTERDAY = TODAY - timedelta(days=1)
STORE = 1


@pytest.fixture(autouse=True)
def _now(monkeypatch):
    monkeypatch.setattr(clock, "now_wib", lambda: NOW)
    monkeypatch.setattr(clock, "today_wib", lambda: TODAY)


@pytest.fixture
def products(db_session):
    add_branch(db_session, STORE)
    db_session.add(User(username="kasir", role="cashier", store_nbr=STORE, full_name="Kasir", pin_hash="x"))
    rows = [
        Product(sku=sku, name=name, category="ATK", family="ATK", base_price=10_000, cost_price=cost)
        for sku, name, cost in (("PEN", "Pulpen", 4_000), ("MAP", "Map", 5_000))
    ]
    db_session.add_all(rows)
    db_session.flush()
    return {row.sku: row for row in rows}


def _sell(db, product, day: date, at: time, quantity: int, method="CASH"):
    sale = Transaction(store_nbr=STORE, date=day, time=at, total_amount=quantity * 10_000, payment_method=method)
    db.add(sale)
    db.flush()
    line = TransactionItem(
        transaction_id=sale.id, product_id=product.id, quantity=quantity, unit_price_at_time=10_000,
        subtotal=quantity * 10_000,
    )
    db.add(line)
    db.flush()
    return sale, line


def _refund(db, sale, line, day: date, at: time, quantity: int):
    user = db.query(User).filter_by(username="kasir").one()
    refund = Refund(
        transaction_id=sale.id, store_nbr=STORE, date=day, time=at, total_amount=quantity * 10_000,
        payment_method=sale.payment_method, reason="wrong_item", processed_by=user.id, approved_by=user.id,
    )
    db.add(refund)
    db.flush()
    db.add(RefundItem(refund_id=refund.id, transaction_item_id=line.id, quantity=quantity, amount=quantity * 10_000,
                      damaged=False))
    db.flush()


@pytest.fixture
def shop(db_session, products):
    old, old_line = _sell(db_session, products["PEN"], YESTERDAY, time(10, 0), 3)
    _sell(db_session, products["PEN"], TODAY, time(9, 0), 1, method="QRIS")
    _sell(db_session, products["MAP"], TODAY, time(11, 0), 4)
    _refund(db_session, old, old_line, TODAY, time(14, 0), 2)
    db_session.commit()
    return db_session


def test_every_screen_has_the_same_revenue(shop, login_as):
    beranda = get_dashboard_beranda(shop, as_of=NOW)
    report = get_sales_overview(shop, "month", as_of=NOW)
    client = login_as("owner")
    history = client.get("/transactions/history", params={"day": TODAY.isoformat()}).json()

    # 50.000 terjual - 20.000 refund; dua penjualan tetap dua penjualan.
    assert (beranda.hourly.today_total, beranda.hourly.today_transactions) == (30_000, 2)
    assert beranda.branches_7d.today_total == 30_000
    assert report.series[-1].revenue == 30_000
    assert (history["summary"]["revenue"], history["summary"]["count"]) == (30_000, 2)
    assert (history["summary"]["refund"], history["counts"]["refund"]) == (20_000, 1)
    today = get_today_summary(shop)
    assert (today["total_revenue"], today["total_transactions"]) == (30_000, 2)
    assert get_dashboard_overview(shop).branch_comparison[0].revenue == 30_000


def test_the_day_of_the_sale_does_not_change(shop):
    beranda = get_dashboard_beranda(shop, as_of=NOW)
    report = get_sales_overview(shop, "month", as_of=NOW)

    assert [day.revenue for day in beranda.branches_7d.branches[0].days][-2:] == [30_000, 30_000]
    assert beranda.hourly.yesterday_same_time_total == 30_000
    assert report.series[-2].revenue == 30_000


def test_report_totals_branches_and_methods_add_up(shop):
    report = get_sales_overview(shop, "month", as_of=NOW)

    assert (report.totals.current.revenue, report.totals.current.transactions) == (60_000, 3)
    assert report.branches[0].current.revenue == 60_000
    methods = {row.method: (row.revenue, row.transactions) for row in report.payment_methods}
    # Refund mengurangi metode bayar penjualan asalnya.
    assert methods == {"CASH": (50_000, 2), "QRIS": (10_000, 1)}


def test_best_sellers_leave_out_what_came_back(shop):
    today = {row.name: (row.revenue, row.quantity) for row in get_dashboard_beranda(shop, as_of=NOW).top_products_today}
    month = {row.name: (row.revenue, row.quantity) for row in get_sales_overview(shop, "month", as_of=NOW).top_products}

    # Hari ini pulpen terjual 1 dan kembali 2, jadi bukan barang terlaris.
    assert today == {"Map": (40_000, 4)}
    assert month == {"Map": (40_000, 4), "Pulpen": (20_000, 2)}


def test_refund_after_the_snapshot_is_not_counted(shop):
    before = NOW.replace(hour=13)

    assert get_dashboard_beranda(shop, as_of=before).hourly.today_total == 50_000
    assert get_sales_overview(shop, "month", as_of=before).totals.current.revenue == 80_000


def test_last_sale_is_a_sale_not_a_refund(shop):
    row = get_dashboard_beranda(shop, as_of=NOW).branches_7d.branches[0]

    assert row.last_sale_at.time() == time(11, 0)


def test_a_day_with_only_a_refund_is_not_a_day_with_sales(db_session, products):
    """Omzet "biasa" hanya dihitung dari hari yang punya transaksi (SPEC 4.13)."""
    sale, line = _sell(db_session, products["PEN"], TODAY - timedelta(weeks=4), time(9, 0), 3)
    for week in (2, 3):
        _sell(db_session, products["PEN"], TODAY - timedelta(weeks=week), time(9, 0), 2)
    _refund(db_session, sale, line, TODAY - timedelta(weeks=1), time(9, 0), 1)
    db_session.commit()

    day = get_dashboard_beranda(db_session, as_of=NOW).branches_7d.branches[0].days[-1]

    assert (day.reference_days, day.usual) == (3, None)


def test_summary_endpoint_counts_refunds(shop):
    summary = get_transaction_summary(shop, YESTERDAY, TODAY)

    assert (summary.total_revenue, summary.total_transactions, summary.total_items) == (60_000, 3, 6)
    assert [(row.date, row.revenue, row.transactions) for row in summary.series] == [
        (YESTERDAY.isoformat(), 30_000, 1), (TODAY.isoformat(), 30_000, 2),
    ]
    assert {row.method: row.total for row in summary.payment_methods} == {"CASH": 50_000, "QRIS": 10_000}


def _export(db, export_type):
    owner = db.query(User).first()
    service = ReportingService(db)
    file, _, _ = service.generate_export(export_type, ExportPeriod.MONTH, ExportFormat.CSV, requested_by=owner.id)
    with file:
        file.seek(0)
        return pd.read_csv(file)


def test_sales_download_has_a_row_for_the_refund(shop):
    rows = _export(shop, ExportType.SALES)

    assert rows["subtotal"].sum() == 60_000
    refund = rows[rows["type"] == "refund"].iloc[0]
    assert (refund["date"], refund["quantity"], refund["subtotal"]) == (TODAY.isoformat(), -2, -20_000)
    # Nomor penjualan asalnya, supaya bisa dicocokkan.
    assert refund["transaction_id"] in set(rows[rows["type"] == "sale"]["transaction_id"])
    assert (rows["quantity"] * rows["unit_price"] - rows["discount"] - rows["subtotal"]).abs().max() == 0


def test_profit_and_loss_download_uses_the_same_revenue(shop):
    rows = _export(shop, ExportType.PROFIT_LOSS).set_index("date")["revenue"]

    assert rows[YESTERDAY.isoformat()] == 30_000
    assert rows[TODAY.isoformat()] == 30_000
