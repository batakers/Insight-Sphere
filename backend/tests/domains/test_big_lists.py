"""Daftar yang besar punya batas, jadi isian sebanyak apa pun tidak menghabiskan memori server (SPEC 4.12, T13-05)."""
from datetime import timedelta, timezone
from uuid import uuid4

import pytest
from sqlalchemy import event

from core import clock
from core.heavy_work import HEAVY_WORK
from core.rate_limit import limiter
from domains.branches import service as branch_service
from domains.branches.models import Branch
from domains.identity.models import User
from domains.inventory import repository as inv_repo
from domains.inventory import service as inv_service
from domains.inventory.models import Inventory, Product, StockMovement
from domains.inventory.router import router as inventory_router
from domains.promos import service as promos_service
from domains.promos.models import Promo
from domains.queue import repository as queue_repo
from domains.queue import service as queue_service
from domains.restock import service as restock_service
from domains.restock.router import router as restock_router
from domains.settings import repository as settings_repo
from tests.domains.test_checkout_integrity import _item, _transaction
from tests.domains.test_product_import import _file, _row, _send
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


def test_the_board_has_a_limit_for_all_jobs_together(shop, monkeypatch):  # noqa: F811
    """200 pesanan per status, masing-masing 200 pekerjaan, adalah 160.000 baris."""
    orders = [shop.order() for _ in range(3)]
    jobs = len(shop.client.get("/queue").json()["items"][0]["jobs"])
    for step in ("waiting", "working"), ("working", "ready"), ("ready", "taken"):
        assert shop.move(orders[0]["id"], *step).status_code == 200
    monkeypatch.setattr(queue_repo, "MAX_BOARD_JOBS", 2 * jobs)

    board = shop.client.get("/queue").json()

    assert {order["id"] for order in board["items"]} == {orders[1]["id"], orders[2]["id"]}, "yang diambil paling akhir"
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


def test_new_promos_are_limited_per_day_also_when_they_are_stopped(login_as, db_session, monkeypatch):
    """Promo yang selesai tetap tersimpan, jadi batas yang berjalan saja tidak membatasi jumlahnya."""
    monkeypatch.setattr(promos_service, "MAX_NEW_PROMOS_PER_DAY", 2)
    db_session.add(_product("A-1"))
    db_session.commit()
    owner = login_as("owner")
    later = clock.now_wib() + timedelta(hours=1)

    def create_and_stop(**values):
        created = owner.post("/promos", json=_promo_body(**values))
        assert created.status_code == 201, created.text
        assert owner.post(f"/promos/{created.json()['id']}/stop").status_code == 204

    create_and_stop()
    yesterday = clock.now_wib().astimezone(timezone.utc) - timedelta(days=1)
    db_session.query(Promo).update({"created_at": yesterday})
    db_session.commit()
    create_and_stop()
    create_and_stop(starts_at=later.isoformat())  # dibatalkan sebelum mulai

    assert _refusal(owner.post("/promos", json=_promo_body())) == (409, "PROMO_HARI_INI_PENUH")


@pytest.mark.parametrize("method", ["POST", "PUT"])
def test_a_promo_that_already_ended_is_refused(login_as, db_session, method):
    db_session.add(_product("A-1"))
    db_session.commit()
    owner = login_as("owner")
    now = clock.now_wib()
    past = {"starts_at": (now - timedelta(days=2)).isoformat(), "ends_at": (now - timedelta(days=1)).isoformat()}

    running = owner.post("/promos", json=_promo_body()).json()["id"]
    path = f"/promos/{running}" if method == "PUT" else "/promos"

    assert _refusal(owner.request(method, path, json=_promo_body(**past))) == (400, "PROMO_SUDAH_LEWAT")


def test_the_promo_list_only_carries_the_first_target(login_as, db_session):
    goods = [_product(f"A-{number}") for number in range(3)]
    for number, product in enumerate(goods):
        product.category = f"Kategori {number}"
    db_session.add_all(goods)
    db_session.commit()
    owner = login_as("owner")
    ids, names = [str(product.id) for product in goods], [f"Kategori {number}" for number in range(3)]
    by_product = owner.post("/promos", json=_promo_body(target="product", categories=[], product_ids=ids)).json()
    by_category = owner.post("/promos", json=_promo_body(categories=names)).json()

    rows = {row["id"]: row for row in owner.get("/promos").json()["items"]}

    assert [(len(row["products"]), len(row["categories"]), row["target_count"]) for row in (
        rows[by_product["id"]], rows[by_category["id"]],
    )] == [(1, 0, 3), (0, 1, 3)]
    for created in (by_product, by_category):
        whole = owner.get(f"/promos/{created['id']}").json()
        assert whole == created
        assert len(whole["products"]) + len(whole["categories"]) == whole["target_count"] == 3
    assert owner.get(f"/promos/{uuid4()}").status_code == 404
    assert login_as("cashier").get(f"/promos/{by_product['id']}").status_code == 403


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


