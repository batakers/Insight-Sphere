"""Struk digital (SPEC 4.9, T4-08): dibuka tanpa login lewat kode acak, 30 hari, tanpa data pembeli."""
from datetime import datetime, timedelta

import pytest

from core import clock
from core.clock import WIB
from core.security import get_current_user_payload
from domains.inventory.models import Inventory, Product
from domains.sales.models import Transaction
from main import app
from tests.factories import add_branch, add_open_shift

NOW = datetime(2026, 12, 23, 14, 30, tzinfo=WIB)


@pytest.fixture
def shop(client, db_session, login_as, monkeypatch):
    login_as("owner")
    add_branch(db_session, 1, name="Rawamangun")
    pen = Product(sku="PEN", name="Pulpen", category="ATK", family="ATK", unit="pcs", base_price=2_500)
    bind = Product(sku="JILID", name="Jilid spiral", category="Jilid", family="LAYANAN", unit="buku", base_price=15_000,
                   is_service=True, needs_waiting=True, work_minutes=60)
    db_session.add_all([pen, bind])
    db_session.flush()
    db_session.add(Inventory(product_id=pen.id, store_nbr=1, current_stock=50))
    db_session.commit()
    add_open_shift(db_session, "owner_None_reader", 1)
    shop = Shop(client, db_session)
    monkeypatch.setattr(clock, "now_wib", lambda: shop.now)
    monkeypatch.setattr("domains.sales.service.now_wib", lambda: shop.now)
    return shop


class Shop:
    def __init__(self, client, db):
        self.client, self.db, self.now = client, db, NOW

    def id(self, sku):
        return str(self.db.query(Product.id).filter_by(sku=sku).scalar())

    def sell(self, **extra):
        response = self.client.post("/transactions/", json={
            "store_nbr": 1, "payment_method": "CASH", "cash_received": 50_000, "discount_pct": 10,
            "items": [
                {"product_id": self.id("PEN"), "quantity": 2, "unit_price_at_time": 1,
                 "version_at_transaction": self.db.query(Inventory.version).scalar(),
                 "discount_pct": 20},
                {"product_id": self.id("JILID"), "quantity": 1, "unit_price_at_time": 1, "version_at_transaction": 0,
                 "queued": True},
            ],
            "queue": {"customer_name": "Rina Rahasia", "customer_phone": "081234567890"},
            **extra,
        })
        assert response.status_code == 201, response.text
        return response.json()

    def open(self, code):
        """Pembeli membuka tautannya: tanpa login."""
        login = app.dependency_overrides.pop(get_current_user_payload)
        try:
            return self.client.get(f"/receipts/{code}")
        finally:
            app.dependency_overrides[get_current_user_payload] = login


def test_the_buyer_opens_the_receipt_without_signing_in(shop):
    shop.client.put("/settings", json={
        "store_name": "Toko Contoh", "receipt_name": "TOKO CONTOH", "receipt_thanks": "Sampai jumpa!",
        "receipt_show_cashier": False, "receipt_auto_print": False,
    })
    sale = shop.sell()

    response = shop.open(sale["receipt_code"])

    assert response.status_code == 200, response.text
    body = response.json()
    # 5.000 - 20% = 4.000; + 15.000 = 19.000; diskon pesanan 10%.
    assert body == {
        "store_name": "TOKO CONTOH", "thanks": "Sampai jumpa!", "branch_name": "Rawamangun", "cashier_name": None,
        "number": sale["id"].replace("-", "")[:8].upper(), "date": "2026-12-23", "time": "14:30:00",
        "lines": [
            {"name": "Jilid spiral", "quantity": 1, "unit": "buku", "price": 15_000, "amount": 15_000,
             "discount_pct": 0, "discount_amount": 0},
            {"name": "Pulpen", "quantity": 2, "unit": "pcs", "price": 2_500, "amount": 5_000,
             "discount_pct": 20, "discount_amount": 1_000},
        ],
        "promo_amount": 0, "order_discount_pct": 10, "order_discount_amount": 1_900, "total_amount": 17_100,
        "payment_method": "CASH", "cash_received": 50_000, "change_amount": 32_900,
        "queue": {"code": "A-001", "due_at": "2026-12-23T08:30:00Z"}, "valid_until": "2027-01-22",
    }


def test_nothing_about_the_buyer_or_the_records_leaves_the_store(shop):
    sale = shop.sell()
    text = shop.open(sale["receipt_code"]).text
    for secret in ("Rina", "81234567890", sale["id"], shop.id("PEN"), "receipt_code"):
        assert secret not in text


def test_every_sale_has_its_own_long_code(shop):
    codes = {shop.sell()["receipt_code"] for _ in range(5)}
    assert len(codes) == 5
    assert min(map(len, codes)) >= 22  # 128 bit


def test_the_same_sale_sent_twice_keeps_its_code(shop):
    assert shop.sell(client_txn_id="struk-1")["receipt_code"] == shop.sell(client_txn_id="struk-1")["receipt_code"]


def test_the_link_works_for_30_days(shop):
    code = shop.sell()["receipt_code"]
    shop.now = NOW + timedelta(days=30)
    assert shop.open(code).status_code == 200
    shop.now = NOW + timedelta(days=31)
    assert shop.open(code).status_code == 404
    assert shop.open("tidak-ada").status_code == 404


def test_old_sales_have_no_link(shop):
    sale = shop.sell()
    shop.db.query(Transaction).update({"receipt_code": None})
    shop.db.commit()
    detail = shop.client.get(f"/transactions/{sale['id']}").json()
    assert detail["receipt_code"] is None
