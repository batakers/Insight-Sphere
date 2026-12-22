import uuid

import pytest

from domains.finance.models import CashSession
from domains.identity.models import User
from domains.observability.models import AuditEvent
from tests.factories import add_branch

STORE_SCOPED_ROLE_CASES = ["cashier", "inventory_manager"]
# Kasir hanya melihat shift miliknya (T2-15, lihat test_shift.py), jadi "semua shift di
# cabangnya" tinggal berlaku untuk manajer stok.
BRANCH_WIDE_ROLE_CASES = ["inventory_manager"]
# `store_id` belum dikaitkan ke toko (frontend mengirim UUID palsu dari `storeIdFromNbr`).
# Sengaja memuat huruf: kolom UUID di SQLite ber-afinitas NUMERIC, jadi UUID yang
# hanya berisi angka tersimpan sebagai integer dan gagal dibaca kembali.
STORE_ID = "a0000000-0000-0000-0000-000000000001"
SESSION_ID = "00000000-0000-0000-0000-0000000000aa"

WRITE_ENDPOINTS = [
    ("post", "/finance/cash-sessions/open", {"store_id": STORE_ID, "opening_balance": 50000.0}),
    (
        "post",
        "/finance/cash-sessions/petty-cash",
        {"cash_session_id": SESSION_ID, "amount": 1000.0, "description": "Lakban"},
    ),
    ("put", f"/finance/cash-sessions/{SESSION_ID}/count", {"actual_closing_balance": 0.0}),
    ("put", f"/finance/cash-sessions/{SESSION_ID}/close", {"note": "Catatan"}),
    ("put", f"/finance/cash-sessions/{SESSION_ID}/check", {}),
]


def _open_session(client, opening_balance=500000.0, **extra):
    return client.post(
        "/finance/cash-sessions/open",
        json={"store_id": STORE_ID, "opening_balance": opening_balance, **extra},
    )


def _petty_cash(client, session_id):
    return client.post(
        "/finance/cash-sessions/petty-cash",
        json={
            "cash_session_id": session_id,
            "amount": 50000.0,
            "description": "Beli Lakban Gudang",
            "type": "expense",
        },
    )


def _close(client, session_id, actual=450000.0):
    """Hitung, lalu tutup dengan catatan (SPEC 4.3). Mengembalikan jawaban pertama yang gagal."""
    url = f"/finance/cash-sessions/{session_id}"
    counted = client.put(f"{url}/count", json={"actual_closing_balance": actual})
    return counted if counted.status_code != 200 else client.put(f"{url}/close", json={"note": "Catatan"})


def _seed_session(db_session, store_nbr):
    """Sesi kas milik kasir baru di cabang `store_nbr` (`cash_sessions.store_nbr`).

    Semua sesi memakai `STORE_ID` palsu yang sama: toko sesi ditentukan oleh
    `store_nbr`, bukan oleh `store_id` lama.
    """
    add_branch(db_session, store_nbr)
    username = f"seed_cashier_{uuid.uuid4().hex[:8]}"
    cashier = User(
        username=username,
        email=f"{username}@test.com",
        full_name="Seed cashier",
        role="cashier",
        store_nbr=store_nbr,
        pin_hash="hashed_pass",
    )
    db_session.add(cashier)
    db_session.flush()
    cash_session = CashSession(
        cashier_id=cashier.id, store_id=uuid.UUID(STORE_ID), store_nbr=store_nbr, opening_balance=100000.0
    )
    db_session.add(cash_session)
    db_session.commit()
    return str(cash_session.id)


@pytest.mark.parametrize("method,path,body", WRITE_ENDPOINTS)
def test_cash_session_writes_require_login(client, method, path, body):
    response = getattr(client, method)(path, json=body)

    assert response.status_code == 401


