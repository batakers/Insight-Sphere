"""Perbaikan dari review keamanan PR batas login (21 Des).

- `/auth/register-admin` hanya untuk admin pertama (tabel users kosong).
- `/api/ml/run-daily-batch` hanya untuk admin.
- Admin/pemilik bisa membuka kunci percobaan masuk seorang pengguna.
- Username yang tidak ada tetap memeriksa bcrypt (waktu jawab sama).
- `/auth/change-password` dan `/auth/2fa/disable` dibatasi dan ikut dihitung di
  kunci per username; pesan 2fa/disable tidak menyebut faktor mana yang salah.
- Masuk berhasil milik user lain tidak mengosongkan hitungan; langkah 2FA yang
  berhasil mengosongkannya.
"""
import bcrypt
import pyotp
import pytest

from core.client_ip import CLIENT_IP_HEADER, PROXY_SECRET_HEADER
from core.config import settings
from core.security import get_current_user_payload
from domains.identity import service
from domains.identity.constants import (
    LOGIN_FAILURE_LIMIT,
    LOGIN_UNLOCK_REASON,
)
from domains.identity.models import LoginActivity, LoginStatus, User
from domains.identity.schemas import RoleEnum, UserCreate
from domains.observability.models import AuditEvent
from main import app

PIN = "4826"
WRONG_PIN = "0000"
SECRET = "test-proxy-secret-0123456789abcdef"
ADMIN_BODY = {"username": "first_admin", "pin": "482615", "role": "admin", "full_name": "Admin Pertama"}


@pytest.fixture(autouse=True)
def _fast_and_fresh(monkeypatch):
    from domains.identity import router as identity_router

    monkeypatch.setattr(settings, "PROXY_SHARED_SECRET", SECRET)
    cheap = lambda pin: bcrypt.hashpw(pin.encode("utf-8"), bcrypt.gensalt(rounds=4)).decode("utf-8")  # noqa: E731
    dummy = cheap("dummy-pin")
    monkeypatch.setattr(service, "get_pin_hash", cheap)
    monkeypatch.setattr(service, "_dummy_pin_hash", lambda: dummy)
    identity_router.limiter.reset()
    yield
    identity_router.limiter.reset()


_ip_counter = iter(range(1, 10_000))


def _via_proxy():
    n = next(_ip_counter)
    return {PROXY_SECRET_HEADER: SECRET, CLIENT_IP_HEADER: f"198.18.{n // 250}.{n % 250 + 1}"}


def _login(client, username, pin):
    return client.post("/auth/login", data={"username": username, "password": pin}, headers=_via_proxy())


def _make_user(db_session, username, role=RoleEnum.OWNER, two_factor_secret=None):
    user = service.create_user(db_session, UserCreate(username=username, pin=PIN, role=role, full_name=username))
    if two_factor_secret:
        user.two_factor_secret = two_factor_secret
        user.two_factor_enabled = True
        db_session.commit()
    return user


def _lock(client, username):
    statuses = [_login(client, username, WRONG_PIN).status_code for _ in range(LOGIN_FAILURE_LIMIT)]
    assert statuses == [401] * LOGIN_FAILURE_LIMIT
    assert _login(client, username, PIN).status_code == 429


@pytest.fixture
def signed_in_as(db_session):
    """Sesi milik user sungguhan (PIN bcrypt), lewat override payload JWT."""

    def _sign_in(user):
        app.dependency_overrides[get_current_user_payload] = lambda: {
            "sub": user.username,
            "username": user.username,
            "role": user.role,
            "store_nbr": user.store_nbr,
        }

    yield _sign_in
    app.dependency_overrides.pop(get_current_user_payload, None)


# ------------------------------------------------------------------
# A. /auth/register-admin
# ------------------------------------------------------------------

def test_register_admin_is_forbidden_once_any_user_exists(client, db_session):
    _make_user(db_session, "existing_owner")

    response = client.post("/auth/register-admin", json=ADMIN_BODY)

    assert response.status_code == 403, response.text
    assert db_session.query(User).filter(User.username == "first_admin").count() == 0


def test_register_admin_bootstraps_only_the_first_admin(client, db_session):
    assert db_session.query(User).count() == 0

    first = client.post("/auth/register-admin", json=ADMIN_BODY)
    second = client.post("/auth/register-admin", json={**ADMIN_BODY, "username": "second_admin"})

    assert first.status_code == 200, first.text
    assert first.json()["role"] == "admin"
    assert second.status_code == 403
    assert db_session.query(User).count() == 1


