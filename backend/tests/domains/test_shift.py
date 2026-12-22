"""Shift dan kas (SPEC 4.3): penjualan masuk shift kasirnya, hitung buta, kas kecil, dan hak akses."""
import uuid
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from core import clock
from core.database import Base
from domains.finance.models import CashSession, PettyCashTransaction
from domains.identity.models import User
from domains.inventory.models import Inventory, Product
from domains.observability.models import AuditEvent
from domains.sales.models import Transaction
from tests.factories import add_branch

PRICE = 10_000.0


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
    add_branch(db_session, 2)
    item = Product(sku="SHIFT-1", name="Pensil", category="ATK", family="ATK", base_price=PRICE, cost_price=0)
    db_session.add(item)
    db_session.flush()
    for store_nbr in (1, 2):
        db_session.add(
            Inventory(product_id=item.id, store_nbr=store_nbr, current_stock=100, min_stock=1, reorder_point=2)
        )
    db_session.commit()
    return item


def _open(client, opening=100_000, **extra):
    return client.post("/finance/cash-sessions/open", json={"opening_balance": opening, **extra})


def _opened(client, opening=100_000, **extra):
    response = _open(client, opening, **extra)
    assert response.status_code == 201, response.text
    return response.json()["id"]


def _version(db_session, product, store_nbr=1):
    row = db_session.query(Inventory).filter_by(product_id=product.id, store_nbr=store_nbr).one()
    db_session.refresh(row)
    return row.version


def _sell(client, db_session, product, *, quantity=1, method="CASH", store_nbr=1, **extra):
    return client.post("/transactions/", json={
        "store_nbr": store_nbr,
        "payment_method": method,
        "items": [{
            "product_id": str(product.id), "quantity": quantity, "unit_price_at_time": PRICE,
            "version_at_transaction": _version(db_session, product, store_nbr),
        }],
        **extra,
    })


def _petty(client, session_id, amount=5_000, kind="expense", **extra):
    return client.post("/finance/cash-sessions/petty-cash", json={
        "cash_session_id": session_id, "amount": amount, "description": "Plastik", "type": kind, **extra,
    })


def _count(client, session_id, amount):
    return client.put(f"/finance/cash-sessions/{session_id}/count", json={"actual_closing_balance": amount})


def _close(client, session_id, note=None):
    return client.put(f"/finance/cash-sessions/{session_id}/close", json={"note": note})


def _seed(db_session, store_nbr=1, *, start=None, end=None, **values):
    """Shift milik kasir baru, langsung di database."""
    add_branch(db_session, store_nbr)
    name = f"kasir_{uuid.uuid4().hex[:8]}"
    cashier = User(username=name, email=f"{name}@test.com", full_name="Kasir lain", role="cashier",
                   store_nbr=store_nbr, pin_hash="x")
    db_session.add(cashier)
    db_session.flush()
    shift = CashSession(
        cashier_id=cashier.id, store_nbr=store_nbr, opening_balance=100_000,
        start_time=start or datetime.now(timezone.utc), end_time=end, status="closed" if end else "open", **values,
    )
    db_session.add(shift)
    db_session.commit()
    return str(shift.id)


# --- Penjualan dan shift (T2-10) ---


@pytest.mark.parametrize("role,store_nbr", [("cashier", 1), ("inventory_manager", 1), ("owner", None)])
def test_nobody_sells_without_an_open_shift(login_as, db_session, product, role, store_nbr):
    response = _sell(login_as(role, store_nbr=store_nbr), db_session, product)

    assert response.status_code == 409, response.text
    assert response.json()["detail"]["code"] == "SHIFT_BELUM_DIBUKA"
    assert db_session.query(Transaction).count() == 0
    assert db_session.query(Inventory).filter_by(store_nbr=1).one().current_stock == 100


def test_a_sale_belongs_to_the_open_shift_whatever_the_browser_sends(login_as, db_session, product):
    client = login_as("cashier", store_nbr=1)
    session_id = _opened(client)

    response = _sell(client, db_session, product, cash_session_id=str(uuid.uuid4()))

    assert response.status_code == 201, response.text
    assert response.json()["cash_session_id"] == session_id


def test_selling_at_another_branch_than_the_shift_is_refused(login_as, db_session, product):
    client = login_as("owner")
    _opened(client, store_nbr=2)

    response = _sell(client, db_session, product, store_nbr=1)

    assert response.status_code == 409, response.text
    assert response.json()["detail"]["code"] == "SHIFT_CABANG_LAIN"
    assert response.json()["detail"]["store_nbr"] == 2


