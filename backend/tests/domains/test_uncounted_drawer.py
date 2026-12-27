"""Angka penjualan sebelum laci dihitung, siapa yang menghitungnya, dan batas penjualan (SPEC 4.2, 4.3, T12-07)."""
import csv
import io
from datetime import timedelta

import pytest

from core import clock
from core.rate_limit import limiter
from domains.identity.models import User
from domains.sales.models import Transaction
from tests.domains.test_queue_messages import shop  # noqa: F401  (fixture)
from tests.domains.test_shift import (  # noqa: F401  (fixture)
    PRICE, _close, _count, _opened, _petty, _seed, _sell, _version, db_session, product,
)

HIDDEN_ROW = ("subtotal_amount", "promo_amount", "discount_amount", "total_amount", "cash_received", "change_amount",
              "refunded_amount")


def _history(client, **params):
    response = client.get("/transactions/history", params=params)
    assert response.status_code == 200, response.text
    return response.json()


@pytest.fixture
def cashier(login_as, db_session, product):  # noqa: F811
    """Kasir dengan shift terbuka dan satu penjualan tunai Rp 20.000 dari uang Rp 50.000."""
    client = login_as("cashier", store_nbr=1)
    client.shift_id = _opened(client)
    sold = _sell(client, db_session, product, quantity=2, cash_received=50_000)
    assert sold.status_code == 201, sold.text
    client.sale_id = sold.json()["id"]
    return client


# --- Riwayat ---


def test_the_history_hides_money_until_the_drawer_is_counted(cashier):
    for params in ({}, {"cash_session_id": cashier.shift_id}, {"tab": "cash"}):
        body = _history(cashier, **params)
        assert body["amounts_hidden"] is True, params
        assert [body["summary"][key] for key in ("revenue", "discount", "refund")] == [None] * 3
        assert body["summary"]["count"] == 1
        (row,) = body["items"]
        assert [row[key] for key in HIDDEN_ROW] == [None] * len(HIDDEN_ROW)
        assert row["amounts_hidden"] is True

    # Nota satuan tetap terbuka, untuk cetak ulang dan refund.
    assert cashier.get(f"/transactions/{cashier.sale_id}").json()["total_amount"] == 2 * PRICE


def test_counting_the_drawer_shows_the_money_until_it_moves_again(cashier, db_session, product):  # noqa: F811
    _count(cashier, cashier.shift_id, 120_000)
    body = _history(cashier)
    assert (body["amounts_hidden"], body["summary"]["revenue"]) == (False, 20_000)
    assert body["items"][0]["total_amount"] == 20_000

    _sell(cashier, db_session, product)
    assert _history(cashier)["summary"]["revenue"] is None


def test_other_days_and_closed_shifts_stay_visible(cashier, db_session, product):  # noqa: F811
    sale = db_session.query(Transaction).one()
    sale.date = clock.today_wib() - timedelta(days=1)
    sale.cash_session_id = None
    db_session.commit()
    yesterday = _history(cashier, day=sale.date.isoformat())
    assert (yesterday["amounts_hidden"], yesterday["summary"]["revenue"]) == (False, 20_000)


def test_the_owner_sees_the_money_all_along(cashier, login_as):
    body = _history(login_as("owner"))
    assert (body["amounts_hidden"], body["summary"]["revenue"]) == (False, 20_000)


def test_the_old_list_of_own_sales_is_gone(cashier):
    assert cashier.get("/transactions/mine").status_code == 422  # dibaca sebagai id transaksi


# --- Laporan ---


def test_a_stock_manager_gets_no_split_by_method_while_a_drawer_is_open(cashier, login_as, db_session):  # noqa: F811
    today = clock.today_wib()
    summary = {"date_from": today.isoformat(), "date_to": today.isoformat()}
    manager = login_as("inventory_manager", store_nbr=1)

    overview = manager.get("/reporting/sales-overview").json()
    assert (overview["payment_methods"], overview["payment_methods_hidden"]) == ([], True)
    assert overview["totals"]["current"]["revenue"] == 20_000
    totals = manager.get("/transactions/summary", params=summary).json()
    assert (totals["payment_methods"], totals["payment_methods_hidden"]) == ([], True)
    wanted = {"export_type": "SALES", "period": "week", "export_format": "CSV"}
    exported = manager.post("/reporting/export", json=wanted)
    (line,) = csv.DictReader(io.StringIO(exported.content.decode("utf-8-sig")))
    assert line["payment_method"] == ""

    owner = login_as("owner")
    overview = owner.get("/reporting/sales-overview").json()
    assert ([row["method"] for row in overview["payment_methods"]], overview["payment_methods_hidden"]) == (
        ["CASH"], False,
    )


