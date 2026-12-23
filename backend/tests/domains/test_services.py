"""Layanan: produk tanpa stok dengan harga bertingkat, bisa dimatikan per cabang (SPEC 4.8, T4-01)."""
import uuid

import pytest

from domains.inventory.models import Inventory, Product
from tests.factories import add_branch

URL = "/services"


@pytest.fixture
def branches(db_session):
    add_branch(db_session, 1, name="Rawamangun")
    add_branch(db_session, 2, name="Pulogadung")
    db_session.commit()


def _body(**values):
    return {
        "sku": "FC-A4-BW", "name": "Fotokopi A4 hitam-putih", "category": "Fotokopi", "unit": "lembar",
        "price": 300, "cost_price": 120, "needs_waiting": False, "work_minutes": None,
        "tiers": [{"min_quantity": 100, "price": 250}, {"min_quantity": 500, "price": 200}],
        **values,
    }


def _create(client, **values):
    response = client.post(URL, json=_body(**values))
    assert response.status_code == 201, response.text
    return response.json()


def test_a_service_is_a_product_without_stock(login_as, db_session, branches):
    saved = _create(login_as("owner"), tiers=[{"min_quantity": 500, "price": 200}, {"min_quantity": 100, "price": 250}])

    assert saved["tiers"] == [{"min_quantity": 100, "price": 250}, {"min_quantity": 500, "price": 200}]
    assert (saved["price"], saved["cost_price"], saved["unit"], saved["off_branches"]) == (300, 120, "lembar", [])
    product = db_session.query(Product).one()
    assert (product.is_service, product.base_price) == (True, 300)
    assert db_session.query(Inventory).count() == 0


def test_services_stay_out_of_every_list_of_goods(login_as, db_session, branches):
    client = login_as("owner")
    service = _create(client, category="Kertas")

    assert client.get("/inventory/products").json() == []
    assert client.get("/inventory/stock/matrix").json()["products"] == []
    assert client.get("/inventory/products/filters").json() == {"families": [], "categories": []}
    # Formulir barang tidak boleh mengubah harga layanan.
    assert client.put(f"/inventory/products/{service['id']}", json={"base_price": 1}).status_code == 404
    assert client.delete(f"/inventory/products/{service['id']}").status_code == 404
    # Family AI barang tidak mengikuti layanan dengan kategori yang sama.
    goods = client.post("/inventory/products", json={
        "sku": "HVS", "name": "HVS", "category": "kertas", "base_price": 1_000,
    }).json()
    assert goods["family"] == "kertas"


def test_changing_a_service_replaces_its_prices(login_as, db_session, branches):
    client = login_as("owner")
    service = _create(client)
    body = _body(name="Jilid spiral", unit="buku", price=12_000, needs_waiting=True, work_minutes=60, tiers=[])
    del body["sku"]

    changed = client.put(f"{URL}/{service['id']}", json=body)

    assert changed.status_code == 200, changed.text
    assert (changed.json()["tiers"], changed.json()["needs_waiting"], changed.json()["work_minutes"]) == ([], True, 60)
    assert client.get(URL).json() == [changed.json()]


def test_the_code_must_be_free_also_among_goods(login_as, branches):
    client = login_as("owner")
    client.post("/inventory/products", json={"sku": "FC-A4-BW", "name": "A", "category": "B", "base_price": 1})

    response = client.post(URL, json=_body(sku="fc-a4-bw"))

    assert (response.status_code, response.json()["detail"]["code"]) == (409, "SKU_SUDAH_DIPAKAI")


@pytest.mark.parametrize(
    "values",
    [
        {"tiers": [{"min_quantity": 1, "price": 250}]},
        {"tiers": [{"min_quantity": 100, "price": 250}, {"min_quantity": 100, "price": 200}]},
        {"tiers": [{"min_quantity": 100, "price": 300}]},
        {"tiers": [{"min_quantity": 100, "price": 200}, {"min_quantity": 500, "price": 250}]},
        {"tiers": [{"min_quantity": 100, "price": 0}]},
        {"price": 0}, {"name": " "}, {"category": ""}, {"unit": "x" * 21},
        {"work_minutes": 0}, {"work_minutes": 30_000},
        {"needs_waiting": True, "work_minutes": None},
    ],
)
def test_prices_that_make_no_sense_are_refused(login_as, branches, values):
    assert login_as("owner").post(URL, json=_body(**values)).status_code == 422


def test_only_admin_and_owner_set_services_and_prices(login_as, branches):
    service = _create(login_as("owner"))
    body = _body()
    del body["sku"]

    for role in ("cashier", "inventory_manager"):
        client = login_as(role, 1)
        assert client.post(URL, json=_body(sku="LAIN")).status_code == 403
        assert client.put(f"{URL}/{service['id']}", json=body).status_code == 403


def test_a_branch_switches_a_service_off_and_on(login_as, branches):
    service = _create(login_as("owner"))
    manager = login_as("inventory_manager", 1)
    switch = f"{URL}/{service['id']}/branches"

    off = manager.put(f"{switch}/1", json={"enabled": False})
    manager.put(f"{switch}/1", json={"enabled": False})  # menekan dua kali tidak apa-apa

    assert off.status_code == 200, off.text
    assert off.json()["off_branches"] == [1]
    assert manager.put(f"{switch}/2", json={"enabled": False}).status_code == 403
    admin = login_as("admin")
    admin.put(f"{switch}/2", json={"enabled": False})
    assert admin.get(URL).json()[0]["off_branches"] == [1, 2]
    assert admin.put(f"{switch}/1", json={"enabled": True}).json()["off_branches"] == [2]
    # Peran cabang hanya melihat cabangnya, dan kasir tidak bisa mengubahnya.
    assert login_as("cashier", 1).get(URL).json()[0]["off_branches"] == []
    cashier = login_as("cashier", 2)
    assert cashier.get(URL).json()[0]["off_branches"] == [2]
    assert cashier.put(f"{switch}/2", json={"enabled": True}).status_code == 403


def test_the_cashier_reads_prices_but_not_the_cost(login_as, branches):
    _create(login_as("owner"))

    service = login_as("cashier", 1).get(URL).json()[0]

    assert (service["price"], service["tiers"][0]["price"], service["cost_price"]) == (300, 250, None)


def test_unknown_services_and_branches_are_not_found(login_as, branches):
    client = login_as("owner")
    service = _create(client)
    goods = client.post("/inventory/products", json={"sku": "A", "name": "A", "category": "B", "base_price": 1}).json()
    body = _body()
    del body["sku"]

    assert client.put(f"{URL}/{uuid.uuid4()}", json=body).status_code == 404
    assert client.put(f"{URL}/{goods['id']}", json=body).status_code == 404
    assert client.put(f"{URL}/{service['id']}/branches/9", json={"enabled": False}).status_code == 404