def test_a_resend_after_the_shift_closed_still_answers_the_recorded_sale(login_as, db_session, product):
    client = login_as("cashier", store_nbr=1)
    session_id = _opened(client)
    first = _sell(client, db_session, product, client_txn_id="kirim-ulang")
    _count(client, session_id, 110_000)
    assert _close(client, session_id).status_code == 200

    again = _sell(client, db_session, product, client_txn_id="kirim-ulang")

    assert again.status_code == 201, again.text
    assert again.json()["id"] == first.json()["id"]
    assert _sell(client, db_session, product, client_txn_id="baru").status_code == 409


def test_offline_sales_also_need_a_shift(login_as, db_session, product):
    client = login_as("cashier", store_nbr=1)
    sale = {
        "store_nbr": 1, "payment_method": "CASH", "client_txn_id": "offline-1",
        "items": [{"product_id": str(product.id), "quantity": 1, "unit_price_at_time": PRICE,
                   "version_at_transaction": 1}],
    }

    refused = client.post("/transactions/batch", json={"transactions": [sale]}).json()
    session_id = _opened(client)
    saved = client.post("/transactions/batch", json={"transactions": [sale]}).json()

    assert refused["details"][0]["error_code"] == "SHIFT_BELUM_DIBUKA"
    assert saved["synced"] == 1
    assert str(db_session.query(Transaction).one().cash_session_id) == session_id


# --- Buka shift ---


def test_one_open_shift_per_person(login_as):
    client = login_as("cashier", store_nbr=1)
    _opened(client)

    response = _open(client)

    assert response.status_code == 409
    assert response.json()["detail"]["code"] == "SHIFT_SUDAH_BUKA"


def test_current_shift_is_empty_until_opened(login_as):
    client = login_as("cashier", store_nbr=1)
    assert client.get("/finance/cash-sessions/current").json() is None

    session_id = _opened(client, 300_000)
    current = client.get("/finance/cash-sessions/current").json()

    assert current["id"] == session_id
    assert current["opening_balance"] == 300_000
    assert current["branch_name"] == "Cabang 1"
    assert current["cashier_name"] == "cashier reader"


@pytest.mark.parametrize("opening", [-1, 1_000_000_001, 100.5])
def test_opening_money_is_whole_rupiah_in_range(login_as, opening):
    assert _open(login_as("cashier", store_nbr=1), opening).status_code == 422


# --- Hitung buta dan tutup (T2-11) ---


def test_the_cashier_sees_the_expected_money_only_after_counting(login_as, db_session, product):
    client = login_as("cashier", store_nbr=1)
    session_id = _opened(client)
    _sell(client, db_session, product, quantity=3)
    _sell(client, db_session, product, quantity=2, method="QRIS")
    _petty(client, session_id, 5_000)
    _petty(client, session_id, 20_000, "income")

    hidden = ("cash_sales", "qris_sales", "petty_income", "petty_expense", "expected_closing_balance", "difference")
    for path in ("/finance/cash-sessions/current", f"/finance/cash-sessions/{session_id}"):
        before = client.get(path).json()
        assert [before[key] for key in hidden] == [None] * len(hidden), path
    listed = client.get("/finance/cash-sessions").json()["items"][0]
    assert [listed[key] for key in hidden] == [None] * len(hidden)

    counted = _count(client, session_id, 140_000)

    assert counted.status_code == 200, counted.text
    data = counted.json()
    assert data["status"] == "open"
    assert (data["cash_sales"], data["qris_sales"]) == (30_000, 20_000)
    assert (data["petty_income"], data["petty_expense"]) == (20_000, 5_000)
    assert data["expected_closing_balance"] == 145_000
    assert data["difference"] == -5_000


def test_a_difference_needs_a_note(login_as, db_session):
    client = login_as("cashier", store_nbr=1)
    session_id = _opened(client)
    _count(client, session_id, 90_000)

    for note in (None, "   "):
        refused = _close(client, session_id, note)
        assert refused.status_code == 400
        assert refused.json()["detail"]["code"] == "CATATAN_WAJIB"
    closed = _close(client, session_id, "  Kembalian lebih  ")

    assert closed.status_code == 200, closed.text
    assert closed.json()["status"] == "closed"
    assert closed.json()["difference_note"] == "Kembalian lebih"
    audit = db_session.query(AuditEvent).filter_by(event_type="FRAUD_ALERT_CASH_SHORTAGE").one()
    assert audit.event_data["difference"] == -10_000
    assert audit.event_data["note"] == "Kembalian lebih"


