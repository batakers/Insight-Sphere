"""Promo otomatis (SPEC 4.1 dan 4.8, T4-05): aturannya, hitungannya di kasir, dan catatan pemakaiannya."""
import uuid
from datetime import datetime, timedelta

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from core import clock
from core.clock import WIB
from core.database import Base
from domains.inventory.models import Inventory, Product
from domains.promos.models import Promo
from domains.reporting.service import ReportingService
from domains.sales.models import Transaction, TransactionItem
from domains.sales.pricing import PromoRule, best_promo
from domains.services.models import ServicePriceTier
from tests.factories import add_branch, add_open_shift

NOW = datetime(2026, 12, 23, 14, 30, tzinfo=WIB)
URL = "/promos"


@pytest.fixture(autouse=True)
def _clock(monkeypatch):
    monkeypatch.setattr(clock, "now_wib", lambda: NOW)
    monkeypatch.setattr("domains.sales.service.now_wib", lambda: NOW)


@pytest.fixture
def db_session():
    """Commit dan rollback sungguhan (menggantikan fixture conftest yang dibungkus satu transaksi luar)."""
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(bind=engine)
    with sessionmaker(autocommit=False, autoflush=False, bind=engine)() as session:
        yield session
    engine.dispose()


@pytest.fixture
def shop(client, db_session, login_as):
    login_as("owner")
    for store_nbr in (1, 2):
        add_branch(db_session, store_nbr)
    paper = Product(sku="HVS-A4", name="Kertas HVS A4", category="Kertas", family="ATK", unit="rim",
                    base_price=48_000, cost_price=40_000)
    pen = Product(sku="PEN-1", name="Pulpen AE7", category="Alat Tulis", family="ATK", base_price=2_500,
                  cost_price=1_500)
    copy = Product(sku="FC-A4", name="Fotokopi A4", category="Fotokopi", family="LAYANAN", unit="lembar",
                   base_price=300, cost_price=120, is_service=True)
    db_session.add_all([paper, pen, copy])
    db_session.flush()
    db_session.add(ServicePriceTier(product_id=copy.id, min_quantity=100, price=250))
    db_session.add_all(
        Inventory(product_id=product.id, store_nbr=number, current_stock=50)
        for product in (paper, pen) for number in (1, 2)
    )
    db_session.commit()
    add_open_shift(db_session, "owner_None_reader", 1)
    return Shop(client, db_session)


class Shop:
    def __init__(self, client, db):
        self.client = client
        self.db = db

    def id(self, sku):
        return str(self.db.query(Product.id).filter_by(sku=sku).scalar())

    def body(self, **values):
        return {
            "name": "Kertas hemat", "kind": "amount", "value": 5_000, "target": "product",
            "product_ids": [self.id("HVS-A4")], "categories": [], "store_nbrs": [],
            "starts_at": (NOW - timedelta(days=1)).isoformat(), "ends_at": (NOW + timedelta(days=5)).isoformat(),
            **values,
        }

    def promo(self, **values):
        response = self.client.post(URL, json=self.body(**values))
        assert response.status_code == 201, response.text
        return response.json()

    def sell(self, quantities, **extra):
        items = []
        for sku, quantity in quantities.items():
            product_id = self.id(sku)
            version = self.db.query(Inventory.version).filter_by(product_id=uuid.UUID(product_id), store_nbr=1).scalar()
            items.append({"product_id": product_id, "quantity": quantity, "unit_price_at_time": 1,
                          "version_at_transaction": version or 0})
        return self.client.post("/transactions/", json={
            "store_nbr": 1, "payment_method": "CASH", "items": items, **extra,
        })

    def sold(self, quantities, **extra):
        response = self.sell(quantities, **extra)
        assert response.status_code == 201, response.text
        return response.json()


def _code(response):
    return response.json()["detail"]["code"]


# --- Hitungan murni ---


def _rule(kind, value, *, product=None, category=None):
    return PromoRule(
        id=uuid.uuid4(), kind=kind, value=value,
        product_ids=frozenset([product] if product else []), categories=frozenset([category] if category else []),
    )


@pytest.mark.parametrize("kind, value, price, cut", [
    ("percent", 15, 2_500, 375), ("percent", 33.33, 1_000, 333), ("percent", 100, 2_500, 2_500),
    ("percent", 10, 5, 1),  # 0,5 dibulatkan ke atas
    ("amount", 5_000, 48_000, 5_000), ("amount", 5_000, 3_000, 3_000),
])
def test_the_cut_is_per_unit_and_never_more_than_the_price(kind, value, price, cut):
    pen = uuid.uuid4()
    rule = _rule(kind, value, product=pen)
    assert best_promo([rule], pen, "Alat Tulis", price) == (rule.id, cut)


def test_only_the_biggest_cut_counts():
    pen = uuid.uuid4()
    small, big = _rule("amount", 300, product=pen), _rule("percent", 20, category="Alat Tulis")
    assert best_promo([small, big], pen, "Alat Tulis", 2_500) == (big.id, 500)
    assert best_promo([small, big], pen, "Alat Tulis", 1_000) == (small.id, 300)
    assert best_promo([small, big], uuid.uuid4(), "Kertas", 2_500) == (None, 0)


