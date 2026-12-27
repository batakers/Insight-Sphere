"""Akun demo (SPEC 4.14): masuk tanpa PIN hanya di database demo, dan akunnya tidak bisa diubah."""
from uuid import UUID

import pytest
from fastapi.routing import APIRoute

from core.config import settings
from core.security import get_current_user_payload
from domains.identity import service, supervisor
from domains.identity.constants import MAX_APPROVAL_FAILURES_PER_DAY, ROLE_CASHIER
from domains.identity.demo import DEMO_ACCOUNTS, DEMO_PIN, forbid_demo_account
from domains.identity.models import User
from domains.identity.router import router
from domains.identity.service import get_pin_hash
from domains.queue.models import NOTED, PENDING, QueueMessage
from domains.settings import repository as settings_repo
from main import app
from tests.domains.test_queue_messages import PHONE, shop  # noqa: F401  (fixture)
from tests.factories import add_branch, committing_session

SIGN_IN = "/auth/demo-login"


@pytest.fixture
def db_session():
    with committing_session() as session:
        yield session


def _fill(db, *, is_demo):
    add_branch(db, 1)
    pin_hash = get_pin_hash(DEMO_PIN)
    for role, username in DEMO_ACCOUNTS.items():
        db.add(User(username=username, full_name=username, role=role, pin_hash=pin_hash, approval_pin_hash=pin_hash,
                    is_active=True,
                    store_nbr=None if role == "owner" else 1))
    (settings_repo.find(db) or settings_repo.add(db)).is_demo = is_demo
    db.commit()


@pytest.fixture
def demo(client, db_session):
    _fill(db_session, is_demo=True)
    return client


def _headers(client, role):
    return {"Authorization": f"Bearer {client.post(SIGN_IN, json={'role': role}).json()['access_token']}"}


@pytest.mark.parametrize("role", list(DEMO_ACCOUNTS))
def test_signs_in_without_a_pin(demo, role):
    me = demo.get("/auth/me", headers=_headers(demo, role)).json()

    assert (me["username"], me["role"], me["is_demo"]) == (DEMO_ACCOUNTS[role], role, True)
    assert demo.get("/settings/public").json()["is_demo"] is True


def test_admin_is_not_opened(demo):
    assert demo.post(SIGN_IN, json={"role": "admin"}).status_code == 422


def test_a_store_database_has_no_demo_sign_in(client, db_session):
    _fill(db_session, is_demo=False)  # nama akunnya sama, tetapi databasenya bukan demo

    assert client.post(SIGN_IN, json={"role": ROLE_CASHIER}).status_code == 404
    assert client.get("/settings/public").json()["is_demo"] is False

    # Di database toko, akun dengan nama itu akun biasa.
    signed_in = client.post("/auth/login", data={"username": DEMO_ACCOUNTS[ROLE_CASHIER], "password": DEMO_PIN})
    headers = {"Authorization": f"Bearer {signed_in.json()['access_token']}"}
    assert client.get("/auth/me", headers=headers).json()["is_demo"] is False
    assert client.patch("/auth/me", headers=headers, json={"full_name": "Dimas"}).status_code == 200


# Yang boleh dilakukan akun demo selain membaca: sesi dan Mode Cermin.
OPEN_TO_DEMO = {"logout", "start_mirror_session", "stop_mirror_session"}


def _uses(dependant, call):
    return any(sub.call is call or _uses(sub, call) for sub in dependant.dependencies)


def test_every_account_change_is_closed_to_demo_accounts():
    signed_in_writes = {
        route.endpoint.__name__: _uses(route.dependant, forbid_demo_account)
        for route in router.routes
        if isinstance(route, APIRoute) and route.methods - {"GET"} and _uses(route.dependant, get_current_user_payload)
    }
    assert len(signed_in_writes) > 10
    assert {name for name, closed in signed_in_writes.items() if not closed} == OPEN_TO_DEMO