@pytest.mark.parametrize(("is_demo", "limit"), [(False, "MAX_SERVICES"), (True, "MAX_DEMO_SERVICES")])
def test_the_number_of_services_is_limited(login_as, db_session, monkeypatch, is_demo, limit):
    monkeypatch.setattr(inv_service, limit, 1)
    _set_demo(db_session, is_demo)
    owner = login_as("owner")

    def create(sku):
        return owner.post("/services", json={
            "sku": sku, "name": sku, "category": "Jilid", "unit": "buku", "price": 5_000, "needs_waiting": False,
        })

    assert create("L-1").status_code == 201
    assert _refusal(create("L-2")) == (409, "BARANG_TERLALU_BANYAK")
    assert _goods(owner, "B-1").status_code == 201, "barang punya batasnya sendiri"


def _set_demo(db_session, is_demo):
    (settings_repo.find(db_session) or settings_repo.add(db_session)).is_demo = is_demo
    db_session.commit()


def _refusal(response):
    return response.status_code, response.json()["detail"]["code"]


def _goods(owner, sku, *store_nbrs):
    return owner.post("/inventory/products", json={
        "sku": sku, "name": sku, "category": "Kertas", "unit": "pcs", "base_price": 1_000,
        "initial_stocks": [{"store_nbr": store_nbr, "quantity": 1} for store_nbr in store_nbrs],
    })


@pytest.mark.parametrize(("is_demo", "limit"), [(False, "MAX_STOCK_ROWS"), (True, "MAX_DEMO_STOCK_ROWS")])
def test_products_times_branches_is_limited_on_every_way_in(login_as, db_session, monkeypatch, is_demo, limit):
    """Batas barang saja tidak cukup: 10.000 barang di 50 cabang adalah 500.000 baris."""
    monkeypatch.setattr(inv_service, limit, 3)
    _set_demo(db_session, is_demo)
    add_branch(db_session, 1, name="Rawamangun")
    add_branch(db_session, 2, name="Pulogadung")
    owner = login_as("owner")
    first = _goods(owner, "B-1", 1, 2)
    assert (first.status_code, _goods(owner, "B-2", 1).status_code) == (201, 201)

    more = [{"store_nbr": 2, "quantity": 1}]
    product_id = db_session.query(Product.id).filter_by(sku="B-2").scalar()
    for refused in (
        _goods(owner, "B-3", 1),
        owner.put(f"/inventory/products/{product_id}", json={"initial_stocks": more}),
        _send(owner, _file(_row("B-4", **{"Stok Rawamangun": 1})), save=True),
    ):
        assert _refusal(refused) == (409, "BARANG_TERLALU_BANYAK")

    assert _goods(owner, "B-3").status_code == 201, "tanpa stok awal tidak menambah baris"
    assert owner.delete(f"/inventory/products/{first.json()['id']}").status_code == 200
    assert _goods(owner, "B-5", 1, 2).status_code == 201, "stok barang yang dihapus tidak dihitung"


@pytest.mark.parametrize(("is_demo", "limit"), [(False, "MAX_BRANCHES"), (True, "MAX_DEMO_BRANCHES")])
def test_the_number_of_branches_is_limited_also_when_one_opens_again(
    login_as, db_session, monkeypatch, is_demo, limit
):
    monkeypatch.setattr(branch_service, limit, 1)
    _set_demo(db_session, is_demo)
    add_branch(db_session, 1)
    owner = login_as("owner")
    new = {"store_nbr": 2, "branch_code": "DUA", "name": "Dua", "address": "Jalan Dua"}

    assert _refusal(owner.post("/branches", json=new)) == (409, "TOO_MANY_BRANCHES")

    old = str(db_session.query(Branch.id).filter_by(store_nbr=1).scalar())
    assert owner.delete(f"/branches/{old}").status_code == 200
    assert owner.post("/branches", json=new).status_code == 201
    assert _refusal(owner.patch(f"/branches/{old}", json={"is_active": True})) == (409, "TOO_MANY_BRANCHES")
    assert owner.patch(f"/branches/{old}", json={"name": "Lama"}).status_code == 200, "isinya tetap bisa diubah"


