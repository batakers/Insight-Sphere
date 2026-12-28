"""Uang diterima, metode bayar, riwayat, dan rincian transaksi (SPEC 4.2)."""
import uuid
from datetime import date, datetime, time, timedelta, timezone

import pytest

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from core import clock
from core.database import Base
from domains.finance.models import CashSession
from domains.identity.models import User
from domains.inventory.models import Inventory, Product
from domains.sales.models import Transaction, TransactionItem
from tests.factories import add_branch

PRICE = 10_000.0
DAY = date(2026, 12, 20)


@pytest.fixture
def db_session():
    """Commit dan rollback sungguhan (menggantikan fixture conftest yang dibungkus satu transaksi luar)."""
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(bind=engine)
    with sessionmaker(autocommit=False, autoflush=False, bind=engine)() as session:
        yield session
    engine.dispose()


@pytest.fixture
def product(db_session):
    add_branch(db_session, 1)
    item = Product(sku="PEN-1", name="Pensil", category="ATK", family="ATK", base_price=PRICE, cost_price=4_000)
    db_session.add(item)
    db_session.flush()
    db_session.add(Inventory(product_id=item.id, store_nbr=1, current_stock=100, min_stock=1, reorder_point=2))
    db_session.commit()
    return item


@pytest.fixture
def cashier_client(login_as, product):
    client = login_as("cashier", 1)
    assert client.post("/finance/cash-sessions/open", json={"opening_balance": 100_000}).status_code == 201
    return client


def _sale(db_session, product, **extra):
    row = db_session.query(Inventory).filter_by(product_id=product.id).one()
    db_session.refresh(row)
    return {
        "store_nbr": 1,
        "payment_method": "CASH",
        "items": [{"product_id": str(product.id), "quantity": 1, "unit_price_at_time": PRICE,
                   "version_at_transaction": row.version}],
        **extra,
    }


# --- Uang diterima dan kembalian (T2-17) ---


def test_cash_received_and_change_are_stored(cashier_client, db_session, product):
    response = cashier_client.post("/transactions/", json=_sale(db_session, product, cash_received=50_000))

    assert response.status_code == 201, response.text
    assert response.json()["cash_received"] == 50_000
    assert response.json()["change_amount"] == 40_000
    stored = db_session.query(Transaction).one()
    assert (stored.cash_received, stored.change_amount) == (50_000, 40_000)


def test_sale_without_cash_received_is_recorded_as_unknown(cashier_client, db_session, product):
    body = cashier_client.post("/transactions/", json=_sale(db_session, product)).json()

    assert (body["cash_received"], body["change_amount"]) == (None, None)


def test_qris_never_has_cash_received(cashier_client, db_session, product):
    body = cashier_client.post(
        "/transactions/", json=_sale(db_session, product, payment_method="QRIS", cash_received=50_000)
    ).json()

    assert (body["cash_received"], body["change_amount"]) == (None, None)


def test_less_cash_than_the_server_total_is_recorded_as_short(cashier_client, db_session, product):
    """Harga naik saat kasir membayar: uang sudah berpindah, jadi penjualan dicatat dengan kurang bayarnya."""
    body = cashier_client.post("/transactions/", json=_sale(db_session, product, cash_received=8_000)).json()

    assert body["change_amount"] == -2_000


def test_cash_far_above_the_total_is_rejected(cashier_client, db_session, product):
    limit = PRICE + 1_000_000
    rejected = cashier_client.post("/transactions/", json=_sale(db_session, product, cash_received=limit + 1))

    assert rejected.status_code == 400
    assert rejected.json()["detail"]["code"] == "UANG_DITERIMA_TIDAK_WAJAR"
    assert db_session.query(Transaction).count() == 0
    accepted = cashier_client.post("/transactions/", json=_sale(db_session, product, cash_received=limit))
    assert accepted.status_code == 201


def test_negative_cash_received_is_rejected(cashier_client, db_session, product):
    response = cashier_client.post("/transactions/", json=_sale(db_session, product, cash_received=-1))

    assert response.status_code == 422


# --- Metode bayar (T2-19) ---


@pytest.mark.parametrize("method", ["SPLIT", "transfer", "   "])
def test_other_payment_methods_are_rejected(cashier_client, db_session, product, method):
    response = cashier_client.post("/transactions/", json=_sale(db_session, product, payment_method=method))

    assert response.status_code == 400
    assert response.json()["detail"]["code"] == "METODE_BAYAR_TIDAK_DIKENAL"
    assert db_session.query(Transaction).count() == 0


def test_payment_method_is_stored_in_one_spelling(cashier_client, db_session, product):
    body = cashier_client.post("/transactions/", json=_sale(db_session, product, payment_method=" qris ")).json()

    assert body["payment_method"] == "QRIS"


# --- Riwayat (T2-18) ---


def _user(db_session, name, store_nbr=1):
    if store_nbr is not None:
        add_branch(db_session, store_nbr)
    user = User(username=name, email=f"{name}@test.com", full_name=name.title(), role="cashier",
                store_nbr=store_nbr, pin_hash="x")
    db_session.add(user)
    db_session.flush()
    return user


