"""Catat dan baca pergerakan stok (SPEC 4.6, T2-01 sampai T2-03).

Server yang menentukan tambah atau kurang, sisa stok, dan pencatatnya. Client hanya
mengirim barang, cabang, jenis, jumlah positif, dan catatan.
"""
import uuid
from datetime import datetime, timedelta, timezone

import pytest

from core import clock
from core.security import get_current_user_payload
from domains.identity.models import User
from domains.inventory.models import Inventory, Product, StockMovement
from main import app
from tests.factories import add_branch

RECORD_URL = "/inventory/stock/movement"
LIST_URL = "/inventory/stock/movements"


def _product(db, name="Kertas HVS A4", *, cost=40_000.0, unit="rim", **values):
    product = Product(
        sku=f"SKU-{uuid.uuid4().hex[:8]}",
        name=name,
        family="SCHOOL AND OFFICE SUPPLIES",
        category="Kertas",
        unit=unit,
        base_price=55_000.0,
        cost_price=cost,
        **values,
    )
    db.add(product)
    db.flush()
    return product


def _stock(db, product, store_nbr, current):
    row = Inventory(product_id=product.id, store_nbr=store_nbr, current_stock=current, version=1)
    db.add(row)
    db.commit()
    return row


@pytest.fixture
def paper(db_session):
    """Kertas HVS dengan 30 rim di cabang 1."""
    add_branch(db_session, 1, name="Rawamangun")
    product = _product(db_session)
    _stock(db_session, product, 1, 30)
    return product


def _body(product, movement_type="IN", quantity=5, store_nbr=1, reason="PT Sinar Kertas · SJ-2218", **extra):
    return {
        "product_id": str(product.id),
        "store_nbr": store_nbr,
        "movement_type": movement_type,
        "quantity": quantity,
        "reason": reason,
        **extra,
    }


def _inventory(db, product, store_nbr=1):
    db.expire_all()
    return db.query(Inventory).filter_by(product_id=product.id, store_nbr=store_nbr).one()


# ---------------------------------------------------------------------------
# T2-01: mencatat
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("movement_type", "quantity", "delta", "after"),
    [
        ("IN", 12, 12, 42),
        ("OUT", 4, -4, 26),
        ("WASTE", 30, -30, 0),
        ("ADJUSTMENT", 27, -3, 27),
        ("ADJUSTMENT", 0, -30, 0),
        ("ADJUSTMENT", 30, 0, 30),
    ],
)
def test_server_decides_the_sign_and_the_stock_left(
    login_as, db_session, paper, movement_type, quantity, delta, after
):
    client = login_as("owner")

    response = client.post(RECORD_URL, json=_body(paper, movement_type, quantity))

    assert response.status_code == 201, response.text
    assert (response.json()["quantity"], response.json()["stock_after"]) == (delta, after)
    row = _inventory(db_session, paper)
    assert (row.current_stock, row.version) == (after, 2)
    saved = db_session.query(StockMovement).one()
    assert (saved.inventory_id, saved.quantity, saved.stock_after, saved.source) == (row.id, delta, after, "staff")


def test_only_incoming_goods_change_the_restock_date(login_as, db_session, paper):
    client = login_as("owner")

    client.post(RECORD_URL, json=_body(paper, "OUT", 1))
    assert _inventory(db_session, paper).last_restock_date is None

    client.post(RECORD_URL, json=_body(paper, "IN", 1))
    assert _inventory(db_session, paper).last_restock_date == clock.today_wib()


def test_recorder_is_the_signed_in_account_and_not_the_one_sent(login_as, db_session, paper):
    client = login_as("inventory_manager", 1)
    recorder = db_session.query(User).filter_by(role="inventory_manager").one()

    response = client.post(RECORD_URL, json=_body(paper, performed_by=str(uuid.uuid4())))

    assert response.status_code == 201, response.text
    assert response.json()["performed_by"] == str(recorder.id)
    assert response.json()["performed_by_name"] == recorder.full_name


