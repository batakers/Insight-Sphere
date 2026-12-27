"""Username tanpa beda huruf besar dan tanpa spasi (SPEC 4.12, K-17).

Aturan panjang username diuji di `test_identity.py`; batas percobaan gagal
selengkapnya di `test_login_failure_limit.py`.
"""
from datetime import timedelta

import bcrypt
import pytest
from pydantic import ValidationError

from core.base_model import get_utc_now
from domains.identity import service, supervisor
from domains.identity.models import LoginStatus, User, UserInvite
from domains.identity.schemas import RoleEnum, UserCreate
from tests.conftest_values import LOGIN_FAILURE_LIMIT

PIN = "482615"


@pytest.fixture(autouse=True)
def _cheap_hash_and_fresh_limits(monkeypatch):
    from domains.identity import router as identity_router

    monkeypatch.setattr(
        service,
        "get_pin_hash",
        lambda pin: bcrypt.hashpw(pin.encode("utf-8"), bcrypt.gensalt(rounds=4)).decode("utf-8"),
    )
    identity_router.limiter.reset()
    yield
    identity_router.limiter.reset()


def _make_user(db, username, role=RoleEnum.ADMIN):
    return service.create_user(db, UserCreate(username=username, pin=PIN, role=role, full_name="Dewi"))


def _invite(db, token):
    db.add(
        UserInvite(
            token=token, role="admin", full_name="Dewi", expires_at=get_utc_now() + timedelta(days=1),
            invited_by=_make_user(db, "pengundang").id,
        )
    )
    db.commit()


@pytest.mark.parametrize("typed", ["dewi", "Dewi", "DEWI", " Dewi "])
def test_sign_in_ignores_capitals_and_spaces_around_the_username(client, db_session, typed):
    _make_user(db_session, "dewi")

    response = client.post("/auth/login", data={"username": typed, "password": PIN})

    assert response.status_code == 200, response.text


def test_a_new_username_is_stored_in_lower_case(db_session):
    assert _make_user(db_session, " Dewi.Kasir ").username == "dewi.kasir"


def test_a_username_stored_with_capitals_can_still_sign_in(client, db_session):
    """Akun lama sebelum migrasi dijalankan."""
    db_session.add(User(username="DewiLama", pin_hash=service.get_pin_hash(PIN), role="admin", is_active=True))
    db_session.commit()

    assert client.post("/auth/login", data={"username": "dewilama", "password": PIN}).status_code == 200


def test_changing_capitals_does_not_get_around_the_lock(db_session):
    """Kalau hitungannya masih membedakan huruf besar, tiap tulisan memberi jatah tebakan baru."""
    for typed in ["dewi", "Dewi", "DEWI", "dEwI", " dewi"] * (LOGIN_FAILURE_LIMIT // 5):
        service.record_login_activity(
            db_session, username_attempted=typed, status=LoginStatus.FAILED, failure_reason="invalid_pin",
        )

    for typed in ["dewi", "Dewi", "deWI"]:
        assert service.login_lock_wait(db_session, typed), typed


def test_a_supervisor_can_type_their_username_with_capitals(db_session):
    user = _make_user(db_session, "dewi")
    user.approval_pin_hash = service.get_pin_hash(PIN)
    db_session.commit()

    approved = supervisor.verify_supervisor_pin(
        db_session, username="Dewi", pin=PIN, requested_by="kasir", ip_address=None, user_agent=None,
    )

    assert approved.id == user.id


def test_an_invite_cannot_take_a_username_that_differs_only_in_capitals(client, db_session):
    _make_user(db_session, "dewi")
    _invite(db_session, "undangan-kembar")

    response = client.post("/auth/accept-invite/undangan-kembar", json={"username": "Dewi", "pin": PIN})

    assert response.status_code == 409, response.text


def test_a_username_from_an_invite_is_stored_in_lower_case(client, db_session):
    _invite(db_session, "undangan-besar")

    response = client.post("/auth/accept-invite/undangan-besar", json={"username": "Dewi", "pin": PIN})

    assert response.status_code == 200, response.text
    assert response.json()["username"] == "dewi"


def test_an_invite_refuses_a_username_with_a_space_and_stays_usable(client, db_session):
    _invite(db_session, "undangan-spasi")

    response = client.post("/auth/accept-invite/undangan-spasi", json={"username": "dewi kasir", "pin": PIN})

    assert response.status_code == 422, response.text
    assert client.post(
        "/auth/accept-invite/undangan-spasi", json={"username": "dewikasir", "pin": PIN}
    ).status_code == 200


def test_spaces_around_a_username_do_not_count_as_characters(client, db_session):
    _invite(db_session, "undangan-pendek")

    response = client.post("/auth/accept-invite/undangan-pendek", json={"username": " de ", "pin": PIN})

    assert response.status_code == 422, response.text


def test_the_first_admin_cannot_have_a_space_in_the_username():
    with pytest.raises(ValidationError):
        UserCreate(username="pemilik toko", pin=PIN)
