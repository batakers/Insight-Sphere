"""Tambah dan ubah barang (SPEC 4.6, T2-06, T2-07, T2-09)."""
import uuid

import pytest

from domains.inventory.models import Inventory, Product, StockMovement
from tests.factories import add_branch

URL = "/inventory/products"


@pytest.fixture
def branches(db_session):
    add_branch(db_session, 1, name="Rawamangun")
    add_branch(db_session, 2, name="Pulogadung")
    db_session.commit()


def _body(**values):
    return {
        "sku": "KRT-A4-70",
        "name": "Kertas HVS A4 70 gsm",
        "category": "Kertas",
        "unit": "rim",
        "base_price": 48_000,
        "cost_price": 41_500,
        "supplier": "PT Sinar Kertas",
        **values,
    }


def _start(store_nbr, quantity, min_stock=10, reorder_point=20):
    return {"store_nbr": store_nbr, "quantity": quantity, "min_stock": min_stock, "reorder_point": reorder_point}


def _stocks(db, product_id):
    db.expire_all()
    rows = db.query(Inventory).filter_by(product_id=uuid.UUID(product_id)).order_by(Inventory.store_nbr).all()
    return [(row.store_nbr, row.current_stock, row.min_stock, row.reorder_point) for row in rows]


def _movements(db):
    return [
        (row.movement_type, row.quantity, row.stock_after, row.reason, row.source, row.performed_by is not None)
        for row in db.query(StockMovement).order_by(StockMovement.quantity).all()
    ]


# ---------------------------------------------------------------------------
# T2-06: tambah barang
# ---------------------------------------------------------------------------


def test_new_product_saves_its_first_stock_as_an_in_record(login_as, db_session, branches):
    client = login_as("owner")

    response = client.post(URL, json=_body(initial_stocks=[_start(1, 12), _start(2, 40, 5, 8)]))

    assert response.status_code == 201, response.text
    assert _stocks(db_session, response.json()["id"]) == [(1, 12, 10, 20), (2, 40, 5, 8)]
    assert _movements(db_session) == [
        ("IN", 12, 12, "Stok awal", "staff", True),
        ("IN", 40, 40, "Stok awal", "staff", True),
    ]


def test_first_stock_of_zero_makes_the_row_without_a_record(login_as, db_session, branches):
    client = login_as("owner")

    response = client.post(URL, json=_body(initial_stocks=[_start(1, 0)]))

    assert response.status_code == 201, response.text
    assert _stocks(db_session, response.json()["id"]) == [(1, 0, 10, 20)]
    assert _movements(db_session) == []


def test_cost_price_is_what_the_user_typed_and_zero_means_not_filled(login_as, branches):
    client = login_as("owner")

    assert client.post(URL, json=_body()).json()["cost_price"] == 41_500
    body = _body(sku="LAIN")
    del body["cost_price"]
    assert client.post(URL, json=body).json()["cost_price"] == 0


def test_sku_in_use_is_refused_with_a_code_and_saves_nothing(login_as, db_session, branches):
    client = login_as("owner")
    assert client.post(URL, json=_body(sku="ABC-1")).status_code == 201

    response = client.post(URL, json=_body(sku="  abc-1 ", initial_stocks=[_start(1, 5)]))

    assert response.status_code == 409, response.text
    assert response.json()["detail"]["code"] == "SKU_SUDAH_DIPAKAI"
    assert db_session.query(Product).count() == 1
    assert db_session.query(Inventory).count() == 0


@pytest.mark.parametrize("problem", ["unknown", "inactive"])
def test_a_branch_that_is_not_active_is_refused_and_saves_nothing(login_as, db_session, branches, problem):
    if problem == "inactive":
        add_branch(db_session, 3, name="Tutup", is_active=False)
        db_session.commit()
    client = login_as("owner")

    response = client.post(URL, json=_body(initial_stocks=[_start(1, 5), _start(3, 5)]))

    assert response.status_code == 404, response.text
    assert response.json()["detail"]["code"] == "CABANG_TIDAK_DITEMUKAN"
    assert db_session.query(Product).count() == 0


