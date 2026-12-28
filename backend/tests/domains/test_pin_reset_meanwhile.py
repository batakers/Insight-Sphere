"""Sesi dari PIN lama selalu mati, juga kalau PIN-nya diatur ulang di tengah permintaan lain (SPEC 4.12, T14-06)."""
import pyotp
import pytest

from core.rate_limit import limiter
from domains.identity import account_security, service
from domains.identity.models import LoginStatus, User
from tests.conftest_values import TEST_PIN

NEW_PIN, OWN_PIN = "739164", "915273"


@pytest.fixture
def person(db_session):
    user = User(
        username="sari", email="sari@example.com", full_name="Sari", role="owner", is_active=True,
        pin_hash=service.get_pin_hash(TEST_PIN),
    )
    db_session.add(user)
    db_session.commit()
    return user


@pytest.fixture
def reset_now(db_session, person):
    """Pemilik akun menyelesaikan Lupa PIN di saat fungsi ini dipanggil."""
    token = service.create_password_reset(db_session, person).token

    def reset():
        service.consume_password_reset(db_session, token, NEW_PIN)

    return reset


def _still_works(client, answer):
    assert answer.status_code == 200, answer.text
    limiter.reset()
    session = client.get("/auth/me", headers={"Authorization": f"Bearer {answer.json()['access_token']}"})
    return session.status_code == 200


def _after_success(monkeypatch, reset):
    """Atur ulang PIN tepat setelah masuk yang berhasil tercatat, sebelum tokennya dibuat."""
    record = service.record_login_activity

    def record_then_reset(db, **values):
        answer = record(db, **values)
        if values["status"] == LoginStatus.SUCCESS:
            reset()
        return answer

    monkeypatch.setattr(service, "record_login_activity", record_then_reset)


def _with_2fa(db_session, person):
    secret = pyotp.random_base32()
    person.two_factor_secret, person.two_factor_enabled = secret, True
    db_session.commit()
    return pyotp.TOTP(secret)


def _challenge(client):
    limiter.reset()
    answer = client.post("/auth/login", data={"username": "sari", "password": TEST_PIN}).json()
    return answer["challenge_token"]


def test_a_sign_in_without_a_reset_works(client, person):
    limiter.reset()
    assert _still_works(client, client.post("/auth/login", data={"username": "sari", "password": TEST_PIN}))


def test_signing_in_while_the_pin_is_reset(client, person, reset_now, monkeypatch):
    _after_success(monkeypatch, reset_now)
    limiter.reset()

    assert not _still_works(client, client.post("/auth/login", data={"username": "sari", "password": TEST_PIN}))


def test_the_code_step_while_the_pin_is_reset(client, db_session, person, reset_now, monkeypatch):
    codes, challenge = _with_2fa(db_session, person), _challenge(client)
    _after_success(monkeypatch, reset_now)

    answer = client.post("/auth/login/verify-2fa", json={"challenge_token": challenge, "code": codes.now()})

    assert not _still_works(client, answer)


def test_the_code_step_after_the_pin_was_reset_while_it_waited(client, db_session, person, reset_now, monkeypatch):
    codes, challenge = _with_2fa(db_session, person), _challenge(client)
    lock, waiting = service.lock_login_attempts, [True]

    def lock_after_reset(db, username):
        if waiting:
            waiting.clear()
            reset_now()
        return lock(db, username)

    monkeypatch.setattr(service, "lock_login_attempts", lock_after_reset)

    answer = client.post("/auth/login/verify-2fa", json={"challenge_token": challenge, "code": codes.now()})

    assert answer.status_code == 401


def test_changing_the_pin_while_it_is_reset(client, db_session, person, reset_now, monkeypatch):
    limiter.reset()
    token = client.post("/auth/login", data={"username": "sari", "password": TEST_PIN}).json()["access_token"]
    change = service.update_user_pin

    def change_then_reset(*args):
        answer = change(*args)
        token_of_owner = service.create_password_reset(db_session, person).token
        service.consume_password_reset(db_session, token_of_owner, NEW_PIN)
        return answer

    monkeypatch.setattr(service, "update_user_pin", change_then_reset)

    answer = client.post(
        "/auth/change-password", headers={"Authorization": f"Bearer {token}"},
        json={"current_pin": TEST_PIN, "new_pin": OWN_PIN},
    )

    assert not _still_works(client, answer)


@pytest.mark.parametrize("method, path, body", [
    ("POST", "/auth/change-password", {"new_pin": OWN_PIN}),
    ("POST", "/auth/approval-pin", {"new_pin": OWN_PIN}),
    ("PATCH", "/auth/me", {"email": "pencuri@example.com"}),
])
def test_a_reset_right_after_the_code_was_accepted(  # noqa: PLR0913
    client, db_session, person, reset_now, monkeypatch, method, path, body
):
    """Kode 2FA langsung disimpan supaya sekali pakai, dan di saat itu antreannya sempat lepas."""
    codes, challenge = _with_2fa(db_session, person), _challenge(client)
    code = codes.now()
    session = client.post("/auth/login/verify-2fa", json={"challenge_token": challenge, "code": code}).json()
    person.last_totp_step = None
    db_session.commit()
    commit, waiting = db_session.commit, [True]

    def commit_then_reset():
        commit()
        if waiting and person.last_totp_step is not None:
            waiting.clear()
            reset_now()

    monkeypatch.setattr(db_session, "commit", commit_then_reset)
    limiter.reset()

    answer = client.request(
        method, path, headers={"Authorization": f"Bearer {session['access_token']}"},
        json={"current_pin": TEST_PIN, "code": code, **body},
    )

    assert not waiting
    assert answer.status_code == 401, answer.text
    db_session.refresh(person)
    assert service.verify_pin(NEW_PIN, person.pin_hash), "PIN dari pemilik akun tidak tertimpa"
    assert (person.email, person.approval_pin_hash) == ("sari@example.com", None)


def test_switching_2fa_off_and_on_gives_a_session_for_that_change(client, db_session, person):
    """Versi yang dikembalikan adalah versi perubahan itu sendiri."""
    codes = _with_2fa(db_session, person)
    before = account_security.token_version(person)

    assert service.disable_2fa(db_session, person, pin="000000", code=codes.now()) is None
    assert service.disable_2fa(db_session, person, pin=TEST_PIN, code=codes.now()) == before + 1