# ------------------------------------------------------------------
# C. /api/ml/run-daily-batch
# ------------------------------------------------------------------

@pytest.fixture
def batch_calls(monkeypatch):
    import main

    calls = []
    monkeypatch.setattr(main, "ml_daily_batch_task", lambda: calls.append(1))
    return calls


def test_ml_batch_requires_a_session(client, batch_calls):
    assert client.post("/api/ml/run-daily-batch").status_code == 401
    assert batch_calls == []


def test_ml_batch_rejects_non_admin(regular_client, batch_calls):
    assert regular_client.post("/api/ml/run-daily-batch").status_code == 403
    assert batch_calls == []


def test_ml_batch_runs_for_admin(admin_client, batch_calls):
    response = admin_client.post("/api/ml/run-daily-batch")

    assert response.status_code == 200, response.text
    assert batch_calls == [1]


# ------------------------------------------------------------------
# 3. Buka kunci oleh admin/pemilik
# ------------------------------------------------------------------

def test_admin_can_unlock_a_locked_user(admin_client, db_session):
    target = _make_user(db_session, "kasir_terkunci")
    _lock(admin_client, "kasir_terkunci")

    response = admin_client.post(f"/auth/users/{target.id}/unlock-login", headers=_via_proxy())

    assert response.status_code == 200, response.text
    assert service.count_recent_login_failures(db_session, "kasir_terkunci") == 0
    assert _login(admin_client, "kasir_terkunci", PIN).status_code == 200

    marker = (
        db_session.query(LoginActivity)
        .filter(LoginActivity.failure_reason == LOGIN_UNLOCK_REASON)
        .one()
    )
    assert marker.username_attempted == "kasir_terkunci"
    assert marker.user_id is None  # tidak tampil sebagai "masuk" di riwayat pengguna
    audit = db_session.query(AuditEvent).filter(AuditEvent.event_type == "LOGIN_UNLOCK").one()
    assert audit.event_data["actor_username"] == "admin_test"
    assert audit.event_data["target_username"] == "kasir_terkunci"
    assert audit.event_data["failed_attempts"] == LOGIN_FAILURE_LIMIT


def test_unlock_requires_admin_or_owner(regular_client, db_session):
    target = _make_user(db_session, "kasir_lain")

    assert regular_client.post(f"/auth/users/{target.id}/unlock-login").status_code == 403


def test_unlock_unknown_user_is_404(admin_client):
    response = admin_client.post("/auth/users/00000000-0000-0000-0000-000000000001/unlock-login")

    assert response.status_code == 404


# ------------------------------------------------------------------
# 4. Username tidak ada tetap memeriksa bcrypt
# ------------------------------------------------------------------

def test_unknown_username_runs_the_same_pin_check(client, db_session, monkeypatch):
    _make_user(db_session, "kasir_ada")
    checked = []
    real_verify = service.verify_pin
    monkeypatch.setattr(service, "verify_pin", lambda pin, hashed: checked.append(hashed) or real_verify(pin, hashed))

    assert _login(client, "kasir_ada", WRONG_PIN).status_code == 401
    assert _login(client, "kasir_tidak_ada", WRONG_PIN).status_code == 401

    assert len(checked) == 2
    assert checked[1] == service._dummy_pin_hash()


def test_dummy_hash_costs_the_same_as_a_real_pin_hash(monkeypatch):
    monkeypatch.undo()  # hash asli, bukan versi murah test
    assert service._dummy_pin_hash()[:7] == service.get_pin_hash("1234")[:7] == "$2b$12$"


# ------------------------------------------------------------------
# 5. Ganti PIN dan matikan 2FA
# ------------------------------------------------------------------

def test_change_password_failures_count_toward_the_lock(client, db_session, signed_in_as):
    user = _make_user(db_session, "pemilik_ganti_pin")
    signed_in_as(user)
    body = {"current_pin": WRONG_PIN, "new_pin": "135790"}

    for _ in range(4):
        assert client.post("/auth/change-password", json=body, headers=_via_proxy()).status_code == 401
    for _ in range(LOGIN_FAILURE_LIMIT - 4):
        assert _login(client, "pemilik_ganti_pin", WRONG_PIN).status_code == 401

    reasons = {row.failure_reason for row in db_session.query(LoginActivity).filter_by(user_id=user.id)}
    assert "change_password_invalid_pin" in reasons
    assert _login(client, "pemilik_ganti_pin", PIN).status_code == 429
    locked = client.post("/auth/change-password", json={**body, "current_pin": PIN}, headers=_via_proxy())
    assert locked.status_code == 429