def test_a_branch_that_opens_again_brings_its_stock_back(login_as, db_session, monkeypatch):
    for store_nbr in (1, 2):
        add_branch(db_session, store_nbr, name=f"Cabang {store_nbr}")
    owner = login_as("owner")
    assert _goods(owner, "B-1", 1, 2).status_code == 201
    old = str(db_session.query(Branch.id).filter_by(store_nbr=2).scalar())
    assert owner.delete(f"/branches/{old}").status_code == 200

    monkeypatch.setattr(inv_service, "MAX_STOCK_ROWS", 1)
    assert _refusal(owner.patch(f"/branches/{old}", json={"is_active": True})) == (409, "TOO_MANY_STOCK_ROWS")
    monkeypatch.setattr(inv_service, "MAX_STOCK_ROWS", 2)
    assert owner.patch(f"/branches/{old}", json={"is_active": True}).status_code == 200


def test_restock_details_are_only_read_for_the_rows_that_are_sent(login_as, db_session, monkeypatch):
    """Satu barang di 50 cabang tidak boleh membawa 50 baris teks kalau yang dikirim hanya satu."""
    for store_nbr in (1, 2, 3):
        add_branch(db_session, store_nbr, name=f"Cabang {store_nbr}")
    product = _product("A-1")
    db_session.add(product)
    db_session.flush()
    for store_nbr, stock in ((1, 0), (2, 500), (3, 500)):
        db_session.add(Inventory(product_id=product.id, store_nbr=store_nbr, current_stock=stock, min_stock=10))
    db_session.commit()
    read = []
    details = inv_repo.list_stock_to_restock
    monkeypatch.setattr(inv_repo, "list_stock_to_restock", lambda *args: read.append(details(*args)) or read[-1])
    owner = login_as("owner")

    items = owner.get("/restock").json()["items"]
    assert [(item["store_nbr"], [other["name"] for other in item["other_branches"]]) for item in items] == [
        (1, ["Cabang 2", "Cabang 3"]),
    ]
    lines = [{"product_id": str(product.id), "store_nbr": 1, "quantity": 5}]
    assert owner.post("/restock/shopping-list", json={"items": lines}).status_code == 200

    assert [len(rows) for rows in read] == [1, 1]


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


@pytest.mark.parametrize(
    "path", ["/queue", "/transactions/", "/promos", "/promos/active?store_nbr=1", "/restock", "/services"]
)
def test_big_lists_have_a_limit_per_account(login_as, db_session, path):
    add_branch(db_session, 1)
    owner = login_as("owner")
    limiter.reset()

    statuses = {owner.get(path).status_code for _ in range(60)}

    assert statuses == {200}
    assert owner.get(path).status_code == 429


# ---- Hasil hitung ----

@pytest.mark.parametrize(("is_demo", "limit"), [(False, "MAX_COUNTED_PER_DAY"), (True, "MAX_DEMO_COUNTED_PER_DAY")])
def test_counted_items_are_limited_per_account_and_day(login_as, db_session, monkeypatch, is_demo, limit):
    """Hasil hitung tidak pernah dihapus, dan yang cocok pun dicatat."""
    monkeypatch.setattr(inv_service, limit, 3)
    _set_demo(db_session, is_demo)
    add_branch(db_session, 1)
    products = [_product("A-1"), _product("A-2")]
    db_session.add_all(products)
    db_session.flush()
    db_session.add_all(Inventory(product_id=product.id, store_nbr=1, current_stock=5) for product in products)
    db_session.commit()

    def count(client):
        return client.post("/inventory/stock/count", json={"store_nbr": 1, "client_id": str(uuid4()), "items": [
            {"product_id": str(product.id), "quantity": 5, "version": 1} for product in products
        ]})

    owner = login_as("owner")
    assert count(owner).status_code == 201
    assert _refusal(count(owner)) == (409, "OPNAME_HARI_INI_PENUH")

    yesterday = clock.now_wib().astimezone(timezone.utc) - timedelta(days=1)
    db_session.query(StockMovement).update({"created_at": yesterday})
    db_session.commit()
    assert count(owner).status_code == 201
    assert count(login_as("admin")).status_code == 201, "batasnya per akun"


@pytest.mark.parametrize(("path", "limit"), [
    ("/inventory/stock/count", 10), ("/inventory/stock/movement", 60), ("/inventory/stock/transfer", 60),
])
def test_stock_records_have_a_limit_per_minute(login_as, path, limit):
    owner = login_as("owner")

    statuses = [owner.post(path, json={
        "store_nbr": 1, "from_store": 1, "to_store": 2, "product_id": str(uuid4()), "client_id": str(uuid4()),
        "movement_type": "IN", "quantity": 1, "reason": "uji",
        "items": [{"product_id": str(uuid4()), "quantity": 1, "version": 1}],
    }).status_code for _ in range(limit + 1)]

    assert 429 not in statuses[:-1]
    assert statuses[-1] == 429