def test_the_split_returns_once_every_drawer_is_counted(cashier, login_as):
    _count(cashier, cashier.shift_id, 120_000)
    overview = login_as("inventory_manager", store_nbr=1).get("/reporting/sales-overview").json()
    assert ([row["method"] for row in overview["payment_methods"]], overview["payment_methods_hidden"]) == (
        ["CASH"], False,
    )


def test_a_cashier_cannot_ask_for_the_dashboard_of_another_moment(cashier, login_as):
    params = {"as_of": (clock.now_wib() - timedelta(days=7)).isoformat()}
    assert cashier.get("/dashboard/beranda", params=params).status_code == 403
    assert cashier.get("/dashboard/beranda").status_code == 200
    assert login_as("inventory_manager", store_nbr=1).get("/dashboard/beranda", params=params).status_code == 200


# --- Antrian ---


def test_the_queue_hides_the_money_of_other_peoples_orders(shop, login_as, db_session):  # noqa: F811
    order = shop.order()
    assert shop.row()["total_amount"] == 15_000  # pemilik

    login_as("cashier", 1)
    hidden = ("transaction_id", "total_amount", "payment_method")
    assert [shop.row()[key] for key in hidden] == [None] * 3
    moved = shop.move(order, "waiting", "working")
    assert [moved[key] for key in hidden] == [None] * 3

    cashier = db_session.query(User).filter_by(username="cashier_1_reader").one()
    db_session.query(Transaction).one().cashier_id = cashier.id
    db_session.commit()
    assert shop.row()["total_amount"] == 15_000


# --- Siapa yang menghitung ---


def test_a_stock_manager_cannot_touch_someone_elses_drawer(login_as, db_session):  # noqa: F811
    other = _seed(db_session)
    manager = login_as("inventory_manager", store_nbr=1)

    assert manager.get(f"/finance/cash-sessions/{other}").status_code == 200
    for response in (_count(manager, other, 0), _close(manager, other, "x"), _petty(manager, other)):
        assert response.status_code == 403, response.text
    # Shift atas namanya sendiri tetap bisa.
    assert _count(manager, _opened(manager), 100_000).status_code == 200


def test_the_owner_can_count_and_close_any_drawer(login_as, db_session):  # noqa: F811
    other = _seed(db_session)
    owner = login_as("owner")
    assert _count(owner, other, 100_000).status_code == 200
    assert _close(owner, other).status_code == 200


# --- Selisih pertama ---


def test_an_early_count_does_not_use_up_the_first_difference(login_as):
    client = login_as("cashier", store_nbr=1)
    shift = _opened(client)
    _count(client, shift, 100_000)  # tepat setelah buka: selisih 0
    _petty(client, shift, 1_000, "income")
    _count(client, shift, 51_000)  # hitungan yang sebenarnya, kurang 50.000
    _petty(client, shift, 1_000, "income")
    _count(client, shift, 102_000)  # setelah tahu saldonya

    closed = _close(client, shift, "salah hitung").json()
    assert (closed["difference"], closed["first_difference"]) == (0, -50_000)


def test_a_recount_after_seeing_the_balance_is_not_a_first_difference(login_as):
    client = login_as("cashier", store_nbr=1)
    shift = _opened(client)
    _count(client, shift, 99_000)
    _count(client, shift, 10_000)
    assert _count(client, shift, 100_000).json()["first_difference"] == -1_000


# --- Batas ---


def test_the_offline_batch_is_closed(cashier):
    assert cashier.post("/transactions/batch", json={"transactions": []}).status_code == 405


def test_a_sale_has_at_most_200_lines(cashier, db_session, product):  # noqa: F811
    line = {"product_id": str(product.id), "quantity": 1, "unit_price_at_time": PRICE,
            "version_at_transaction": _version(db_session, product)}
    sale = {"store_nbr": 1, "payment_method": "CASH", "items": [line] * 201}
    assert cashier.post("/transactions/", json=sale).status_code == 422
    approval = {"username": "x", "pin": "1", "items": [{"product_id": line["product_id"], "quantity": 1}] * 201}
    assert cashier.post("/transactions/discount-approvals", json=approval).status_code == 422


def test_an_empty_sale_id_is_refused(cashier, db_session, product):  # noqa: F811
    assert _sell(cashier, db_session, product, client_txn_id="").status_code == 422


def test_public_receipts_are_rate_limited(client):
    limiter.reset()
    answers = [client.get(f"/receipts/kode-{number}").status_code for number in range(61)]
    assert answers == [404] * 60 + [429]