# --- Mengatur promo ---


def test_owner_creates_a_promo_and_sees_it_running(shop):
    created = shop.promo()

    assert (created["status"], created["kind"], created["value"]) == ("running", "amount", 5_000)
    assert [(row["name"], row["unit"]) for row in created["products"]] == [("Kertas HVS A4", "rim")]
    assert (created["store_nbrs"], created["sold_quantity"], created["promo_amount"]) == ([], 0, 0)
    listed = shop.client.get(URL).json()
    assert [row["id"] for row in listed["items"]] == [created["id"]]
    assert listed["month_amount"] == 0


def test_status_follows_the_schedule_in_wib(shop):
    later = shop.promo(name="Nanti", starts_at="2026-12-24T08:00:00+07:00", ends_at="2026-12-31T21:00:00+07:00")
    done = shop.promo(name="Lalu", starts_at="2026-12-22T08:00:00+07:00", ends_at="2026-12-23T14:30:00+07:00")
    assert (later["status"], done["status"]) == ("scheduled", "finished")
    assert datetime.fromisoformat(later["starts_at"]) == datetime(2026, 12, 24, 8, tzinfo=WIB)


@pytest.mark.parametrize("change", [
    {"name": "  "}, {"kind": "percent", "value": 0}, {"kind": "percent", "value": 101}, {"value": 0}, {"value": 1.5},
    {"kind": "percent", "value": 1.234}, {"product_ids": []}, {"target": "category"},
    {"target": "category", "categories": [" "]},
    {"ends_at": NOW.isoformat(), "starts_at": NOW.isoformat()}, {"starts_at": "2026-12-24T08:00:00"},
])
def test_incomplete_promos_are_refused(shop, change):
    assert shop.client.post(URL, json=shop.body(**change)).status_code == 422
    assert shop.db.query(Promo).count() == 0


def test_targets_and_branches_must_exist(shop):
    service_as_goods = shop.client.post(URL, json=shop.body(product_ids=[shop.id("FC-A4")]))
    assert (service_as_goods.status_code, _code(service_as_goods)) == (400, "PROMO_BARANG_TIDAK_ADA")
    goods_as_service = shop.client.post(URL, json=shop.body(target="service"))
    assert _code(goods_as_service) == "PROMO_BARANG_TIDAK_ADA"
    no_category = shop.client.post(URL, json=shop.body(target="category", product_ids=[], categories=["Mainan"]))
    assert _code(no_category) == "PROMO_BARANG_TIDAK_ADA"
    no_branch = shop.client.post(URL, json=shop.body(store_nbrs=[1, 99]))
    assert _code(no_branch) == "CABANG_TIDAK_ADA"


@pytest.mark.parametrize("role, store_nbr, status", [
    ("cashier", 1, 403), ("inventory_manager", 1, 403), ("admin", None, 201),
])
def test_only_admin_and_owner_manage_promos(shop, login_as, role, store_nbr, status):
    body = shop.body()
    promo_id = shop.promo()["id"]
    login_as(role, store_nbr)
    assert shop.client.post(URL, json=body).status_code == status
    if status == 403:
        assert shop.client.get(URL).status_code == 403
        assert shop.client.put(f"{URL}/{promo_id}", json=body).status_code == 403
        assert shop.client.post(f"{URL}/{promo_id}/stop").status_code == 403


def test_a_promo_can_change_until_it_is_finished(shop):
    promo = shop.promo()
    changed = shop.client.put(f"{URL}/{promo['id']}", json=shop.body(
        name="Kertas 10%", kind="percent", value=10, target="category", product_ids=[], categories=["Kertas"],
        store_nbrs=[2],
    ))
    assert changed.status_code == 200, changed.text
    body = changed.json()
    assert (body["name"], body["products"]) == ("Kertas 10%", [])
    assert (body["categories"], body["store_nbrs"]) == (["Kertas"], [2])

    done = shop.promo(starts_at="2026-12-20T08:00:00+07:00", ends_at="2026-12-21T08:00:00+07:00")
    late = shop.client.put(f"{URL}/{done['id']}", json=shop.body())
    assert (late.status_code, _code(late)) == (409, "PROMO_SUDAH_SELESAI")
    assert shop.client.put(f"{URL}/{uuid.uuid4()}", json=shop.body()).status_code == 404


def test_stopping_ends_a_running_promo_and_removes_a_scheduled_one(shop):
    running = shop.promo()
    scheduled = shop.promo(starts_at="2026-12-24T08:00:00+07:00")

    assert shop.client.post(f"{URL}/{running['id']}/stop").status_code == 204
    assert shop.client.post(f"{URL}/{scheduled['id']}/stop").status_code == 204

    items = shop.client.get(URL).json()["items"]
    assert [(row["id"], row["status"]) for row in items] == [(running["id"], "finished")]
    assert shop.sold({"HVS-A4": 1})["promo_amount"] == 0
    assert _code(shop.client.post(f"{URL}/{running['id']}/stop")) == "PROMO_SUDAH_SELESAI"