@pytest.mark.parametrize(
    "values",
    [
        {"initial_stocks": [_start(1, 5), _start(1, 6)]},
        {"initial_stocks": [_start(1, -1)]},
        {"initial_stocks": [_start(1, 5, min_stock=20, reorder_point=10)]},
        {"name": "   "},
        {"sku": " "},
        {"category": " "},
        {"base_price": 0},
        {"cost_price": -1},
    ],
)
def test_wrong_input_is_refused(login_as, branches, values):
    assert login_as("owner").post(URL, json=_body(**values)).status_code == 422


def test_family_for_the_ai_follows_the_category(login_as, branches):
    """Pengguna tidak mengisi family. Barang baru ikut barang lain di kategori yang sama."""
    client = login_as("owner")
    client.post(URL, json=_body(sku="A", family="SCHOOL AND OFFICE SUPPLIES"))

    same = client.post(URL, json=_body(sku="B", category="kertas")).json()
    new = client.post(URL, json=_body(sku="C", category="Tinta")).json()

    assert (same["family"], same["category"]) == ("SCHOOL AND OFFICE SUPPLIES", "Kertas")
    assert (new["family"], new["category"]) == ("Tinta", "Tinta")


# ---------------------------------------------------------------------------
# Ubah barang
# ---------------------------------------------------------------------------


def _created(client, **values):
    response = client.post(URL, json=_body(**values))
    assert response.status_code == 201, response.text
    return response.json()["id"]


def test_new_selling_price_is_the_price_at_the_till(login_as, db_session, branches):
    """`default_price` lama tidak boleh menahan harga lama di kasir."""
    client = login_as("owner")
    product_id = _created(client, default_price=1)
    product = db_session.get(Product, uuid.UUID(product_id))
    assert product.default_price is None, "tidak lagi diterima dari luar"
    product.default_price = 48_000
    db_session.commit()

    assert client.put(f"{URL}/{product_id}", json={"base_price": 50_000}).status_code == 200

    db_session.expire_all()
    assert db_session.get(Product, uuid.UUID(product_id)).pos_price == 50_000


def test_supplier_can_be_emptied_but_a_name_cannot(login_as, branches):
    client = login_as("owner")
    product_id = _created(client)

    response = client.put(f"{URL}/{product_id}", json={"supplier": None})

    assert response.status_code == 200, response.text
    assert response.json()["supplier"] is None
    assert client.put(f"{URL}/{product_id}", json={"name": " "}).status_code == 422
    assert client.put(f"{URL}/{product_id}", json={"name": None}).json()["name"] == "Kertas HVS A4 70 gsm"


def test_pack_size_can_be_set_and_emptied(login_as, branches):
    client = login_as("owner")
    product_id = _created(client, pack_size=5)

    assert client.get(f"{URL}/{product_id}").json()["pack_size"] == 5
    assert client.put(f"{URL}/{product_id}", json={"pack_size": 10}).json()["pack_size"] == 10
    assert client.put(f"{URL}/{product_id}", json={"name": "Lain"}).json()["pack_size"] == 10
    assert client.put(f"{URL}/{product_id}", json={"pack_size": None}).json()["pack_size"] is None
    assert client.put(f"{URL}/{product_id}", json={"pack_size": 0}).status_code == 422


def test_product_can_be_added_to_another_branch_later(login_as, db_session, branches):
    client = login_as("owner")
    product_id = _created(client, initial_stocks=[_start(1, 12)])

    response = client.put(f"{URL}/{product_id}", json={"initial_stocks": [_start(2, 7)]})

    assert response.status_code == 200, response.text
    assert _stocks(db_session, product_id) == [(1, 12, 10, 20), (2, 7, 10, 20)]