def test_finance_workflow(login_as):
    client = login_as("cashier", store_nbr=1)

    open_res = _open_session(client)
    assert open_res.status_code == 201, open_res.text
    session_id = open_res.json()["id"]

    petty_res = _petty_cash(client, session_id)
    assert petty_res.status_code == 201, petty_res.text

    close_res = _close(client, session_id)
    assert close_res.status_code == 200, close_res.text
    data = close_res.json()
    assert data["status"] == "closed"
    assert data["expected_closing_balance"] == 450000.0
    assert data["difference"] == 0.0


def test_open_session_cashier_is_logged_in_user(login_as, db_session):
    client = login_as("cashier", store_nbr=1)
    spoofed_cashier_id = str(uuid.uuid4())

    response = _open_session(client, cashier_id=spoofed_cashier_id)

    assert response.status_code == 201, response.text
    user = db_session.query(User).filter(User.username == "cashier_1_reader").one()
    assert response.json()["cashier_id"] == str(user.id)


def test_open_session_rejects_store_role_without_store(login_as):
    client = login_as("cashier", store_nbr=None)

    response = _open_session(client)

    assert response.status_code == 403


@pytest.mark.parametrize("role", STORE_SCOPED_ROLE_CASES)
def test_petty_cash_rejects_session_of_other_store(login_as, role):
    session_id = _open_session(login_as("cashier", store_nbr=1)).json()["id"]
    other_store_client = login_as(role, store_nbr=2)

    response = _petty_cash(other_store_client, session_id)

    assert response.status_code == 403


@pytest.mark.parametrize("role", STORE_SCOPED_ROLE_CASES)
def test_close_rejects_session_of_other_store(login_as, role):
    session_id = _open_session(login_as("cashier", store_nbr=1)).json()["id"]
    other_store_client = login_as(role, store_nbr=2)

    response = _close(other_store_client, session_id)

    assert response.status_code == 403


def test_store_manager_can_close_session_of_own_store(login_as):
    session_id = _open_session(login_as("cashier", store_nbr=1)).json()["id"]
    manager_client = login_as("inventory_manager", store_nbr=1)

    response = _close(manager_client, session_id)

    assert response.status_code == 200, response.text


@pytest.mark.parametrize("role", ["admin", "owner"])
def test_admin_owner_can_close_session_of_any_store(login_as, role):
    session_id = _open_session(login_as("cashier", store_nbr=1)).json()["id"]
    admin_client = login_as(role)

    response = _close(admin_client, session_id)

    assert response.status_code == 200, response.text


def test_petty_cash_invalid_session(login_as):
    client = login_as("cashier", store_nbr=1)

    response = _petty_cash(client, str(uuid.uuid4()))

    assert response.status_code == 404


def test_list_cash_sessions_authorized(admin_client):
    response = admin_client.get("/finance/cash-sessions")

    assert response.status_code == 200
    data = response.json()
    assert "items" in data
    assert "total" in data


def test_get_cash_session_detail_not_found(admin_client):
    response = admin_client.get("/finance/cash-sessions/00000000-0000-0000-0000-000000000000")

    assert response.status_code == 404


@pytest.mark.parametrize("role", BRANCH_WIDE_ROLE_CASES)
def test_list_cash_sessions_only_own_store(login_as, db_session, role):
    own_ids = {_seed_session(db_session, store_nbr=1) for _ in range(2)}
    _seed_session(db_session, store_nbr=2)
    client = login_as(role, store_nbr=1)

    response = client.get("/finance/cash-sessions")

    assert response.status_code == 200, response.text
    data = response.json()
    assert {item["id"] for item in data["items"]} == own_ids
    assert data["total"] == len(own_ids)


@pytest.mark.parametrize("role", BRANCH_WIDE_ROLE_CASES)
def test_list_cash_sessions_total_counts_own_store_beyond_page(login_as, db_session, role):
    for _ in range(2):
        _seed_session(db_session, store_nbr=1)
    for _ in range(3):
        _seed_session(db_session, store_nbr=2)
    client = login_as(role, store_nbr=1)

    response = client.get("/finance/cash-sessions", params={"limit": 1})

    assert response.status_code == 200, response.text
    data = response.json()
    assert len(data["items"]) == 1
    assert data["total"] == 2


