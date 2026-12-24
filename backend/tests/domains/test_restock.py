"""Saran restok dari penjualan toko sendiri (SPEC 4.7, T6-01), dengan angka yang dihitung tangan."""
import io
from datetime import datetime, time, timedelta

import pytest
from openpyxl import load_workbook

from core import clock
from domains.identity.models import User
from domains.inventory.models import Inventory, Product
from domains.restock.rules import advise, sales_days
from domains.sales.models import Refund, RefundItem, Transaction, TransactionItem
from tests.factories import add_branch

URL = "/restock"
NOW = datetime(2026, 12, 15, 10, 0, tzinfo=clock.WIB)
TODAY = NOW.date()


def _advice(**values):
    return advise(**{"sold": 72, "days": 28, "stock": 2, "minimum": 10, "pack_size": 5, **values})


def test_the_example_on_the_board():
    # 18 rim per minggu x 2 minggu + minimum 10 - sisa 2 = 44, menjadi 9 dus isi 5.
    advice = _advice()
    assert (advice.two_weeks, advice.needed, advice.quantity) == (36, 44, 45)
    assert (advice.weekly_average, advice.days_left) == (18.0, 0)


@pytest.mark.parametrize(("values", "expected"), [
    ({"pack_size": None}, (36, 44, 44)),
    ({"pack_size": 1}, (36, 44, 44)),
    ({"pack_size": 24}, (36, 44, 48)),
    ({"stock": 45}, (36, 1, 5)),
    # Penjualan 2 minggu dibulatkan ke atas: 7 dalam 28 hari = 3,5 per 2 minggu.
    ({"sold": 7, "stock": 0, "minimum": 0, "pack_size": None}, (4, 4, 4)),
    # Stok minus (penjualan offline) ikut ditutup.
    ({"stock": -3, "pack_size": None}, (36, 49, 49)),
    # Tidak terjual, tetapi stoknya di bawah minimum.
    ({"sold": 0, "stock": 4, "pack_size": None}, (0, 6, 6)),
])
def test_the_amount_to_buy(values, expected):
    advice = _advice(**values)
    assert (advice.two_weeks, advice.needed, advice.quantity) == expected


def test_enough_stock_needs_no_advice():
    assert _advice(stock=46) is None
    assert _advice(sold=0, stock=10) is None


@pytest.mark.parametrize(
    ("stock", "sold", "days_left"), [(0, 72, 0), (18, 72, 7), (17, 72, 6), (5, 0, None), (0, 0, 0)]
)
def test_when_it_runs_out(stock, sold, days_left):
    assert _advice(stock=stock, sold=sold).days_left == days_left


def test_a_new_product_counts_from_its_first_stock():
    assert sales_days(TODAY - timedelta(days=200), TODAY) == 28
    assert sales_days(TODAY - timedelta(days=10), TODAY) == 10
    # Belum seminggu: tetap dihitung 7 hari, supaya satu hari ramai tidak menjadi saran besar.
    assert sales_days(TODAY, TODAY) == 7


@pytest.fixture
def shop(db_session, monkeypatch):
    monkeypatch.setattr(clock, "now_wib", lambda: NOW)
    add_branch(db_session, 1, name="Kelapa Gading")
    add_branch(db_session, 2, name="Rawamangun")
    add_branch(db_session, 9, name="Tutup", is_active=False)
    return Shop(db_session)


class Shop:
    def __init__(self, db):
        self.db = db

    def product(self, sku, stocks, *, age=100, **values):
        product = Product(**{
            "sku": sku, "name": sku, "family": "X", "category": "Kertas", "unit": "rim", "base_price": 52_000.0,
            "cost_price": 41_500.0, **values,
        })
        self.db.add(product)
        self.db.flush()
        for store_nbr, stock, minimum in stocks:
            self.db.add(Inventory(product_id=product.id, store_nbr=store_nbr, current_stock=stock, min_stock=minimum,
                                  reorder_point=minimum + 5, created_at=NOW - timedelta(days=age)))
        self.db.commit()
        return product

    def sell(self, product, quantity, *, days_ago, store_nbr=1, refunded=0):
        day = TODAY - timedelta(days=days_ago)
        sale = Transaction(store_nbr=store_nbr, date=day, time=time(9), total_amount=1.0, payment_method="CASH")
        self.db.add(sale)
        self.db.flush()
        item = TransactionItem(transaction_id=sale.id, product_id=product.id, quantity=quantity,
                               unit_price_at_time=1.0, subtotal=1.0)
        self.db.add(item)
        self.db.flush()
        if refunded:
            staff = User(username=f"staf_{item.id}", role="owner", pin_hash="x")
            self.db.add(staff)
            self.db.flush()
            refund = Refund(transaction_id=sale.id, store_nbr=store_nbr, date=day, time=time(10), total_amount=1.0,
                            payment_method="CASH", reason="other", processed_by=staff.id, approved_by=staff.id)
            self.db.add(refund)
            self.db.flush()
            self.db.add(RefundItem(refund_id=refund.id, transaction_item_id=item.id, quantity=refunded, amount=1.0))
        self.db.commit()