def test_no_difference_closes_without_a_note(login_as):
    client = login_as("cashier", store_nbr=1)
    session_id = _opened(client)
    _count(client, session_id, 100_000)

    assert _close(client, session_id).json()["difference"] == 0


def test_a_shift_is_counted_before_it_is_closed(login_as):
    client = login_as("cashier", store_nbr=1)
    session_id = _opened(client)

    response = _close(client, session_id, "tanpa hitung")

    assert response.status_code == 409
    assert response.json()["detail"]["code"] == "UANG_BELUM_DIHITUNG"


def test_money_that_moves_after_counting_asks_for_a_new_count(login_as, db_session, product):
    client = login_as("cashier", store_nbr=1)
    session_id = _opened(client)
    for move in (lambda: _sell(client, db_session, product), lambda: _petty(client, session_id)):
        _count(client, session_id, 100_000)
        assert move().status_code == 201
        assert _close(client, session_id, "x").json()["detail"]["code"] == "UANG_BELUM_DIHITUNG"
        assert client.get("/finance/cash-sessions/current").json()["expected_closing_balance"] is None


def test_recounting_keeps_the_first_difference_for_the_owner(login_as, db_session):
    client = login_as("cashier", store_nbr=1)
    session_id = _opened(client)
    _count(client, session_id, 55_000)
    _count(client, session_id, 100_000)
    closed = _close(client, session_id).json()

    assert closed["difference"] == 0
    assert closed["count_attempts"] == 2
    assert closed["first_difference"] == -45_000
    counts = db_session.query(AuditEvent).filter_by(event_type="CASH_COUNTED").all()
    assert sorted(row.event_data["difference"] for row in counts) == [-45_000, 0]


def test_a_closed_shift_stays_as_it_is(login_as):
    client = login_as("cashier", store_nbr=1)
    session_id = _opened(client)
    _count(client, session_id, 100_000)
    _close(client, session_id)

    for response in (_count(client, session_id, 1), _close(client, session_id, "x"), _petty(client, session_id)):
        assert response.status_code == 409
        assert response.json()["detail"]["code"] == "SHIFT_SUDAH_DITUTUP"


# --- Kas kecil (T2-13) ---


def test_petty_cash_is_listed_per_day_with_who_recorded_it(login_as, db_session):
    client = login_as("cashier", store_nbr=1)
    session_id = _opened(client)
    _petty(client, session_id, 5_000)
    _petty(client, session_id, 7_000, "income")
    old = _seed(db_session)
    db_session.add(PettyCashTransaction(
        cash_session_id=uuid.UUID(old), amount=1, description="Kemarin", type="expense",
        created_at=datetime.now(timezone.utc) - timedelta(days=1),
    ))
    db_session.commit()

    listed = login_as("owner").get(
        "/finance/cash-sessions/petty-cash", params={"day": clock.today_wib().isoformat()}
    )

    assert listed.status_code == 200, listed.text
    data = listed.json()
    assert data["total"] == 2
    assert {(row["type"], row["amount"]) for row in data["items"]} == {("expense", 5_000), ("income", 7_000)}
    assert {row["recorded_by_name"] for row in data["items"]} == {"cashier reader"}
    assert {(row["store_nbr"], row["branch_name"]) for row in data["items"]} == {(1, "Cabang 1")}


@pytest.mark.parametrize("bad", [{"amount": 0}, {"amount": -5}, {"kind": "lainnya"}, {"description": "  "},
                                 {"amount": 10.5}])
def test_petty_cash_rejects_bad_input(login_as, bad):
    client = login_as("cashier", store_nbr=1)
    assert _petty(client, _opened(client), **bad).status_code == 422


def test_the_same_petty_cash_sent_twice_is_recorded_once(login_as, db_session):
    client = login_as("cashier", store_nbr=1)
    session_id = _opened(client)
    client_id = str(uuid.uuid4())

    first, again = (_petty(client, session_id, client_id=client_id) for _ in range(2))
    other = _petty(client, session_id, 9_000, client_id=client_id)

    assert first.json()["id"] == again.json()["id"] == client_id
    assert other.status_code == 409
    assert db_session.query(PettyCashTransaction).count() == 1


