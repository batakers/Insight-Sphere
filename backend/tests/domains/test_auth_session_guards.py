"""Sesi hanya dari access token, dan akun nonaktif tidak bisa masuk (review R3).

- Challenge token 2FA (5 menit, `purpose="2fa_challenge"`) membuktikan PIN benar,
  bukan sesi. Ia tidak boleh membuka endpoint terlindungi atau ditukar lewat
  `/auth/refresh`; satu-satunya tempatnya `/auth/login/verify-2fa`.
- Token yang sudah terbit tanpa klaim `type` tetap diterima (kompatibel ke
  belakang); token baru membawa `type="access"`.
- User nonaktif (`is_active=False`) atau terhapus (`deleted_at`) ditolak saat
  login dengan pesan yang sama dengan PIN salah, dan sesinya ditolak 401.
"""
from datetime import datetime, timedelta, timezone

import jwt
import pyotp
import pytest

from domains.identity import service
from domains.identity.models import LoginActivity
from domains.identity.schemas import RoleEnum, UserCreate
from tests.factories import add_branch

PIN = "4826"
WRONG_PIN_DETAIL = "Username atau PIN salah"


@pytest.fixture(autouse=True)
def _reset_login_rate_limit():
    """Login dibatasi 5/menit per IP; test di sini memanggilnya berkali-kali."""
    from domains.identity import router as identity_router

    identity_router.limiter.reset()
    yield
    identity_router.limiter.reset()


def _make_user(db_session, username, *, role=RoleEnum.ADMIN, store_nbr=None, two_factor_secret=None):
    if store_nbr is not None:
        add_branch(db_session, store_nbr)
    user = service.create_user(
        db_session,
        UserCreate(username=username, pin=PIN, role=role, store_nbr=store_nbr, full_name=username),
    )
    if two_factor_secret:
        user.two_factor_secret = two_factor_secret
        user.two_factor_enabled = True
        db_session.commit()
    return user


def _bearer(token):
    return {"Authorization": f"Bearer {token}"}


def _legacy_access_token(user):
    """Token seperti yang terbit sebelum klaim `type` ada."""
    return service.create_access_token(
        {"sub": user.username, "role": user.role, "store_nbr": user.store_nbr},
        expires_delta=timedelta(minutes=30),
    )


def _login(client, username, pin=PIN):
    return client.post("/auth/login", data={"username": username, "password": pin})


# ------------------------------------------------------------------
# 1. Challenge token bukan sesi
# ------------------------------------------------------------------

PROTECTED = [
    ("get", "/auth/me"),
    ("post", "/auth/refresh"),
    ("get", "/auth/users"),       # daftar, lewat get_current_user
    ("get", "/branches"),         # daftar, hanya payload JWT
    ("get", "/auth/login-history"),
]


@pytest.mark.parametrize("method,path", PROTECTED)
def test_challenge_token_is_not_a_session(client, db_session, method, path):
    user = _make_user(db_session, "admin_2fa_gate", two_factor_secret=pyotp.random_base32())
    challenge = service.create_2fa_challenge_token(user)

    response = getattr(client, method)(path, headers=_bearer(challenge))

    assert response.status_code == 401, response.text


def test_challenge_from_login_cannot_be_refreshed_into_a_session(client, db_session):
    _make_user(db_session, "admin_2fa_refresh", two_factor_secret=pyotp.random_base32())
    login = _login(client, "admin_2fa_refresh")
    assert login.status_code == 200, login.text
    challenge = login.json()["challenge_token"]

    assert client.post("/auth/refresh", headers=_bearer(challenge)).status_code == 401
    assert client.get("/auth/me", headers=_bearer(challenge)).status_code == 401


@pytest.mark.parametrize("token_type", ["refresh", "2fa_challenge", ""])
def test_token_with_another_type_is_rejected(client, db_session, token_type):
    user = _make_user(db_session, f"admin_type_{token_type or 'empty'}")
    token = service.create_access_token(
        {"sub": user.username, "role": user.role, "type": token_type},
        expires_delta=timedelta(minutes=30),
    )

    assert client.get("/auth/me", headers=_bearer(token)).status_code == 401


def test_new_access_tokens_carry_the_access_type(client, db_session):
    _make_user(db_session, "admin_typed_token")

    response = _login(client, "admin_typed_token")

    assert response.status_code == 200, response.text
    payload = jwt.decode(response.json()["access_token"], options={"verify_signature": False})
    assert payload["type"] == "access"
    assert "purpose" not in payload
    refreshed = client.post("/auth/refresh", headers=_bearer(response.json()["access_token"]))
    assert refreshed.status_code == 200, refreshed.text
    assert jwt.decode(refreshed.json()["access_token"], options={"verify_signature": False})["type"] == "access"