@pytest.mark.parametrize("role", STORE_SCOPED_ROLE_CASES)
def test_list_cash_sessions_rejects_store_role_without_store(login_as, db_session, role):
    _seed_session(db_session, store_nbr=1)
    client = login_as(role, store_nbr=None)

    response = client.get("/finance/cash-sessions")

    assert response.status_code == 403


@pytest.mark.parametrize("role", ["admin", "owner"])
def test_admin_owner_list_cash_sessions_of_every_store(login_as, db_session, role):
    all_ids = {_seed_session(db_session, store_nbr=1), _seed_session(db_session, store_nbr=2)}
    client = login_as(role)

    response = client.get("/finance/cash-sessions")

    assert response.status_code == 200, response.text
    data = response.json()
    assert {item["id"] for item in data["items"]} == all_ids
    assert data["total"] == len(all_ids)


@pytest.mark.parametrize("role", BRANCH_WIDE_ROLE_CASES)
def test_get_cash_session_detail_only_own_store(login_as, db_session, role):
    own_id = _seed_session(db_session, store_nbr=1)
    other_id = _seed_session(db_session, store_nbr=2)
    client = login_as(role, store_nbr=1)

    own_response = client.get(f"/finance/cash-sessions/{own_id}")
    other_response = client.get(f"/finance/cash-sessions/{other_id}")

    assert own_response.status_code == 200, own_response.text
    assert own_response.json()["id"] == own_id
    assert other_response.status_code == 403


@pytest.mark.parametrize("role", STORE_SCOPED_ROLE_CASES)
def test_get_cash_session_detail_not_found_for_store_role(login_as, role):
    client = login_as(role, store_nbr=1)

    response = client.get(f"/finance/cash-sessions/{uuid.uuid4()}")

    assert response.status_code == 404



def test_open_session_records_branch_of_cashier_and_audits_it(login_as, db_session):
    response = _open_session(login_as("cashier", store_nbr=2))

    assert response.status_code == 201, response.text
    assert response.json()["store_nbr"] == 2
    audit = db_session.query(AuditEvent).filter(AuditEvent.event_type == "CASH_SESSION_OPENED").one()
    assert audit.store_nbr == 2


def test_cashier_cannot_open_session_for_another_store(login_as, db_session):
    add_branch(db_session, 2)

    response = _open_session(login_as("cashier", store_nbr=1), store_nbr=2)

    assert response.status_code == 403, response.text


@pytest.mark.parametrize("role", ["admin", "owner"])
def test_admin_owner_open_session_for_chosen_branch(login_as, db_session, role):
    add_branch(db_session, 2)

    response = _open_session(login_as(role), store_nbr=2)

    assert response.status_code == 201, response.text
    assert response.json()["store_nbr"] == 2


def test_admin_open_session_without_store_is_rejected(login_as):
    response = login_as("admin").post("/finance/cash-sessions/open", json={"opening_balance": 1000.0})

    assert response.status_code == 400, response.text


def test_open_session_rejects_unknown_or_inactive_branch(login_as, db_session):
    add_branch(db_session, 7, is_active=False)
    client = login_as("admin")

    assert _open_session(client, store_nbr=404).status_code == 400
    assert _open_session(client, store_nbr=7).status_code == 400


def test_petty_cash_and_close_audit_the_session_branch(login_as, db_session):
    client = login_as("cashier", store_nbr=2)
    session_id = _open_session(client).json()["id"]

    assert _petty_cash(client, session_id).status_code == 201
    assert _close(client, session_id).status_code == 200

    stores = {row.store_nbr for row in db_session.query(AuditEvent.store_nbr).all()}
    assert stores == {2}



def test_cashier_cannot_open_session_with_fake_store_id_of_other_store(login_as, db_session):
    add_branch(db_session, 2)

    response = login_as("cashier", store_nbr=1).post(
        "/finance/cash-sessions/open",
        json={"store_id": "00000000-0000-0000-0000-000000000002", "opening_balance": 1000.0},
    )

    assert response.status_code == 403, response.text