# --- Daftar shift (T2-13) ---


def test_shift_list_filters_by_day_status_and_branch(login_as, db_session):
    noon = clock.now_wib().replace(hour=12, minute=0, second=0, microsecond=0).astimezone(timezone.utc)
    yesterday = noon - timedelta(days=1)
    overnight = _seed(db_session, start=noon - timedelta(hours=14), end=noon - timedelta(hours=11), difference=0)
    ended = _seed(db_session, 2, start=yesterday, end=yesterday + timedelta(hours=1), difference=-1_000)
    forgotten = _seed(db_session, start=noon - timedelta(days=60))
    client = login_as("owner")

    def ids(**params):
        response = client.get("/finance/cash-sessions", params=params)
        assert response.status_code == 200, response.text
        return {row["id"] for row in response.json()["items"]}

    today = clock.today_wib()
    assert ids(day=today.isoformat()) == {overnight, forgotten}
    assert ids(day=(today - timedelta(days=1)).isoformat()) == {overnight, ended, forgotten}
    assert ids(status="open") == {forgotten}
    assert ids(status="closed") == {overnight, ended}
    assert ids(store_nbr=2) == {ended}


def test_the_owner_sees_the_money_of_an_open_shift(login_as, db_session, product):
    cashier = login_as("cashier", store_nbr=1)
    session_id = _opened(cashier)
    _sell(cashier, db_session, product, quantity=2)

    row = login_as("owner").get("/finance/cash-sessions").json()["items"][0]

    assert row["id"] == session_id
    assert row["cash_sales"] == 20_000
    assert row["expected_closing_balance"] == 120_000
    assert row["difference"] is None


# --- Hak akses (T2-15) dan pemeriksaan (T2-14) ---


def test_a_cashier_only_reaches_their_own_shift(login_as, db_session):
    other = _seed(db_session)
    other_closed = _seed(db_session, end=datetime.now(timezone.utc))
    db_session.add(PettyCashTransaction(cash_session_id=uuid.UUID(other), amount=1, description="x", type="expense"))
    db_session.commit()
    client = login_as("cashier", store_nbr=1)
    own = _opened(client)

    listed = client.get("/finance/cash-sessions").json()
    assert ([row["id"] for row in listed["items"]], listed["total"]) == ([own], 1)
    assert client.get("/finance/cash-sessions/petty-cash").json()["total"] == 0
    for response in (
        client.get(f"/finance/cash-sessions/{other}"), client.get(f"/finance/cash-sessions/{other_closed}"),
        _count(client, other, 1), _close(client, other), _petty(client, other),
    ):
        assert response.status_code == 403, response.text


def test_a_stock_manager_reaches_the_shifts_of_their_branch(login_as, db_session):
    own_branch, other_branch = _seed(db_session, 1), _seed(db_session, 2)
    client = login_as("inventory_manager", store_nbr=1)

    assert [row["id"] for row in client.get("/finance/cash-sessions").json()["items"]] == [own_branch]
    assert client.get("/finance/cash-sessions", params={"store_nbr": 2}).status_code == 403
    assert _count(client, own_branch, 100_000).status_code == 200
    assert _count(client, other_branch, 100_000).status_code == 403


def test_the_owner_marks_a_closed_shift_as_checked(login_as, db_session):
    closed = _seed(db_session, end=datetime.now(timezone.utc), difference=-1_000)
    still_open = _seed(db_session)
    client = login_as("owner")

    first = client.put(f"/finance/cash-sessions/{closed}/check")
    again = client.put(f"/finance/cash-sessions/{closed}/check")

    assert first.status_code == 200, first.text
    assert first.json()["checked_by_name"] == "owner reader"
    assert first.json()["checked_at"] == again.json()["checked_at"]
    assert db_session.query(AuditEvent).filter_by(event_type="CASH_SESSION_CHECKED").count() == 1
    assert client.put(f"/finance/cash-sessions/{still_open}/check").json()["detail"]["code"] == "SHIFT_MASIH_BUKA"


@pytest.mark.parametrize("role", ["cashier", "inventory_manager"])
def test_only_admin_and_owner_mark_a_shift_as_checked(login_as, db_session, role):
    closed = _seed(db_session, end=datetime.now(timezone.utc))

    assert login_as(role, store_nbr=1).put(f"/finance/cash-sessions/{closed}/check").status_code == 403
