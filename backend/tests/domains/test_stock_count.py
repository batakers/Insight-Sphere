"""Stock opname dengan lembar hitung (SPEC 4.6, T3-03).

Satu lembar berisi banyak barang satu cabang. Setiap baris membawa `version` stok saat
lembar dibuka; barang yang stoknya sudah berubah tidak ditimpa, tetapi diminta hitung ulang.
"""
import uuid

import pytest

from domains.identity.models import User
from domains.inventory.models import Inventory, Product, StockMovement
from tests.factories import add_branch

COUNT_URL = "/inventory/stock/count"
MATRIX_URL = "/inventory/stock/matrix"


def _stocked(db, name, current, *, store_nbr=1, version=1):
    product = Product(
        sku=f"SKU-{uuid.uuid4().hex[:8]}",
        name=name,
        family="SCHOOL AND OFFICE SUPPLIES",
        category="Kertas",
        base_price=10_000.0,
    )
    db.add(product)
    db.flush()
    db.add(Inventory(product_id=product.id, store_nbr=store_nbr, current_stock=current, version=version))
    db.commit()
    return product


@pytest.fixture
def shelf(db_session):
    """Tiga barang di cabang 1: kertas 5, pulpen 40, map 12."""
    add_branch(db_session, 1, name="Rawamangun")
    return [_stocked(db_session, "Kertas", 5), _stocked(db_session, "Pulpen", 40), _stocked(db_session, "Map", 12)]


def _line(product, quantity, version=1):
    return {"product_id": str(product.id), "quantity": quantity, "version": version}


def _body(*items, store_nbr=1, **extra):
    return {"client_id": str(uuid.uuid4()), "store_nbr": store_nbr, "items": list(items), **extra}


def _row(db, product):
    db.expire_all()
    return db.query(Inventory).filter_by(product_id=product.id).one()


def _records(db, product):
    return db.query(StockMovement).join(Inventory).filter(Inventory.product_id == product.id).all()


def test_the_sheet_sets_the_counted_stock_and_records_every_counted_item(login_as, db_session, shelf):
    client = login_as("inventory_manager", 1)
    recorder = db_session.query(User).filter_by(role="inventory_manager").one()
    paper, pen, folder = shelf

    response = client.post(COUNT_URL, json=_body(_line(paper, 2), _line(pen, 40), note="Hitung rak A1"))

    assert response.status_code == 201, response.text
    assert response.json() == {"saved": 2, "changed": []}
    assert (_row(db_session, paper).current_stock, _row(db_session, paper).version) == (2, 2)
    saved = _records(db_session, paper)[0]
    assert (saved.movement_type, saved.quantity, saved.stock_after, saved.source) == ("ADJUSTMENT", -3, 2, "staff")
    assert (saved.reason, saved.performed_by) == ("Hitung rak A1", recorder.id)
    # Cocok: tercatat sudah dihitung, tetapi stok dan versinya tetap, jadi keranjang kasir tidak terganggu.
    assert (_row(db_session, pen).current_stock, _row(db_session, pen).version) == (40, 1)
    assert [(record.quantity, record.stock_after) for record in _records(db_session, pen)] == [(0, 40)]
    assert _records(db_session, folder) == [], "barang yang tidak diisi tidak berubah"


def test_without_a_note_the_record_still_says_what_it_is(login_as, db_session, shelf):
    client = login_as("owner")

    assert client.post(COUNT_URL, json=_body(_line(shelf[0], 2), note="   ")).status_code == 201

    assert _records(db_session, shelf[0])[0].reason == "Hitung stok"


def test_items_that_changed_meanwhile_are_not_saved_and_come_back_for_a_recount(login_as, db_session, shelf):
    client = login_as("owner")
    paper, pen, _ = shelf
    row = _row(db_session, paper)
    row.current_stock, row.version = 4, 2
    db_session.commit()

    response = client.post(COUNT_URL, json=_body(_line(paper, 5), _line(pen, 38)))

    assert response.status_code == 201, response.text
    assert response.json() == {
        "saved": 1,
        "changed": [{"product_id": str(paper.id), "current_stock": 4, "version": 2}],
    }
    assert _row(db_session, paper).current_stock == 4
    assert _records(db_session, paper) == []
    assert _row(db_session, pen).current_stock == 38

    again = client.post(COUNT_URL, json=_body(_line(paper, 4, version=2)))
    assert again.json() == {"saved": 1, "changed": []}