# --- Di kasir ---


def test_the_cashier_gets_the_running_promos_of_the_own_branch(shop, login_as):
    everywhere = shop.promo()
    shop.promo(name="Cabang 2", store_nbrs=[2])
    shop.promo(name="Nanti", starts_at="2026-12-24T08:00:00+07:00")
    login_as("cashier", 1)

    rows = shop.client.get(f"{URL}/active").json()

    assert rows == [{
        "id": everywhere["id"], "name": "Kertas hemat", "kind": "amount", "value": 5_000,
        "product_ids": [shop.id("HVS-A4")], "categories": [],
    }]
    assert shop.client.get(f"{URL}/active", params={"store_nbr": 2}).status_code == 403


def test_the_promo_is_taken_before_the_manual_discount(shop):
    promo = shop.promo()

    sale = shop.sold({"HVS-A4": 2, "PEN-1": 1}, discount_pct=10, promo_amount=10_000)

    # 98.500 - promo 10.000 = 88.500; diskon 10% dari sisanya.
    assert (sale["subtotal_amount"], sale["promo_amount"], sale["discount_amount"], sale["total_amount"]) == (
        98_500, 10_000, 8_850, 79_650,
    )
    line = next(item for item in sale["items"] if item["product_id"] == shop.id("HVS-A4"))
    assert (line["unit_price_at_time"], line["promo_amount"]) == (48_000, 10_000)
    stored = shop.db.query(TransactionItem).filter_by(promo_id=uuid.UUID(promo["id"])).one()
    assert stored.subtotal == 2 * 48_000 - 10_000 - stored.transaction_discount_amount
    assert sum(item.subtotal for item in shop.db.query(TransactionItem)) == 79_650


def test_the_promo_follows_the_tier_price_of_a_service(shop):
    shop.promo(name="Fotokopi", kind="percent", value=10, target="service", product_ids=[shop.id("FC-A4")])
    assert shop.sold({"FC-A4": 100})["total_amount"] == 100 * 225
    assert shop.sold({"FC-A4": 99})["total_amount"] == 99 * 270


def test_only_the_biggest_promo_and_only_in_its_branches(shop):
    shop.promo(value=2_000)
    shop.promo(name="Semua kertas", kind="percent", value=10, target="category", product_ids=[], categories=["Kertas"])
    shop.promo(name="Cabang 2", value=20_000, store_nbrs=[2])
    assert shop.sold({"HVS-A4": 1})["promo_amount"] == 4_800


def test_a_promo_that_changed_since_the_cart_holds_the_sale(shop):
    promo = shop.promo()
    assert shop.client.post(f"{URL}/{promo['id']}/stop").status_code == 204

    held = shop.sell({"HVS-A4": 1}, promo_amount=5_000)

    assert (held.status_code, _code(held)) == (409, "PROMO_BERUBAH")
    assert held.json()["detail"]["promo_amount"] == 0
    assert shop.db.query(Transaction).count() == 0
    assert shop.sold({"HVS-A4": 1}, promo_amount=0)["total_amount"] == 48_000


def test_the_same_sale_sent_again_after_the_promo_is_not_held(shop):
    promo = shop.promo()
    first = shop.sold({"HVS-A4": 1}, promo_amount=5_000, client_txn_id="kertas-1")
    shop.client.post(f"{URL}/{promo['id']}/stop")
    assert shop.sold({"HVS-A4": 1}, promo_amount=5_000, client_txn_id="kertas-1")["id"] == first["id"]


def test_use_is_counted_per_promo_and_per_month(shop):
    promo = shop.promo()
    shop.sold({"HVS-A4": 3, "PEN-1": 1})
    shop.sold({"HVS-A4": 1})

    listed = shop.client.get(URL).json()

    row = next(item for item in listed["items"] if item["id"] == promo["id"])
    assert (row["sold_quantity"], row["promo_amount"]) == (4, 20_000)
    assert listed["month_amount"] == 20_000


def test_a_refund_returns_what_was_paid_after_the_promo(shop):
    shop.promo()
    sale = shop.sold({"HVS-A4": 2})
    detail = shop.client.get(f"/transactions/{sale['id']}").json()
    assert (detail["promo_amount"], detail["items"][0]["promo_amount"]) == (10_000, 10_000)
    refund = shop.client.post(f"/transactions/{sale['id']}/refunds", json={
        "items": [{"item_id": detail["items"][0]["id"], "quantity": 1}], "reason": "wrong_item", "total_amount": 43_000,
    })
    assert refund.status_code == 201, refund.text

    rows = ReportingService(shop.db)._build_sales_df(NOW.date(), NOW.date(), None)
    assert list(rows["promo"]) == [10_000, -5_000]
    left = rows["quantity"] * rows["unit_price"] - rows["promo"] - rows["discount"] - rows["subtotal"]
    assert left.abs().max() == 0
    assert rows["discount"].abs().max() == 0
