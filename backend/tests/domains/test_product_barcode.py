"""Barcode kemasan (SPEC 4.6, T3-08): opsional, satu per barang, dan tidak boleh kembar."""
import pytest

from domains.inventory.models import Product
from tests.domains.test_products import URL, _body, _start, branches  # noqa: F401  (fixture)

PAPER = "8991234567890"


def _new(client, sku, **values):
    return client.post(URL, json=_body(sku=sku, name=f"Barang {sku}", **values))


def test_barcode_is_saved_and_reaches_the_cashier_and_the_stock_table(login_as, branches):  # noqa: F811
    client = login_as("owner")

    created = _new(client, "A", barcode=f"  {PAPER} ", initial_stocks=[_start(1, 5)])

    assert created.status_code == 201, created.text
    assert created.json()["barcode"] == PAPER
    assert client.get("/inventory/stock/matrix").json()["products"][0]["barcode"] == PAPER
    stock = login_as("cashier", 1).get("/inventory/stock", params={"store_nbr": 1}).json()
    assert stock[0]["product_barcode"] == PAPER


def test_barcode_is_optional_for_many_products(login_as, db_session, branches):  # noqa: F811
    client = login_as("owner")

    assert [_new(client, sku).status_code for sku in ("A", "B")] == [201, 201]
    assert {row.barcode for row in db_session.query(Product)} == {None}


def test_a_barcode_in_use_is_refused_and_names_the_product(login_as, db_session, branches):  # noqa: F811
    client = login_as("owner")
    _new(client, "A", barcode="ABC-123")
    other = _new(client, "B").json()

    created = _new(client, "C", barcode="abc-123")
    changed = client.put(f"{URL}/{other['id']}", json={"barcode": "ABC-123"})

    for response in (created, changed):
        assert response.status_code == 409, response.text
        assert response.json()["detail"]["code"] == "BARCODE_SUDAH_DIPAKAI"
        assert response.json()["detail"]["product_name"] == "Barang A"
    assert db_session.query(Product).count() == 2


def test_barcode_can_be_changed_kept_and_cleared(login_as, branches):  # noqa: F811
    client = login_as("owner")
    product = _new(client, "A", barcode=PAPER).json()
    url = f"{URL}/{product['id']}"

    assert client.put(url, json={"barcode": PAPER, "name": "Nama baru"}).json()["barcode"] == PAPER
    assert client.put(url, json={"name": "Nama lain"}).json()["barcode"] == PAPER
    assert client.put(url, json={"barcode": None}).json()["barcode"] is None


def test_a_deleted_product_gives_its_barcode_back(login_as, branches):  # noqa: F811
    client = login_as("owner")
    product = _new(client, "A", barcode=PAPER).json()
    client.delete(f"{URL}/{product['id']}")

    assert _new(client, "B", barcode=PAPER).status_code == 201


@pytest.mark.parametrize("barcode", ["", "   ", "899 123", "9" * 51])
def test_wrong_barcodes_are_refused(login_as, branches, barcode):  # noqa: F811
    assert _new(login_as("owner"), "A", barcode=barcode).status_code == 422


def test_the_cashier_receives_every_active_item_in_pages(login_as, db_session, branches):  # noqa: F811
    """Tanpa urutan tetap, halaman kedua bisa mengulang atau melewatkan barang; barang terhapus tidak ikut."""
    client = login_as("owner")
    for number in range(7):
        _new(client, f"S{number}", initial_stocks=[_start(1, 1)])
    gone = _new(client, "GONE", initial_stocks=[_start(1, 1)]).json()
    client.delete(f"{URL}/{gone['id']}")
    cashier = login_as("cashier", 1)

    pages = [cashier.get("/inventory/stock", params={"skip": skip, "limit": 3}).json() for skip in (0, 3, 6)]

    assert [row["product_sku"] for page in pages for row in page] == [f"S{number}" for number in range(7)]
