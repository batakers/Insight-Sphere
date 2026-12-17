import uuid

import pytest

from domains.identity.models import User

STORE_SCOPED_ROLE_CASES = ["cashier", "inventory_manager"]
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
    ("put", f"/finance/cash-sessions/{SESSION_ID}/close", {"actual_closing_balance": 0.0}),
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
    return client.put(
        f"/finance/cash-sessions/{session_id}/close",
        json={"actual_closing_balance": actual},
    )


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