def _stored(db_session, cashier, *, store_nbr=1, day=DAY, at=time(10, 0), total=10_000.0, discount=0.0,
            method="CASH", **values):
    add_branch(db_session, store_nbr)
    row = Transaction(store_nbr=store_nbr, date=day, time=at, total_amount=total, discount_amount=discount,
                      payment_method=method, cashier_id=cashier.id if cashier else None, **values)
    db_session.add(row)
    db_session.flush()
    return row


@pytest.fixture
def a_day(db_session):
    """Empat penjualan di DAY (dua cabang, dua kasir) dan satu di hari lain."""
    ayu, bayu = _user(db_session, "ayu"), _user(db_session, "bayu", None)
    rows = {
        "first": _stored(db_session, ayu, at=time(9, 0), id=uuid.UUID("aaaa1111-0000-4000-8000-000000000001")),
        "qris": _stored(db_session, ayu, at=time(11, 0), total=20_000, method="QRIS",
                        id=uuid.UUID("bbbb2222-0000-4000-8000-000000000002")),
        "discount": _stored(db_session, bayu, store_nbr=2, at=time(10, 0), total=9_000, discount=1_000,
                            id=uuid.UUID("cccc3333-0000-4000-8000-000000000003")),
        "old_method": _stored(db_session, bayu, store_nbr=2, at=time(8, 0), total=5_000, method="SPLIT",
                              id=uuid.UUID("dddd4444-0000-4000-8000-000000000004")),
        "other_day": _stored(db_session, ayu, day=DAY - timedelta(days=1)),
    }
    db_session.commit()
    return {"ayu": ayu, "bayu": bayu, **rows}


def _history(client, **params):
    response = client.get("/transactions/history", params={"day": DAY.isoformat(), **params})
    assert response.status_code == 200, response.text
    return response.json()


def _ids(body):
    return [item["id"] for item in body["items"]]


def test_history_lists_one_day_newest_first_with_names(admin_client, a_day):
    body = _history(admin_client)

    assert _ids(body) == [str(a_day[key].id) for key in ("qris", "discount", "first", "old_method")]
    assert body["total"] == 4
    assert body["counts"] == {"all": 4, "cash": 2, "qris": 1, "discount": 1, "refund": 0}
    assert body["summary"] == {"count": 4, "branches": 2, "revenue": 44_000, "discount": 1_000, "refund": 0}
    assert (body["items"][1]["cashier_name"], body["items"][1]["branch_name"]) == ("Bayu", "Cabang 2")
    assert [cashier["name"] for cashier in body["cashiers"]] == ["Ayu", "Bayu"]
    assert body["branches"] == [{"store_nbr": 1, "name": "Cabang 1"}, {"store_nbr": 2, "name": "Cabang 2"}]


def test_history_pages_are_counted_by_the_server(admin_client, a_day):
    body = _history(admin_client, limit=2, offset=2)

    assert _ids(body) == [str(a_day["first"].id), str(a_day["old_method"].id)]
    assert body["total"] == 4


@pytest.mark.parametrize("params, keys", [
    ({"tab": "cash"}, ["discount", "first"]),
    ({"tab": "qris"}, ["qris"]),
    ({"tab": "discount"}, ["discount"]),
    ({"query": "#BB22"}, ["qris"]),
    ({"query": " cccc3333-0000-4000 "}, ["discount"]),
    ({"query": "0000"}, []),
    ({"query": "%"}, []),
])
def test_history_filters_narrow_the_list_but_not_the_day_numbers(admin_client, a_day, params, keys):
    body = _history(admin_client, **params)

    assert _ids(body) == [str(a_day[key].id) for key in keys]
    assert body["total"] == len(keys)
    assert body["counts"]["all"] == body["summary"]["count"] == 4


def test_history_filters_by_cashier(admin_client, a_day):
    assert _history(admin_client, cashier_id=str(a_day["ayu"].id))["total"] == 2


def test_chosen_branch_and_cashier_stay_in_the_choices_on_a_day_without_them(admin_client, a_day):
    body = _history(admin_client, day="2026-12-01", store_nbr=2, cashier_id=str(a_day["ayu"].id))

    assert body["branches"] == [{"store_nbr": 2, "name": "Cabang 2"}]
    assert [cashier["name"] for cashier in body["cashiers"]] == ["Ayu"]
    assert body["summary"] == {"count": 0, "branches": 0, "revenue": 0, "discount": 0, "refund": 0}


@pytest.mark.parametrize("role", ["cashier", "inventory_manager"])
def test_other_roles_only_see_their_own_sales(login_as, db_session, a_day, role):
    client = login_as(role, 1)
    me = db_session.query(User).filter_by(username=f"{role}_1_reader").one()
    mine = _stored(db_session, me)
    db_session.commit()

    body = _history(client, cashier_id=str(a_day["ayu"].id))

    assert _ids(body) == [str(mine.id)]
    assert (body["total"], body["counts"]["all"], body["summary"]["count"]) == (1, 1, 1)
    assert [cashier["id"] for cashier in body["cashiers"]] == [str(me.id)]