@pytest.mark.parametrize("movement_type", ["OUT", "WASTE"])
def test_taking_more_than_the_stock_changes_nothing(login_as, db_session, paper, movement_type):
    client = login_as("owner")

    response = client.post(RECORD_URL, json=_body(paper, movement_type, 31))

    assert response.status_code == 409, response.text
    assert response.json()["detail"]["code"] == "STOK_TIDAK_CUKUP"
    assert response.json()["detail"]["available"] == 30
    row = _inventory(db_session, paper)
    assert (row.current_stock, row.version) == (30, 1)
    assert db_session.query(StockMovement).count() == 0


@pytest.mark.parametrize(
    "change",
    [
        {"quantity": 0},
        {"quantity": -5},
        {"quantity": 1_000_001},
        {"movement_type": "ADJUSTMENT", "quantity": -1},
        {"movement_type": "TRANSFER"},
        {"reason": "   "},
        {"reason": "x" * 201},
    ],
)
def test_invalid_records_are_rejected(login_as, db_session, paper, change):
    client = login_as("owner")

    response = client.post(RECORD_URL, json={**_body(paper), **change})

    assert response.status_code == 422, response.text
    assert db_session.query(StockMovement).count() == 0


def test_note_is_saved_without_the_spaces_around_it(login_as, db_session, paper):
    login_as("owner").post(RECORD_URL, json=_body(paper, reason="  Fotokopi pagi  "))

    assert db_session.query(StockMovement).one().reason == "Fotokopi pagi"


def test_product_without_a_stock_row_at_the_branch_is_not_found(login_as, db_session, paper):
    add_branch(db_session, 2)
    db_session.commit()

    response = login_as("owner").post(RECORD_URL, json=_body(paper, store_nbr=2))

    assert response.status_code == 404, response.text
    assert response.json()["detail"]["code"] == "STOK_TIDAK_DITEMUKAN"


@pytest.mark.parametrize("closed", ["product", "branch"])
def test_inactive_product_or_branch_cannot_be_recorded(login_as, db_session, paper, closed):
    client = login_as("owner")
    if closed == "product":
        paper.is_active = False
    else:
        add_branch(db_session, 1).is_active = False
    db_session.commit()

    assert client.post(RECORD_URL, json=_body(paper)).status_code == 404
    assert db_session.query(StockMovement).count() == 0


def test_sending_the_same_record_again_counts_once(login_as, db_session, paper):
    client = login_as("owner")
    body = _body(paper, "IN", 5, client_id=str(uuid.uuid4()))

    first = client.post(RECORD_URL, json=body)
    again = client.post(RECORD_URL, json=body)

    assert (first.status_code, again.status_code) == (201, 201), again.text
    assert first.json()["id"] == again.json()["id"] == body["client_id"]
    assert _inventory(db_session, paper).current_stock == 35
    assert db_session.query(StockMovement).count() == 1


def test_same_id_for_a_different_record_is_rejected(login_as, db_session, paper):
    client = login_as("owner")
    body = _body(paper, "IN", 5, client_id=str(uuid.uuid4()))
    client.post(RECORD_URL, json=body)

    response = client.post(RECORD_URL, json={**body, "quantity": 6})

    assert response.status_code == 409, response.text
    assert response.json()["detail"]["code"] == "CATATAN_SUDAH_DIPAKAI"
    assert _inventory(db_session, paper).current_stock == 35


# ---------------------------------------------------------------------------
# T2-02: siapa yang boleh
# ---------------------------------------------------------------------------


@pytest.mark.parametrize("role", ["admin", "owner"])
def test_admin_and_owner_record_at_every_branch(login_as, paper, role):
    assert login_as(role).post(RECORD_URL, json=_body(paper)).status_code == 201


def test_inventory_manager_records_only_at_the_own_branch(login_as, db_session, paper):
    add_branch(db_session, 2)
    _stock(db_session, paper, 2, 10)
    client = login_as("inventory_manager", 2)

    assert client.post(RECORD_URL, json=_body(paper, store_nbr=2)).status_code == 201
    assert client.post(RECORD_URL, json=_body(paper, store_nbr=1)).status_code == 403
    assert _inventory(db_session, paper, 1).current_stock == 30


