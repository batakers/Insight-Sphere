"""Transfer stok antar cabang (SPEC 4.6, T3-04): satu kiriman, satu catatan OUT dan satu IN."""
import uuid

import pytest

from domains.inventory.models import StockMovement
from tests.domains.test_stock_movements import LIST_URL, RECORD_URL, _body, _inventory, _product, _stock
from tests.factories import add_branch

TRANSFER_URL = "/inventory/stock/transfer"
OPTIONS_URL = "/inventory/stock/transfer/destinations"


@pytest.fixture
def paper(db_session):
    """Kertas: 66 di Rawamangun (1), 2 di Kelapa Gading (2). Bekasi (3) belum menjualnya."""
    for number, name in [(1, "Rawamangun"), (2, "Kelapa Gading"), (3, "Bekasi")]:
        add_branch(db_session, number, name=name)
    product = _product(db_session)
    _stock(db_session, product, 1, 66)
    _stock(db_session, product, 2, 2)
    return product


def _transfer(product, quantity=30, from_store=1, to_store=2, reason="Untuk stok kritis", **extra):
    return {
        "product_id": str(product.id), "from_store": from_store, "to_store": to_store,
        "quantity": quantity, "reason": reason, **extra,
    }


def _levels(db, product):
    return [(row.current_stock, row.version) for row in (_inventory(db, product, 1), _inventory(db, product, 2))]


def _read(client, **params):
    response = client.get(LIST_URL, params=params)
    assert response.status_code == 200, response.text
    return response.json()


def test_a_transfer_moves_the_stock_and_records_both_branches(login_as, db_session, paper):
    response = login_as("owner").post(TRANSFER_URL, json=_transfer(paper))

    assert response.status_code == 201, response.text
    body = response.json()
    assert (body["movement_type"], body["quantity"], body["stock_after"]) == ("TRANSFER", -30, 36)
    assert (body["branch_name"], body["other_branch_name"], body["other_stock_after"]) == (
        "Rawamangun", "Kelapa Gading", 32,
    )
    assert _levels(db_session, paper) == [(36, 2), (32, 2)]
    out, into = db_session.query(StockMovement).order_by(StockMovement.quantity).all()
    assert (out.movement_type, out.quantity, out.stock_after) == ("OUT", -30, 36)
    assert (into.movement_type, into.quantity, into.stock_after) == ("IN", 30, 32)
    assert out.reference_id == into.reference_id is not None
    assert {out.reason, into.reason} == {"Untuk stok kritis"}
    # Bukan barang masuk dari pemasok.
    assert _inventory(db_session, paper, 2).last_restock_date is None


def test_more_than_the_stock_or_to_the_same_branch_changes_nothing(login_as, db_session, paper):
    client = login_as("owner")

    too_many = client.post(TRANSFER_URL, json=_transfer(paper, 67))
    assert (too_many.status_code, too_many.json()["detail"]["code"]) == (409, "STOK_TIDAK_CUKUP")
    assert too_many.json()["detail"]["available"] == 66
    for change in ({"to_store": 1}, {"quantity": 0}, {"reason": " "}):
        assert client.post(TRANSFER_URL, json=_transfer(paper, **change)).status_code == 422
    assert _levels(db_session, paper) == [(66, 1), (2, 1)]
    assert db_session.query(StockMovement).count() == 0


@pytest.mark.parametrize("closed", ["not_sold", "closed_branch"])
def test_the_destination_must_be_open_and_sell_the_item(login_as, db_session, paper, closed):
    client = login_as("owner")
    if closed == "closed_branch":
        add_branch(db_session, 2).is_active = False
        db_session.commit()

    response = client.post(TRANSFER_URL, json=_transfer(paper, to_store=3 if closed == "not_sold" else 2))

    assert (response.status_code, response.json()["detail"]["code"]) == (404, "STOK_TIDAK_DITEMUKAN")
    assert _inventory(db_session, paper, 1).current_stock == 66