def test_access_token_with_and_without_type_claim_still_work(client, db_session):
    user = _make_user(db_session, "admin_both_tokens")
    typed = service.create_access_token(
        {"sub": user.username, "role": user.role, "store_nbr": None, "type": "access"},
        expires_delta=timedelta(minutes=30),
    )
    legacy = _legacy_access_token(user)

    for token in (typed, legacy):
        assert client.get("/auth/me", headers=_bearer(token)).status_code == 200
        assert client.get("/branches", headers=_bearer(token)).status_code == 200
        assert client.post("/auth/refresh", headers=_bearer(token)).status_code == 200


def test_verify_2fa_still_accepts_the_challenge_token(client, db_session):
    secret = pyotp.random_base32()
    _make_user(db_session, "admin_2fa_ok", two_factor_secret=secret)
    challenge = _login(client, "admin_2fa_ok").json()["challenge_token"]

    response = client.post(
        "/auth/login/verify-2fa",
        json={"challenge_token": challenge, "code": pyotp.TOTP(secret).now()},
    )

    assert response.status_code == 200, response.text
    access = response.json()["access_token"]
    assert jwt.decode(access, options={"verify_signature": False})["type"] == "access"
    assert client.get("/auth/me", headers=_bearer(access)).status_code == 200


def test_verify_2fa_rejects_an_access_token_as_challenge(client, db_session):
    secret = pyotp.random_base32()
    user = _make_user(db_session, "admin_2fa_swap", two_factor_secret=secret)

    response = client.post(
        "/auth/login/verify-2fa",
        json={"challenge_token": _legacy_access_token(user), "code": pyotp.TOTP(secret).now()},
    )

    assert response.status_code == 401


# ------------------------------------------------------------------
# 2. Akun nonaktif atau terhapus
# ------------------------------------------------------------------

def _deactivate(db_session, user, how):
    if how == "inactive":
        user.is_active = False
    else:
        user.deleted_at = datetime.now(timezone.utc)
    db_session.commit()


@pytest.mark.parametrize("how", ["inactive", "deleted"])
def test_inactive_user_cannot_log_in_and_sees_the_wrong_pin_message(client, db_session, how):
    user = _make_user(db_session, f"kasir_{how}_login", role=RoleEnum.CASHIER, store_nbr=1)
    _deactivate(db_session, user, how)

    response = _login(client, user.username)
    wrong_pin = _login(client, user.username, pin="0000")

    assert response.status_code == 401, response.text
    assert response.json()["detail"] == WRONG_PIN_DETAIL
    assert response.json() == wrong_pin.json()
    reasons = [
        row.failure_reason
        for row in db_session.query(LoginActivity).filter(LoginActivity.user_id == user.id)
    ]
    assert "user_inactive" in reasons


@pytest.mark.parametrize("how", ["inactive", "deleted"])
def test_inactive_user_session_is_rejected(client, db_session, how):
    user = _make_user(db_session, f"admin_{how}_session")
    token = _legacy_access_token(user)
    assert client.get("/auth/me", headers=_bearer(token)).status_code == 200

    _deactivate(db_session, user, how)

    for method, path in PROTECTED:
        response = getattr(client, method)(path, headers=_bearer(token))
        assert response.status_code == 401, f"{method} {path}: {response.status_code}"


def test_session_of_a_removed_user_is_rejected(client, db_session):
    user = _make_user(db_session, "admin_removed_row")
    token = _legacy_access_token(user)
    db_session.delete(user)
    db_session.commit()

    assert client.get("/branches", headers=_bearer(token)).status_code == 401


def test_user_deactivated_between_pin_and_code_cannot_finish_2fa(client, db_session):
    secret = pyotp.random_base32()
    user = _make_user(db_session, "admin_2fa_deactivated", two_factor_secret=secret)
    challenge = _login(client, user.username).json()["challenge_token"]
    _deactivate(db_session, user, "inactive")

    response = client.post(
        "/auth/login/verify-2fa",
        json={"challenge_token": challenge, "code": pyotp.TOTP(secret).now()},
    )

    # Same answer as an expired challenge: the sign-in screen goes back to the
    # PIN step, which then says "Username atau PIN salah" (no enumeration).
    assert response.status_code == 401
    assert "challenge" in response.json()["detail"].lower()

