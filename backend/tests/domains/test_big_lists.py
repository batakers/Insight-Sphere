"""Daftar yang besar punya batas, jadi isian sebanyak apa pun tidak menghabiskan memori server (SPEC 4.12, T13-05)."""
from datetime import timedelta
from uuid import uuid4

import pytest
from sqlalchemy import event

from core import clock
from core.heavy_work import HEAVY_WORK
from core.rate_limit import limiter
from domains.branches import service as branch_service
from domains.identity.models import User
from domains.inventory import service as inv_service
from domains.inventory.models import Inventory, Product
from domains.inventory.router import router as inventory_router
from domains.promos import service as promos_service
from domains.promos.models import Promo
from domains.queue import repository as queue_repo
from domains.queue import service as queue_service
from domains.restock import service as restock_service
from domains.restock.router import router as restock_router
from domains.settings import repository as settings_repo
from tests.domains.test_checkout_integrity import _item, _transaction
from tests.domains.test_queue import shop  # noqa: F401  (fixture)
from tests.factories import add_branch


def _product(sku, **values):
    return Product(id=uuid4(), sku=sku, name=f"Barang {sku}", family="X", category="Kertas", base_price=1_000, **values)


# ---- Antrian ----

def test_the_board_shows_the_nearest_promises_and_counts_the_rest(shop, monkeypatch):  # noqa: F811
    monkeypatch.setattr(queue_repo, "MAX_PER_STATUS", 2)
    orders = [shop.order() for _ in range(3)]
    shop.move(orders[0]["id"], "waiting", "working")
    shop.order()

    board = shop.client.get("/queue").json()

    assert [order["status"] for order in board["items"]].count("waiting") == 2
    assert [order["status"] for order in board["items"]].count("working") == 1
    assert board["hidden_count"] == 1


def test_an_order_that_went_back_and_forth_can_only_move_forward(shop, monkeypatch):  # noqa: F811
    monkeypatch.setattr(queue_service, "MAX_MOVES", 3)
    order = shop.order()["id"]
    assert shop.move(order, "waiting", "working").status_code == 200
    assert shop.move(order, "working", "waiting").status_code == 200
    assert shop.move(order, "waiting", "working").status_code == 200, "maju tetap boleh"

    assert shop.move(order, "working", "waiting").status_code == 400


# ---- Penjualan ----

def test_the_sale_list_does_not_load_the_items(admin_client, db_session):
    statements = []
    engine = db_session.get_bind()
    listener = lambda *args: statements.append(args[2])  # noqa: E731
    event.listen(engine, "before_cursor_execute", listener)
    try:
        assert admin_client.get("/transactions/").status_code == 200
    finally:
        event.remove(engine, "before_cursor_execute", listener)

    assert not [statement for statement in statements if "FROM transaction_items" in statement]


def test_a_product_appears_once_per_sale(admin_client):
    line = _item(str(uuid4()), 1)

    refused = admin_client.post("/transactions/", json=_transaction([line, line]))

    assert refused.status_code == 422
    assert "once per sale" in refused.json()["detail"][0]["msg"]


# ---- Promo ----

def _promo_body(**values):
    now = clock.now_wib()
    return {
        "name": "Uji", "kind": "percent", "value": 10, "target": "category", "categories": ["Kertas"],
        "starts_at": now.isoformat(), "ends_at": (now + timedelta(days=1)).isoformat(), **values,
    }


def test_open_promos_are_limited_but_can_still_be_changed(login_as, db_session, monkeypatch):
    monkeypatch.setattr(promos_service, "MAX_OPEN_PROMOS", 1)
    db_session.add(_product("A-1"))
    db_session.commit()
    owner = login_as("owner")
    now = clock.now_wib()
    db_session.add(Promo(
        name="Selesai", kind="percent", value=5, target="category",
        starts_at=now - timedelta(days=2), ends_at=now - timedelta(days=1),
        created_by=db_session.query(User.id).first().id,
    ))
    db_session.commit()

    first = owner.post("/promos", json=_promo_body())
    assert first.status_code == 201, first.text
    assert owner.put(f"/promos/{first.json()['id']}", json=_promo_body(value=20)).status_code == 200
    second = owner.post("/promos", json=_promo_body())

    assert (second.status_code, second.json()["detail"]["code"]) == (409, "PROMO_TERLALU_BANYAK")