def test_change_password_is_rate_limited_per_ip(client, db_session, signed_in_as):
    signed_in_as(_make_user(db_session, "pemilik_ganti_cepat"))
    body = {"current_pin": WRONG_PIN, "new_pin": "135790"}

    statuses = [client.post("/auth/change-password", json=body).status_code for _ in range(6)]

    assert statuses == [401] * 5 + [429]


def test_disable_2fa_error_does_not_say_which_factor_failed(client, db_session, signed_in_as):
    secret = pyotp.random_base32()
    user = _make_user(db_session, "pemilik_2fa_off", two_factor_secret=secret)
    signed_in_as(user)
    good_code = pyotp.TOTP(secret).now()
    wrong_code = "000000" if good_code != "000000" else "111111"

    wrong_pin = client.post("/auth/2fa/disable", json={"pin": WRONG_PIN, "code": good_code}, headers=_via_proxy())
    wrong_code_resp = client.post("/auth/2fa/disable", json={"pin": PIN, "code": wrong_code}, headers=_via_proxy())

    assert wrong_pin.status_code == wrong_code_resp.status_code == 401
    assert wrong_pin.json() == wrong_code_resp.json()
    reasons = [row.failure_reason for row in db_session.query(LoginActivity).filter_by(user_id=user.id)]
    assert reasons.count("2fa_disable_failed") == 2
    assert service.count_recent_login_failures(db_session, "pemilik_2fa_off") == 2


def test_disable_2fa_is_refused_while_locked(client, db_session, signed_in_as):
    secret = pyotp.random_base32()
    user = _make_user(db_session, "pemilik_2fa_locked", two_factor_secret=secret)
    _lock(client, "pemilik_2fa_locked")
    signed_in_as(user)

    response = client.post(
        "/auth/2fa/disable",
        json={"pin": PIN, "code": pyotp.TOTP(secret).now()},
        headers=_via_proxy(),
    )

    assert response.status_code == 429
    db_session.refresh(user)
    assert user.two_factor_enabled is True


def test_disable_2fa_is_rate_limited_per_ip(client, db_session, signed_in_as):
    signed_in_as(_make_user(db_session, "pemilik_2fa_cepat", two_factor_secret=pyotp.random_base32()))
    body = {"pin": WRONG_PIN, "code": "000000"}

    statuses = [client.post("/auth/2fa/disable", json=body).status_code for _ in range(6)]

    assert statuses == [401] * 5 + [429]


# ------------------------------------------------------------------
# 11. Pengosongan hitungan
# ------------------------------------------------------------------

def test_another_users_success_does_not_reset_the_count(client, db_session):
    _make_user(db_session, "kasir_korban")
    _make_user(db_session, "kasir_tetangga")
    _lock(client, "kasir_korban")

    assert _login(client, "kasir_tetangga", PIN).status_code == 200
    assert _login(client, "kasir_korban", PIN).status_code == 429


def test_successful_2fa_step_resets_the_count(client, db_session):
    secret = pyotp.random_base32()
    _make_user(db_session, "pemilik_2fa_reset", two_factor_secret=secret)
    for _ in range(LOGIN_FAILURE_LIMIT - 1):
        assert _login(client, "pemilik_2fa_reset", WRONG_PIN).status_code == 401

    challenge = _login(client, "pemilik_2fa_reset", PIN).json()["challenge_token"]
    assert service.count_recent_login_failures(db_session, "pemilik_2fa_reset") == LOGIN_FAILURE_LIMIT - 1
    verified = client.post(
        "/auth/login/verify-2fa",
        json={"challenge_token": challenge, "code": pyotp.TOTP(secret).now()},
        headers=_via_proxy(),
    )
    assert verified.status_code == 200, verified.text
    rows = db_session.query(LoginActivity).filter_by(username_attempted="pemilik_2fa_reset", status=LoginStatus.SUCCESS)
    assert rows.count() == 1

    # Tanpa pengosongan, percobaan kedua di sini sudah 429.
    for _ in range(LOGIN_FAILURE_LIMIT - 1):
        assert _login(client, "pemilik_2fa_reset", WRONG_PIN).status_code == 401