@pytest.mark.parametrize("role", ["cashier"])
def test_cashier_can_neither_record_nor_read(login_as, db_session, paper, role):
    client = login_as(role, 1)

    assert client.post(RECORD_URL, json=_body(paper)).status_code == 403
    assert client.get(LIST_URL).status_code == 403
    assert _inventory(db_session, paper).current_stock == 30


def test_visitors_without_login_are_rejected(client, paper):
    app.dependency_overrides.pop(get_current_user_payload, None)

    assert client.post(RECORD_URL, json=_body(paper)).status_code == 401
    assert client.get(LIST_URL).status_code == 401


# ---------------------------------------------------------------------------
# T2-03: daftar
# ---------------------------------------------------------------------------

DAY = "2026-12-18"


def _movement(db, stock, movement_type, quantity, at, *, after=None, source="staff", user=None, reason="Catatan"):
    """Catatan pada jam `at` ("HH:MM") WIB tanggal DAY, atau pada `datetime` yang diberikan."""
    if isinstance(at, str):
        at = datetime.fromisoformat(f"{DAY}T{at}:00").replace(tzinfo=clock.WIB)
    movement = StockMovement(
        inventory_id=stock.id,
        movement_type=movement_type,
        quantity=quantity,
        stock_after=after,
        reason=reason,
        source=source,
        performed_by=user.id if user else None,
        created_at=at.astimezone(timezone.utc),
    )
    db.add(movement)
    db.commit()
    return movement


@pytest.fixture
def day(db_session):
    """Satu hari dengan lima catatan staf dan satu dari kasir, ditambah catatan hari lain.

    Kertas (modal 40.000): cabang 1 masuk 10, pakai 4; cabang 2 rusak 2.
    Tinta (modal 85.000): cabang 1 pakai 1. Map (modal kosong): cabang 1 masuk 20.
    """
    add_branch(db_session, 1, name="Rawamangun")
    add_branch(db_session, 2, name="Jatinegara")
    hadi = User(username="hadi", full_name="Hadi Santoso", role="inventory_manager", store_nbr=1, pin_hash="x")
    db_session.add(hadi)
    paper = _product(db_session, "Kertas HVS A4")
    ink = _product(db_session, "Tinta Epson Hitam", cost=85_000.0, unit="botol")
    folder = _product(db_session, "Map Plastik", cost=0.0, unit="pcs")
    paper_1, paper_2 = _stock(db_session, paper, 1, 30), _stock(db_session, paper, 2, 8)
    ink_1, folder_1 = _stock(db_session, ink, 1, 5), _stock(db_session, folder, 1, 60)

    _movement(db_session, paper_1, "IN", 10, "08:00", after=40, user=hadi, reason="PT Sinar Kertas")
    _movement(db_session, paper_1, "OUT", -4, "09:30", after=36, user=hadi, reason="Fotokopi pagi")
    _movement(db_session, paper_2, "WASTE", -2, "10:15", after=8, reason="Basah")
    _movement(db_session, ink_1, "OUT", -1, "11:00", after=5, user=hadi)
    _movement(db_session, folder_1, "IN", 20, "00:00", after=60)
    _movement(db_session, paper_1, "OUT", -6, "14:00", after=30, source="cashier", user=hadi, reason="Penjualan")
    # Batas hari memakai WIB: 23.59 hari sebelumnya dan 00.00 hari berikutnya tidak ikut.
    midnight = datetime.fromisoformat(f"{DAY}T00:00:00").replace(tzinfo=clock.WIB)
    _movement(db_session, paper_1, "IN", 99, midnight - timedelta(minutes=1))
    _movement(db_session, paper_1, "IN", 98, midnight + timedelta(days=1))
    return {"paper": paper, "ink": ink, "folder": folder}


def _read(client, **params):
    response = client.get(LIST_URL, params=params)
    assert response.status_code == 200, response.text
    return response.json()