def test_counts_the_last_four_full_weeks(shop, login_as):
    paper = shop.product("KRT-A4", [(1, 2, 10)], pack_size=5)
    shop.sell(paper, 20, days_ago=1)
    shop.sell(paper, 19, days_ago=8, refunded=2)
    shop.sell(paper, 15, days_ago=15)
    shop.sell(paper, 20, days_ago=28)
    shop.sell(paper, 500, days_ago=0)  # hari ini belum selesai
    shop.sell(paper, 500, days_ago=29)
    shop.sell(paper, 500, days_ago=3, store_nbr=2)

    data = login_as("owner").get(URL).json()

    assert (data["date_from"], data["date_to"]) == ("2026-11-17", "2026-12-14")
    (row,) = data["items"]
    assert row["weeks"] == [20, 15, 17, 20]
    assert (row["two_weeks"], row["needed"], row["quantity"], row["pack_size"]) == (36, 44, 45, 5)
    assert (row["weekly_average"], row["days_left"], row["state"]) == (18.0, 0, "critical")
    assert (row["cost_price"], row["cost"]) == (41_500.0, 1_867_500.0)
    assert (row["store_nbr"], row["branch_name"], row["current_stock"], row["min_stock"]) == (1, "Kelapa Gading", 2, 10)


def test_the_most_urgent_comes_first(shop, login_as):
    slow = shop.product("LAMBAT", [(1, 10, 10)])
    empty = shop.product("HABIS", [(1, 0, 5)])
    fast = shop.product("CEPAT", [(1, 10, 10)])
    shop.product("DIAM", [(1, 3, 10)])
    shop.sell(slow, 14, days_ago=2)
    shop.sell(fast, 140, days_ago=2)
    shop.sell(empty, 1, days_ago=2)

    items = login_as("owner").get(URL).json()["items"]

    assert [(row["name"], row["days_left"], row["state"]) for row in items] == [
        ("HABIS", 0, "out"), ("CEPAT", 2, "critical"), ("LAMBAT", 20, "critical"), ("DIAM", None, "critical"),
    ]


def test_above_the_minimum_but_not_enough_for_two_weeks(shop, login_as):
    pen = shop.product("PULPEN", [(1, 30, 10)])
    shop.sell(pen, 56, days_ago=2)

    (row,) = login_as("owner").get(URL).json()["items"]

    # Statusnya sama dengan di Inventaris (SPEC 4.6): 30 masih di atas batas pesan 15.
    assert (row["quantity"], row["state"], row["days_left"]) == (8, "safe", 15)


def test_at_the_reorder_point(shop, login_as):
    pen = shop.product("PULPEN", [(1, 15, 10)])
    shop.sell(pen, 28, days_ago=2)

    (row,) = login_as("owner").get(URL).json()["items"]

    assert row["state"] == "reorder"


def test_leaves_out_what_the_shop_does_not_restock(shop, login_as):
    shop.product("CUKUP", [(1, 100, 10)])
    shop.product("LAYANAN", [(1, 0, 10)], is_service=True)
    shop.product("NONAKTIF", [(1, 0, 10)], is_active=False)
    shop.product("HAPUS", [(1, 0, 10)], deleted_at=NOW)
    shop.product("CABANG-TUTUP", [(9, 0, 10)])

    assert login_as("owner").get(URL).json()["items"] == []


def test_an_unknown_cost_price_is_not_zero_rupiah(shop, login_as):
    shop.product("BARU", [(1, 0, 10)], cost_price=0.0)

    (row,) = login_as("owner").get(URL).json()["items"]

    assert (row["quantity"], row["cost_price"], row["cost"]) == (10, None, None)


def test_a_stock_manager_only_sees_the_own_branch(shop, login_as):
    shop.product("KERTAS", [(1, 0, 10), (2, 0, 20)])

    owner = login_as("owner")
    assert [row["store_nbr"] for row in owner.get(URL).json()["items"]] == [1, 2]
    assert [row["quantity"] for row in owner.get(URL, params={"store_nbr": 2}).json()["items"]] == [20]
    manager = login_as("inventory_manager", 1)
    assert [row["store_nbr"] for row in manager.get(URL).json()["items"]] == [1]
    assert manager.get(URL, params={"store_nbr": 2}).status_code == 403


def test_the_cashier_does_not_see_it(shop, login_as):
    assert login_as("cashier", 1).get(URL).status_code == 403


# --- Kirim dari cabang lain ---