def test_history_without_a_day_is_today_in_wib(admin_client, db_session, a_day):
    today = _stored(db_session, a_day["ayu"], day=clock.today_wib())
    db_session.commit()

    response = admin_client.get("/transactions/history")

    assert _ids(response.json()) == [str(today.id)]


def test_history_numbers_follow_the_chosen_branch(admin_client, a_day):
    """Pilihan cabang berlaku di semua halaman, jadi kepala halaman tidak boleh menulis angka cabang lain."""
    body = _history(admin_client, store_nbr=1)

    assert _ids(body) == [str(a_day["qris"].id), str(a_day["first"].id)]
    assert body["total"] == body["counts"]["all"] == body["summary"]["count"] == 2
    assert body["counts"]["cash"] == body["counts"]["qris"] == 1
    assert body["summary"]["branches"] == 1
    assert body["summary"]["revenue"] == sum(item["total_amount"] for item in body["items"])
    assert [branch["store_nbr"] for branch in body["branches"]] == [1, 2], "cabang lain tetap bisa dipilih"

    cash = _history(admin_client, store_nbr=1, tab="cash")
    assert _ids(cash) == [str(a_day["first"].id)]
    assert cash["counts"]["all"] == 2


def test_history_of_one_shift_covers_all_its_days(admin_client, db_session, a_day):
    shift = CashSession(cashier_id=a_day["ayu"].id, store_nbr=1, opening_balance=0,
                        start_time=datetime.now(timezone.utc), status="open")
    db_session.add(shift)
    db_session.flush()
    for key in ("first", "other_day"):
        a_day[key].cash_session_id = shift.id
    db_session.commit()

    body = admin_client.get("/transactions/history", params={"cash_session_id": str(shift.id)}).json()

    assert _ids(body) == [str(a_day["first"].id), str(a_day["other_day"].id)]
    assert body["counts"]["all"] == 2


def test_history_needs_a_login(client):
    assert client.get("/transactions/history").status_code == 401


# --- Rincian (T2-16) ---


@pytest.fixture
def detailed(db_session, product, a_day):
    sale = a_day["discount"]
    sale.cash_received = 10_000
    db_session.add(TransactionItem(
        transaction_id=sale.id, product_id=product.id, quantity=1, unit_price_at_time=10_000,
        discount_pct=10, discount_amount=1_000, subtotal=9_000,
    ))
    product.deleted_at = datetime.now(timezone.utc)
    db_session.commit()
    return sale


def test_detail_names_the_items_even_when_the_product_was_removed(admin_client, detailed):
    response = admin_client.get(f"/transactions/{detailed.id}")

    assert response.status_code == 200, response.text
    body = response.json()
    assert (body["cashier_name"], body["branch_name"]) == ("Bayu", "Cabang 2")
    assert (body["subtotal_amount"], body["discount_amount"], body["total_amount"]) == (10_000, 1_000, 9_000)
    assert (body["cash_received"], body["change_amount"]) == (10_000, 1_000)
    (item,) = body["items"]
    assert (item["product_name"], item["sku"], item["quantity"]) == ("Pensil", "PEN-1", 1)
    assert (item["unit_price_at_time"], item["discount_amount"], item["subtotal"]) == (10_000, 1_000, 9_000)
    assert "cost_price" not in item


def test_detail_of_an_unknown_sale_is_404(admin_client):
    response = admin_client.get(f"/transactions/{uuid.uuid4()}")

    assert response.status_code == 404
    assert response.json()["detail"]["code"] == "TRANSAKSI_TIDAK_DITEMUKAN"


@pytest.mark.parametrize("role", ["cashier", "inventory_manager"])
def test_detail_of_someone_elses_sale_is_refused(login_as, a_day, role):
    client = login_as(role, 1)

    response = client.get(f"/transactions/{a_day['first'].id}")

    assert response.status_code == 403
    assert response.json()["detail"]["code"] == "AKSES_TRANSAKSI_DITOLAK"


def test_cashier_opens_their_own_sale(cashier_client, db_session, product):
    sold = cashier_client.post("/transactions/", json=_sale(db_session, product, cash_received=20_000)).json()

    body = cashier_client.get(f"/transactions/{sold['id']}").json()

    assert body["items"][0]["product_name"] == "Pensil"
    assert body["change_amount"] == 10_000


@pytest.mark.parametrize("role, listed", [("cashier", []), ("inventory_manager", []), ("owner", [1, 2, 3])])
def test_only_the_owner_reads_the_name_of_any_chosen_branch(login_as, db_session, a_day, role, listed):
    """Cabang yang dipilih di saringan ikut terdaftar walau belum berjualan, tetapi tidak untuk pegawai toko."""
    add_branch(db_session, 3)

    body = _history(login_as(role, None if role == "owner" else 1), store_nbr=3)

    assert [branch["store_nbr"] for branch in body["branches"]] == listed
