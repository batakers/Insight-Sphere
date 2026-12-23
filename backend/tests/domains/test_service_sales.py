"""Menjual layanan (SPEC 4.8): harga ikut jumlah, tanpa stok, refund, dan porsinya di Laporan (T4-01, T4-06)."""
import uuid

import pytest

from domains.inventory.models import Inventory, Product, StockMovement
from domains.sales.models import Refund, TransactionItem
from domains.services.models import ServiceOffBranch, ServicePriceTier
from tests.factories import add_branch, add_open_shift


@pytest.fixture
def shop(client, db_session, login_as):
    """Pemilik dengan shift di cabang 1, satu layanan bertingkat, dan satu barang berstok 10 di kedua cabang."""
    login_as("owner")
    for store_nbr in (1, 2):
        add_branch(db_session, store_nbr)
    copy = Product(
        sku="FC-A4", name="Fotokopi A4", category="Fotokopi", family="LAYANAN", unit="lembar",
        base_price=300, cost_price=120, is_service=True,
    )
    pen = Product(sku="PEN-1", name="Pulpen", category="ATK", family="ATK", base_price=2_500, cost_price=1_000)
    db_session.add_all([copy, pen])
    db_session.flush()
    db_session.add_all(
        ServicePriceTier(product_id=copy.id, min_quantity=quantity, price=price)
        for quantity, price in ((100, 250), (500, 200))
    )
    db_session.add_all(Inventory(product_id=pen.id, store_nbr=number, current_stock=10) for number in (1, 2))
    db_session.commit()
    add_open_shift(db_session, "owner_None_reader", 1)
    return Shop(client, db_session)


class Shop:
    def __init__(self, client, db):
        self.client = client
        self.db = db

    def product(self, sku):
        return self.db.query(Product).filter_by(sku=sku).one()

    def items(self, quantities):
        return [
            {"product_id": str(self.product(sku).id), "quantity": quantity, "unit_price_at_time": 1,
             "version_at_transaction": 0 if sku == "FC-A4" else self.stock().version}
            for sku, quantity in quantities.items()
        ]

    def stock(self):
        self.db.expire_all()
        return self.db.query(Inventory).filter_by(product_id=self.product("PEN-1").id, store_nbr=1).one()

    def sell(self, quantities, **extra):
        return self.client.post("/transactions/", json={
            "store_nbr": 1, "payment_method": "CASH", "items": self.items(quantities), **extra,
        })


@pytest.mark.parametrize("quantity, unit_price", [(1, 300), (99, 300), (100, 250), (120, 250), (500, 200)])
def test_price_follows_the_quantity_for_the_whole_line(shop, quantity, unit_price):
    response = shop.sell({"FC-A4": quantity})

    assert response.status_code == 201, response.text
    body = response.json()
    assert body["total_amount"] == quantity * unit_price
    assert body["items"][0]["unit_price_at_time"] == unit_price
    assert shop.db.query(TransactionItem).one().unit_cost_at_time == 120


def test_a_service_has_no_stock_and_goods_in_the_same_sale_do(shop):
    response = shop.sell({"FC-A4": 200, "PEN-1": 2})

    assert response.status_code == 201, response.text
    assert response.json()["total_amount"] == 200 * 250 + 2 * 2_500
    assert shop.stock().current_stock == 8
    assert [move.quantity for move in shop.db.query(StockMovement).all()] == [-2]


def test_a_service_that_is_off_is_refused_in_that_branch_only(shop):
    copy_id = shop.product("FC-A4").id
    shop.db.add(ServiceOffBranch(product_id=copy_id, store_nbr=2))
    shop.db.commit()
    assert shop.sell({"FC-A4": 1}).status_code == 201

    shop.db.add(ServiceOffBranch(product_id=copy_id, store_nbr=1))
    shop.db.commit()
    response = shop.sell({"FC-A4": 1})
    assert response.status_code == 400
    assert response.json()["detail"]["code"] == "PRODUK_TIDAK_TERSEDIA"
    assert response.json()["detail"]["product_id"] == str(copy_id)


def test_the_same_sale_sent_twice_is_recorded_once(shop):
    first = shop.sell({"FC-A4": 120}, client_txn_id="fotokopi-1")
    second = shop.sell({"FC-A4": 120}, client_txn_id="fotokopi-1")

    assert (first.status_code, second.status_code) == (201, 201)
    assert first.json()["id"] == second.json()["id"]


def test_a_discount_is_taken_from_the_tier_price(shop):
    body = shop.sell({"FC-A4": 100}, discount_pct=10).json()

    assert (body["subtotal_amount"], body["discount_amount"], body["total_amount"]) == (25_000, 2_500, 22_500)


def test_a_refund_of_a_service_gives_money_back_and_leaves_the_stock_alone(shop):
    sale = shop.sell({"FC-A4": 100, "PEN-1": 1}).json()
    detail = shop.client.get(f"/transactions/{sale['id']}").json()
    lines = {item["sku"]: item for item in detail["items"]}
    assert (lines["FC-A4"]["is_service"], lines["PEN-1"]["is_service"]) == (True, False)

    response = shop.client.post(f"/transactions/{sale['id']}/refunds", json={
        "items": [
            {"item_id": lines["FC-A4"]["id"], "quantity": 40, "damaged": False},
            {"item_id": lines["PEN-1"]["id"], "quantity": 1, "damaged": False},
        ],
        "reason": "wrong_item",
        "total_amount": 40 * 250 + 2_500,
    })

    assert response.status_code == 201, response.text
    assert shop.db.query(Refund).one().total_amount == 12_500
    assert shop.stock().current_stock == 10
    moves = shop.db.query(StockMovement).filter_by(movement_type="IN").all()
    assert [(move.quantity, move.reference_id) for move in moves] == [(1, uuid.UUID(sale["id"]))]


def test_report_splits_the_revenue_after_refunds(shop):
    sale = shop.sell({"FC-A4": 100, "PEN-1": 2}, discount_pct=10).json()
    detail = shop.client.get(f"/transactions/{sale['id']}").json()
    copy = next(item for item in detail["items"] if item["sku"] == "FC-A4")
    refunded = shop.client.post(f"/transactions/{sale['id']}/refunds", json={
        "items": [{"item_id": copy["id"], "quantity": 20}], "reason": "wrong_item", "total_amount": 4_500,
    })
    assert refunded.status_code == 201, refunded.text

    overview = shop.client.get("/reporting/sales-overview", params={"period": "month"}).json()

    # Layanan 25.000 - 10% - refund 4.500; barang 5.000 - 10%.
    assert overview["services_revenue"] == 18_000
    assert overview["totals"]["current"]["revenue"] - overview["services_revenue"] == 4_500


def test_report_without_services_says_zero(shop):
    assert shop.sell({"PEN-1": 1}).status_code == 201
    assert shop.client.get("/reporting/sales-overview", params={"period": "week"}).json()["services_revenue"] == 0