def test_sending_the_same_sheet_again_counts_once(login_as, db_session, shelf):
    client = login_as("owner")
    paper, pen, _ = shelf
    body = _body(_line(paper, 2), _line(pen, 40))

    first = client.post(COUNT_URL, json=body)
    second = client.post(COUNT_URL, json=body)

    assert first.json() == second.json() == {"saved": 2, "changed": []}
    assert _row(db_session, paper).version == 2
    assert len(_records(db_session, paper)) == len(_records(db_session, pen)) == 1


def test_a_changed_amount_under_an_old_id_must_be_counted_again(login_as, db_session, shelf):
    """Jawaban pertama hilang, lalu jumlahnya diubah: catatan lama tidak boleh dianggap jumlah yang baru."""
    client = login_as("owner")
    paper = shelf[0]
    body = _body(_line(paper, 2))
    client.post(COUNT_URL, json=body)

    response = client.post(COUNT_URL, json={**body, "items": [_line(paper, 3)]})

    assert response.json() == {
        "saved": 0,
        "changed": [{"product_id": str(paper.id), "current_stock": 2, "version": 2}],
    }
    assert _row(db_session, paper).current_stock == 2


def test_an_item_deactivated_while_counting_does_not_block_the_sheet(login_as, db_session, shelf):
    client = login_as("owner")
    paper = shelf[0]
    paper.is_active = False
    db_session.commit()

    assert client.post(COUNT_URL, json=_body(_line(paper, 2))).json() == {"saved": 1, "changed": []}


def test_an_item_without_stock_at_the_branch_saves_nothing(login_as, db_session, shelf):
    client = login_as("owner")
    add_branch(db_session, 2, name="Kelapa Gading")
    elsewhere = _stocked(db_session, "Lem", 9, store_nbr=2)

    response = client.post(COUNT_URL, json=_body(_line(shelf[0], 2), _line(elsewhere, 1)))

    assert response.status_code == 404
    assert response.json()["detail"]["code"] == "STOK_TIDAK_DITEMUKAN"
    assert _row(db_session, shelf[0]).current_stock == 5


def test_a_closed_branch_cannot_be_counted(login_as, db_session, shelf):
    client = login_as("owner")
    add_branch(db_session, 3, name="Tutup", is_active=False)
    left_over = _stocked(db_session, "Lem", 9, store_nbr=3)

    response = client.post(COUNT_URL, json=_body(_line(left_over, 1), store_nbr=3))

    assert response.status_code == 404
    assert response.json()["detail"]["code"] == "CABANG_TIDAK_DITEMUKAN"


@pytest.mark.parametrize(
    "items",
    [
        [],
        [{"quantity": -1}],
        [{"quantity": 1_000_001}],
        [{"quantity": 1.5}],
        [{"quantity": 1}, {"quantity": 2}],
    ],
    ids=["empty", "negative", "too_large", "half", "same_item_twice"],
)
def test_bad_sheets_are_refused(login_as, db_session, shelf, items):
    client = login_as("owner")
    lines = [{**_line(shelf[0], 0), **item} for item in items]

    assert client.post(COUNT_URL, json=_body(*lines)).status_code == 422
    assert _records(db_session, shelf[0]) == []


def test_only_stock_roles_count_and_only_in_their_branch(login_as, db_session, shelf):
    add_branch(db_session, 2, name="Kelapa Gading")
    body = _body(_line(shelf[0], 2))

    assert login_as("cashier", 1).post(COUNT_URL, json=body).status_code == 403
    assert login_as("inventory_manager", 2).post(COUNT_URL, json=body).status_code == 403
    assert _row(db_session, shelf[0]).current_stock == 5


def test_the_matrix_carries_the_version_the_sheet_sends_back(login_as, db_session, shelf):
    _stocked(db_session, "Lem", 9, version=7)

    products = login_as("owner").get(MATRIX_URL).json()["products"]

    assert {product["name"]: product["stocks"][0]["version"] for product in products} == {
        "Kertas": 1, "Pulpen": 1, "Map": 1, "Lem": 7,
    }
