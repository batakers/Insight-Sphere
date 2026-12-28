"""Sesi selalu memakai peran dan cabang sekarang, dan keluar mengakhirinya di server (SPEC 4.12, T12-03)."""
import pyotp
import pytest

from domains.identity import service
from domains.identity.models import PasswordReset, RevokedSession, User
from domains.identity.schemas import RoleEnum, UserCreate, UserUpdate
from scripts import create_admin
from tests.factories import add_branch

PIN = "482615"


@pytest.fixture(autouse=True)
def _branches(db_session):
    add_branch(db_session, 1)
    add_branch(db_session, 2)


def _user(db, username, role=RoleEnum.OWNER, store_nbr=None):
    return service.create_user(
        db, UserCreate(username=username, pin=PIN, role=role, store_nbr=store_nbr, full_name=username)
    )


def _session(client, username, pin=PIN):
    response = client.post("/auth/login", data={"username": username, "password": pin})
    assert response.status_code == 200, response.text
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


@pytest.fixture
def admin(db_session):
    return _user(db_session, "admin_uji", RoleEnum.ADMIN)


@pytest.mark.parametrize(
    "change",
    [{"role": "cashier", "store_nbr": 1}, {"is_active": False}],
    ids=["diturunkan", "dinonaktifkan"],
)
def test_a_changed_account_loses_its_session(client, db_session, admin, change):
    owner = _user(db_session, "pemilik")
    old = _session(client, "pemilik")
    assert client.get("/auth/invitations", headers=old).status_code == 200

    service.update_user(db_session, owner.id, UserUpdate(**change), actor=admin, confirmed=True)

    assert client.get("/auth/invitations", headers=old).status_code == 401
    invite = client.post("/auth/invite-user", headers=old, json={"role": "owner", "full_name": "X"})
    assert invite.status_code == 401


def test_moving_to_another_branch_ends_the_session(client, db_session, admin):
    manager = _user(db_session, "stok", RoleEnum.INVENTORY_MANAGER, 1)
    old = _session(client, "stok")

    service.update_user(db_session, manager.id, UserUpdate(store_nbr=2), actor=admin)

    assert client.get("/inventory/stock", headers=old).status_code == 401
    assert client.get("/inventory/stock?store_nbr=1", headers=_session(client, "stok")).status_code == 403


def test_other_changes_keep_the_session(client, db_session, admin):
    cashier = _user(db_session, "kasir", RoleEnum.CASHIER, 1)
    old = _session(client, "kasir")

    service.update_user(
        db_session, cashier.id, UserUpdate(full_name="Kasir Baru", role="cashier", store_nbr=1), actor=admin
    )

    assert client.get("/auth/me", headers=old).status_code == 200


def test_guards_read_the_role_and_branch_from_the_database(client, db_session):
    """Lapisan kedua: perubahan yang lewat jalur lain (skrip, SQL) juga langsung berlaku."""
    owner = _user(db_session, "pemilik")
    old = _session(client, "pemilik")
    owner.role, owner.store_nbr = "cashier", 1
    db_session.commit()

    assert client.post("/auth/invite-user", headers=old, json={"role": "owner", "full_name": "X"}).status_code == 403
    assert client.get("/inventory/stock?store_nbr=2", headers=old).status_code == 403


def test_reactivating_an_account_does_not_bring_back_its_old_sessions(client, db_session, admin):
    cashier = _user(db_session, "kasir", RoleEnum.CASHIER, 1)
    old = _session(client, "kasir")

    service.soft_delete_user(db_session, cashier.id, actor=admin)
    service.update_user(db_session, cashier.id, UserUpdate(is_active=True), actor=admin)

    assert client.get("/auth/me", headers=old).status_code == 401
    assert client.get("/auth/me", headers=_session(client, "kasir")).status_code == 200


def test_logging_out_ends_only_this_session_on_the_server(client, db_session):
    _user(db_session, "pemilik")
    here, elsewhere = _session(client, "pemilik"), _session(client, "pemilik")

    assert client.post("/auth/logout", headers=here).status_code == 204

    assert client.get("/auth/me", headers=here).status_code == 401
    assert client.get("/auth/me", headers=elsewhere).status_code == 200


def test_ended_sessions_are_forgotten_once_they_would_have_expired(client, db_session):
    _user(db_session, "pemilik")
    client.post("/auth/logout", headers=_session(client, "pemilik"))
    ended = db_session.query(RevokedSession).one()
    ended.expires_at = service._utcnow().replace(year=2020)
    db_session.commit()

    client.post("/auth/logout", headers=_session(client, "pemilik"))

    assert db_session.query(RevokedSession).count() == 1


def test_a_session_cannot_be_extended(client, db_session):
    _user(db_session, "pemilik")

    assert client.post("/auth/refresh", headers=_session(client, "pemilik")).status_code == 404


def test_a_2fa_step_started_with_the_old_pin_is_refused(client, db_session):
    secret = pyotp.random_base32()
    user = _user(db_session, "pemilik")
    user.two_factor_secret, user.two_factor_enabled = secret, True
    db_session.commit()
    challenge = client.post("/auth/login", data={"username": "pemilik", "password": PIN}).json()["challenge_token"]

    service.update_user_pin(db_session, user, "915273")
    response = client.post(
        "/auth/login/verify-2fa", json={"challenge_token": challenge, "code": pyotp.TOTP(secret).now()}
    )

    assert response.status_code == 401, response.text
    assert "challenge" in response.json()["detail"].lower()


def test_promoting_an_account_from_the_script_ends_its_sessions_and_links(client, db_session):
    cashier = _user(db_session, "kasir", RoleEnum.CASHIER, 1)
    old = _session(client, "kasir")
    service.create_password_reset(db_session, cashier)

    create_admin.create_or_promote(db_session, username="kasir", pin="915273", promote=True)

    assert client.get("/auth/me", headers=old).status_code == 401
    assert db_session.query(PasswordReset).filter(PasswordReset.used.is_(False)).count() == 0
    assert db_session.query(User).filter_by(username="kasir").one().role == "admin"