def test_pricing_only_reads_the_promos_of_the_cart(login_as, db_session):
    paper, pen = _product("A-1"), _product("B-1")
    pen.category = "Alat tulis"
    db_session.add_all([paper, pen])
    db_session.commit()
    owner = login_as("owner")
    add_branch(db_session, 1)
    for body in (
        _promo_body(name="Kertas"),
        _promo_body(name="Pena", target="product", categories=[], product_ids=[str(pen.id)]),
    ):
        assert owner.post("/promos", json=body).status_code == 201

    rules = promos_service.running_rules(db_session, 1, clock.now_wib(), [paper])

    assert [(rule.categories, rule.product_ids) for rule in rules if rule.categories or rule.product_ids] == [
        (frozenset({"Kertas"}), frozenset()),
    ]


# ---- Barang dan cabang ----

@pytest.mark.parametrize(("is_demo", "limit"), [(False, "MAX_PRODUCTS"), (True, "MAX_DEMO_PRODUCTS")])
def test_the_number_of_products_is_limited(login_as, db_session, monkeypatch, is_demo, limit):
    monkeypatch.setattr(inv_service, limit, 2)
    (settings_repo.find(db_session) or settings_repo.add(db_session)).is_demo = is_demo
    db_session.add_all([_product("A-1"), _product("A-2", deleted_at=clock.now_wib())])
    db_session.commit()
    owner = login_as("owner")

    def create(sku):
        return owner.post("/inventory/products", json={
            "sku": sku, "name": sku, "category": "Kertas", "unit": "pcs", "base_price": 1_000,
        })

    assert create("B-1").status_code == 201, "barang yang sudah dihapus tidak dihitung"
    service = {
        "sku": "L-1", "name": "Jilid", "category": "Jilid", "unit": "buku", "price": 5_000, "needs_waiting": False,
    }
    for refused in (create("B-2"), owner.post("/services", json=service)):
        assert (refused.status_code, refused.json()["detail"]["code"]) == (409, "BARANG_TERLALU_BANYAK")


def test_the_number_of_branches_is_limited(login_as, db_session, monkeypatch):
    monkeypatch.setattr(branch_service, "MAX_BRANCHES", 1)
    add_branch(db_session, 1)

    refused = login_as("owner").post("/branches", json={
        "store_nbr": 2, "branch_code": "DUA", "name": "Dua", "address": "Jalan Dua",
    })

    assert (refused.status_code, refused.json()["detail"]["code"]) == (409, "TOO_MANY_BRANCHES")


# ---- Hitungan berat ----

def test_restock_advice_sends_the_most_urgent_and_the_total(login_as, db_session, monkeypatch):
    monkeypatch.setattr(restock_service, "MAX_ITEMS", 2)
    add_branch(db_session, 1)
    for number in range(3):
        product = _product(f"A-{number}")
        db_session.add(product)
        db_session.flush()
        db_session.add(Inventory(product_id=product.id, store_nbr=1, current_stock=number, min_stock=10))
    db_session.commit()

    advice = login_as("owner").get("/restock").json()

    assert ([item["sku"] for item in advice["items"]], advice["total_items"]) == (["A-0", "A-1"], 3)


def test_lists_that_load_everything_run_one_at_a_time():
    routes = [*inventory_router.routes, *restock_router.routes]
    heavy = {route.path for route in routes if HEAVY_WORK in route.dependencies}

    assert {"/inventory/stock/matrix", "/restock"} <= heavy
    assert HEAVY_WORK.scope == "function", "gilirannya kembali sebelum jawaban dikirim"


@pytest.mark.parametrize("path", ["/queue", "/transactions/", "/promos", "/promos/active?store_nbr=1", "/restock"])
def test_big_lists_have_a_limit_per_account(login_as, db_session, path):
    add_branch(db_session, 1)
    owner = login_as("owner")
    limiter.reset()

    statuses = {owner.get(path).status_code for _ in range(60)}

    assert statuses == {200}
    assert owner.get(path).status_code == 429