def test_existing_stock_is_never_replaced_from_the_product_form(login_as, db_session, branches):
    client = login_as("owner")
    product_id = _created(client, initial_stocks=[_start(1, 12)])

    response = client.put(f"{URL}/{product_id}", json={"name": "Lain", "initial_stocks": [_start(1, 99)]})

    assert response.status_code == 409, response.text
    assert response.json()["detail"]["code"] == "STOK_SUDAH_ADA"
    assert _stocks(db_session, product_id) == [(1, 12, 10, 20)]
    assert db_session.get(Product, uuid.UUID(product_id)).name == "Kertas HVS A4 70 gsm"


def test_minimum_and_reorder_point_change_at_every_branch_in_scope(login_as, db_session, branches):
    client = login_as("owner")
    product_id = _created(client, initial_stocks=[_start(1, 12), _start(2, 40)])

    response = client.put(f"{URL}/{product_id}", json={"min_stock": 6, "reorder_point": 9})
    assert response.status_code == 200, response.text
    assert _stocks(db_session, product_id) == [(1, 12, 6, 9), (2, 40, 6, 9)]

    assert client.put(f"{URL}/{product_id}", json={"min_stock": 6}).status_code == 422
    assert client.put(f"{URL}/{product_id}", json={"min_stock": 9, "reorder_point": 6}).status_code == 422


def test_unknown_product_has_a_code(login_as, branches):
    response = login_as("owner").put(f"{URL}/{uuid.uuid4()}", json={"name": "X"})

    assert response.status_code == 404
    assert response.json()["detail"]["code"] == "BARANG_TIDAK_DITEMUKAN"


# ---------------------------------------------------------------------------
# T2-07: siapa yang boleh
# ---------------------------------------------------------------------------


def test_stock_manager_adds_a_product_with_stock_at_the_own_branch_only(login_as, db_session, branches):
    client = login_as("inventory_manager", 1)

    other = client.post(URL, json=_body(initial_stocks=[_start(1, 5), _start(2, 5)]))
    assert other.status_code == 403, other.text
    assert db_session.query(Product).count() == 0

    own = client.post(URL, json=_body(initial_stocks=[_start(1, 5)]))
    assert own.status_code == 201, own.text


def test_stock_manager_changes_a_product_but_limits_only_at_the_own_branch(login_as, db_session, branches):
    product_id = _created(login_as("owner"), initial_stocks=[_start(1, 12), _start(2, 40)])
    client = login_as("inventory_manager", 1)

    response = client.put(f"{URL}/{product_id}", json={"base_price": 49_000, "min_stock": 6, "reorder_point": 9})

    assert response.status_code == 200, response.text
    assert _stocks(db_session, product_id) == [(1, 12, 6, 9), (2, 40, 10, 20)]
    assert client.put(f"{URL}/{product_id}", json={"initial_stocks": [_start(3, 1)]}).status_code == 403


def test_stock_manager_still_cannot_remove_a_product(login_as, branches):
    product_id = _created(login_as("owner"))
    client = login_as("inventory_manager", 1)

    assert client.delete(f"{URL}/{product_id}").status_code == 403
    assert client.put(f"{URL}/{product_id}", json={"is_active": False}).status_code == 403


def test_cashier_cannot_add_or_change_products(login_as, branches):
    product_id = _created(login_as("owner"))
    client = login_as("cashier", 1)

    assert client.post(URL, json=_body(sku="X")).status_code == 403
    assert client.put(f"{URL}/{product_id}", json={"name": "X"}).status_code == 403


# ---------------------------------------------------------------------------
# T2-09: harga modal dan supplier
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(("role", "store_nbr", "sees"), [("cashier", 1, False), ("inventory_manager", 1, True)])
def test_only_stock_roles_receive_cost_price_and_supplier(login_as, branches, role, store_nbr, sees):
    product_id = _created(login_as("owner"))
    client = login_as(role, store_nbr)

    for row in (client.get(URL).json()[0], client.get(f"{URL}/{product_id}").json()):
        assert row["base_price"] == 48_000
        assert (row["cost_price"], row["supplier"]) == ((41_500, "PT Sinar Kertas") if sees else (None, None))