def test_list_shows_one_wib_day_with_the_newest_on_top(login_as, day):
    result = _read(login_as("owner"), day=DAY, source="staff")

    assert [(row["product_name"], row["movement_type"], row["quantity"]) for row in result["items"]] == [
        ("Tinta Epson Hitam", "OUT", -1),
        ("Kertas HVS A4", "WASTE", -2),
        ("Kertas HVS A4", "OUT", -4),
        ("Kertas HVS A4", "IN", 10),
        ("Map Plastik", "IN", 20),
    ]
    assert result["total"] == 5


def test_each_row_carries_what_the_table_shows(login_as, day):
    row = _read(login_as("owner"), day=DAY, source="staff", movement_type="IN", store_nbr=1)["items"][0]

    assert row["product_id"] == str(day["paper"].id)
    assert (row["product_sku"], row["product_unit"]) == (day["paper"].sku, "rim")
    assert (row["store_nbr"], row["branch_name"]) == (1, "Rawamangun")
    assert (row["stock_after"], row["reason"]) == (40, "PT Sinar Kertas")
    assert (row["performed_by_name"], row["source"]) == ("Hadi Santoso", "staff")


def test_counts_and_values_ignore_the_type_filter(login_as, day):
    result = _read(login_as("owner"), day=DAY, source="staff", movement_type="WASTE")

    assert (len(result["items"]), result["total"]) == (1, 1)
    summary = {row["movement_type"]: row for row in result["summary"]}
    # Nilai = jumlah × harga modal sekarang. Map belum punya harga modal, jadi tidak dihitung.
    assert summary["IN"] == {"movement_type": "IN", "count": 2, "value": 400_000.0, "without_cost": 1}
    assert summary["OUT"] == {"movement_type": "OUT", "count": 2, "value": 245_000.0, "without_cost": 0}
    assert summary["WASTE"] == {"movement_type": "WASTE", "count": 1, "value": 80_000.0, "without_cost": 0}


def test_cashier_sales_are_a_separate_source(login_as, day):
    client = login_as("owner")

    assert [row["quantity"] for row in _read(client, day=DAY, source="cashier")["items"]] == [-6]
    assert _read(client, day=DAY)["total"] == 6


def test_filters_by_branch_product_and_search(login_as, day):
    client = login_as("owner")

    assert _read(client, day=DAY, source="staff", store_nbr=2)["total"] == 1
    assert _read(client, day=DAY, source="staff", product_id=str(day["paper"].id))["total"] == 3
    assert _read(client, day=DAY, source="staff", search="tinta")["total"] == 1
    assert _read(client, day=DAY, source="staff", search=day["folder"].sku.lower())["total"] == 1
    # % dan _ dicari sebagai huruf biasa, bukan pola.
    assert _read(client, day=DAY, source="staff", search="%")["total"] == 0


def test_without_a_day_the_newest_records_of_a_product_come_first(login_as, day):
    result = _read(login_as("owner"), product_id=str(day["paper"].id), limit=2)

    assert [row["quantity"] for row in result["items"]] == [98, -6]
    assert result["total"] == 6


def test_pages_do_not_change_the_total(login_as, day):
    client = login_as("owner")
    everything = [row["id"] for row in _read(client, day=DAY)["items"]]

    page = _read(client, day=DAY, skip=2, limit=2)

    assert [row["id"] for row in page["items"]] == everything[2:4]
    assert page["total"] == 6


def test_inventory_manager_reads_only_the_own_branch(login_as, day):
    client = login_as("inventory_manager", 2)

    result = _read(client, day=DAY)

    assert [row["store_nbr"] for row in result["items"]] == [2]
    assert [row["movement_type"] for row in result["summary"]] == ["WASTE"]
    assert client.get(LIST_URL, params={"store_nbr": 1}).status_code == 403


@pytest.mark.parametrize("params", [{"day": "0001-01-01"}, {"source": "robot"}, {"movement_type": "X"}, {"limit": 501}])
def test_impossible_filters_are_rejected(login_as, params):
    assert login_as("owner").get(LIST_URL, params=params).status_code == 422