def test_sending_the_same_transfer_again_counts_once(login_as, db_session, paper):
    client = login_as("owner")
    body = _transfer(paper, client_id=str(uuid.uuid4()))

    first, again = client.post(TRANSFER_URL, json=body), client.post(TRANSFER_URL, json=body)

    assert (first.status_code, again.status_code) == (201, 201), again.text
    assert first.json() == again.json()
    assert _levels(db_session, paper) == [(36, 2), (32, 2)]
    other = client.post(TRANSFER_URL, json={**body, "quantity": 31})
    assert (other.status_code, other.json()["detail"]["code"]) == (409, "CATATAN_SUDAH_DIPAKAI")
    turned = client.post(TRANSFER_URL, json={**body, "from_store": 2, "to_store": 1})
    assert turned.status_code == 409


def test_a_stock_manager_sends_only_from_the_own_branch(login_as, db_session, paper):
    client = login_as("inventory_manager", 1)

    assert client.post(TRANSFER_URL, json=_transfer(paper, from_store=2, to_store=1, quantity=1)).status_code == 403
    assert client.post(TRANSFER_URL, json=_transfer(paper)).status_code == 201
    assert login_as("cashier", 1).post(TRANSFER_URL, json=_transfer(paper)).status_code == 403


def test_destinations_show_only_the_stock_of_that_item(login_as, db_session, paper):
    other = _product(db_session, "Lem")
    _stock(db_session, other, 2, 9)
    client = login_as("inventory_manager", 1)

    response = client.get(OPTIONS_URL, params={"product_id": str(paper.id), "from_store": 1})

    assert response.json() == [{"store_nbr": 2, "name": "Kelapa Gading", "current_stock": 2}]
    # Stok cabang lain hanya untuk barang yang bisa dikirim dari cabangnya sendiri.
    assert client.get(OPTIONS_URL, params={"product_id": str(other.id), "from_store": 1}).status_code == 404
    assert client.get(OPTIONS_URL, params={"product_id": str(paper.id), "from_store": 2}).status_code == 403
    assert login_as("cashier", 1).get(
        OPTIONS_URL, params={"product_id": str(paper.id), "from_store": 1}
    ).status_code == 403


def test_the_list_shows_one_row_per_transfer(login_as, db_session, paper):
    client = login_as("owner")
    client.post(TRANSFER_URL, json=_transfer(paper))
    client.post(RECORD_URL, json=_body(paper, "IN", 5))

    result = _read(client, source="staff")

    assert [(row["movement_type"], row["quantity"], row["branch_name"], row["other_branch_name"],
             row["other_stock_after"]) for row in result["items"]] == [
        ("IN", 5, "Rawamangun", None, None),
        ("TRANSFER", -30, "Rawamangun", "Kelapa Gading", 32),
    ]
    assert result["total"] == 2
    # Barang masuk dari pemasok tidak tercampur dengan kiriman antar cabang.
    assert {row["movement_type"]: (row["count"], row["value"]) for row in result["summary"]} == {
        "IN": (1, 200_000.0), "TRANSFER": (1, 1_200_000.0),
    }
    assert _read(client, movement_type="TRANSFER")["total"] == 1
    assert [row["quantity"] for row in _read(client, movement_type="IN")["items"]] == [5]
    assert _read(client, source="cashier")["total"] == 0


def test_each_branch_sees_its_own_half(login_as, db_session, paper):
    client = login_as("owner")
    client.post(TRANSFER_URL, json=_transfer(paper))

    sent = _read(client, store_nbr=1)["items"]
    received = _read(client, store_nbr=2)["items"]
    assert [(row["quantity"], row["stock_after"], row["other_branch_name"]) for row in sent] == [
        (-30, 36, "Kelapa Gading")
    ]
    assert [(row["quantity"], row["stock_after"], row["other_branch_name"]) for row in received] == [
        (30, 32, "Rawamangun")
    ]
    # Penerima tidak melihat sisa stok pengirim.
    mine = _read(login_as("inventory_manager", 2))["items"][0]
    assert (mine["quantity"], mine["other_branch_name"], mine["other_stock_after"]) == (30, "Rawamangun", None)