def test_other_branches_offer_only_what_they_do_not_need(shop, login_as):
    add_branch(shop.db, 3, name="Matraman")
    paper = shop.product("KERTAS", [(1, 2, 10), (2, 66, 10), (3, 40, 10)], pack_size=5)
    shop.sell(paper, 72, days_ago=2)
    shop.sell(paper, 32, days_ago=2, store_nbr=2)  # butuh 16 + 10, jadi lebih 40
    shop.sell(paper, 60, days_ago=2, store_nbr=3)  # butuh 30 + 10, jadi pas

    owner = login_as("owner")
    (row,) = owner.get(URL).json()["items"]
    assert (row["store_nbr"], row["needed"]) == (1, 44)
    assert row["other_branches"] == [{"store_nbr": 2, "name": "Rawamangun", "current_stock": 66, "spare": 40}]
    # Satu cabang yang dibuka tidak menyembunyikan kelebihan cabang lain.
    assert owner.get(URL, params={"store_nbr": 1}).json()["items"][0]["other_branches"] == row["other_branches"]


def test_a_stock_manager_does_not_see_the_stock_of_other_branches(shop, login_as):
    shop.product("KERTAS", [(1, 0, 10), (2, 500, 10)])
    (row,) = login_as("inventory_manager", 1).get(URL).json()["items"]
    assert row["other_branches"] == []


# --- Daftar belanja ---

LIST_URL = f"{URL}/shopping-list"


def _lines(response):
    assert response.status_code == 200, response.text
    return [list(line) for line in load_workbook(io.BytesIO(response.content)).active.values]


def test_the_shopping_list_uses_the_chosen_amounts(shop, login_as):
    paper = shop.product("KERTAS", [(1, 2, 10)], pack_size=5, supplier="PT Sinar")
    pen = shop.product("PULPEN", [(2, 1, 10)], cost_price=0.0, unit="pcs")
    formula = shop.product("=1+1", [(1, 0, 10)], supplier="CV Arsip", cost_price=1_000.0)
    items = [
        {"product_id": str(product.id), "store_nbr": store_nbr, "quantity": quantity}
        for product, store_nbr, quantity in ((paper, 1, 45), (pen, 2, 12), (formula, 1, 3))
    ]

    lines = _lines(login_as("owner").post(LIST_URL, json={"items": items}))

    assert lines == [
        ["Supplier", "Barang", "SKU", "Cabang", "Jumlah", "Satuan", "Dus", "Harga modal", "Perkiraan biaya"],
        ["CV Arsip", "=1+1", "=1+1", "Kelapa Gading", 3, "rim", None, 1_000, 3_000],
        ["PT Sinar", "KERTAS", "KERTAS", "Kelapa Gading", 45, "rim", 9, 41_500, 1_867_500],
        # Tanpa supplier paling bawah; harga modal yang belum diisi dibiarkan kosong.
        [None, "PULPEN", "PULPEN", "Rawamangun", 12, "pcs", None, None, None],
        ["Total", None, None, None, None, None, None, None, 1_870_500],
    ]


def test_an_amount_that_is_not_full_packs_shows_the_fraction(shop, login_as):
    paper = shop.product("KERTAS", [(1, 2, 10)], pack_size=5)
    items = [{"product_id": str(paper.id), "store_nbr": 1, "quantity": 12}]
    assert _lines(login_as("owner").post(LIST_URL, json={"items": items}))[1][6] == 2.4


def test_the_shopping_list_stays_inside_the_own_branch(shop, login_as):
    paper = shop.product("KERTAS", [(1, 2, 10), (2, 2, 10)])
    line = {"product_id": str(paper.id), "store_nbr": 2, "quantity": 1}

    manager = login_as("inventory_manager", 1)
    assert manager.post(LIST_URL, json={"items": [line]}).status_code == 403
    assert manager.post(LIST_URL, json={"items": [{**line, "store_nbr": 1}]}).status_code == 200


@pytest.mark.parametrize("change", [{"quantity": 0}, {"quantity": 1_000_001}, {"product_id": "bukan-id"}])
def test_the_shopping_list_refuses_wrong_lines(shop, login_as, change):
    paper = shop.product("KERTAS", [(1, 2, 10)])
    line = {"product_id": str(paper.id), "store_nbr": 1, "quantity": 1}
    assert login_as("owner").post(LIST_URL, json={"items": [{**line, **change}]}).status_code == 422


def test_an_empty_list_or_an_unknown_item_makes_no_file(shop, login_as):
    owner = login_as("owner")
    assert owner.post(LIST_URL, json={"items": []}).status_code == 422
    service = shop.product("LAYANAN", [(1, 0, 10)], is_service=True)
    line = {"product_id": str(service.id), "store_nbr": 1, "quantity": 1}
    assert owner.post(LIST_URL, json={"items": [line]}).status_code == 404