@pytest.mark.parametrize(("method", "path", "body"), [
    ("patch", "/auth/me", {"full_name": "Pengunjung"}),
    ("post", "/auth/change-password", {"old_pin": DEMO_PIN, "new_pin": "135790"}),
    ("post", "/auth/2fa/setup/init", None),
    ("post", "/auth/invite-user", {"role": ROLE_CASHIER, "store_nbr": 1, "email": "tamu@example.com"}),
])
def test_a_demo_account_cannot_change_accounts(demo, db_session, method, path, body):
    response = getattr(demo, method)(path, headers=_headers(demo, "owner"), json=body)

    assert response.status_code == 403, response.text
    assert response.json()["detail"]["code"] == "AKUN_DEMO"
    assert {user.full_name for user in db_session.query(User)} == set(DEMO_ACCOUNTS.values())


def _add_real_people(db):
    """Admin asli dan pegawai yang diundangnya, di database demo yang sama."""
    admin = User(username="admin_asli", full_name="Admin Asli", role="admin", pin_hash="x", email="asli@toko.id")
    db.add_all([admin, User(username="kasir_asli", role="cashier", pin_hash="x", store_nbr=1)])
    db.commit()
    service.create_invite(db, email=None, role="owner", invited_by=admin.id, full_name="Pemilik Asli")


def test_a_visitor_sees_only_the_demo_accounts(demo, db_session):
    _add_real_people(db_session)
    headers = _headers(demo, "owner")

    for query in ("", "?role=admin", "?search=asli"):
        listed = {user["username"] for user in demo.get(f"/auth/users{query}", headers=headers).json()}
        assert listed <= set(DEMO_ACCOUNTS.values()), query
    assert len(demo.get("/auth/users", headers=headers).json()) == len(DEMO_ACCOUNTS)
    assert demo.get("/auth/invitations", headers=headers).json() == []


def test_a_visitor_does_not_see_where_others_signed_in_from(demo):
    """Akunnya dipakai bersama, jadi riwayatnya berisi IP dan perangkat orang lain."""
    _headers(demo, "owner")
    assert demo.get("/auth/login-history", headers=_headers(demo, "owner")).json() == []


def test_the_owner_of_a_store_still_sees_everyone(client, db_session):
    _fill(db_session, is_demo=False)
    _add_real_people(db_session)
    app.dependency_overrides[get_current_user_payload] = lambda: {"sub": DEMO_ACCOUNTS["owner"], "role": "owner"}

    assert len(client.get("/auth/users").json()) == len(DEMO_ACCOUNTS) + 2
    assert len(client.get("/auth/invitations").json()) == 1


def test_a_visitor_cannot_lock_the_demo_supervisor(demo, db_session):
    """PIN-nya memang terbuka, jadi kuncinya hanya akan mengganggu pengunjung lain."""
    owner = DEMO_ACCOUNTS["owner"]
    who = {"requested_by": DEMO_ACCOUNTS["cashier"], "ip_address": None, "user_agent": None}
    for _ in range(MAX_APPROVAL_FAILURES_PER_DAY):
        with pytest.raises(supervisor.SupervisorPinRejected):
            supervisor.verify_supervisor_pin(db_session, username=owner, pin="0000", **who)

    approved = supervisor.verify_supervisor_pin(db_session, username=owner, pin=DEMO_PIN, **who)
    assert approved.username == owner


def test_a_visitor_never_sends_whatsapp_from_the_owner_number(shop, db_session):  # noqa: F811
    shop.order()
    assert db_session.query(QueueMessage.status).all() == [(PENDING,)]

    # Penjualan berikutnya dibuat akun demo; tokennya tetap terpasang.
    _fill(db_session, is_demo=True)
    cashier = db_session.query(User).filter_by(username="owner_None_reader").one()
    db_session.query(User).filter_by(username=DEMO_ACCOUNTS["owner"]).delete()
    cashier.username = DEMO_ACCOUNTS["owner"]
    db_session.commit()
    app.dependency_overrides[get_current_user_payload] = lambda: {
        "sub": cashier.username, "username": cashier.username, "role": "owner", "store_nbr": None,
    }
    order = shop.order()
    shop.move(order, "waiting", "working", "ready")

    statuses = {row.status for row in db_session.query(QueueMessage).filter_by(order_id=UUID(order["id"]))}
    assert (settings.FONNTE_TOKEN, statuses) == ("token-uji", {NOTED})
    # Tombol Kabari tetap membuka WhatsApp pengunjung sendiri, dengan nomor yang diisi.
    assert shop.row()["customer_phone"] == PHONE
