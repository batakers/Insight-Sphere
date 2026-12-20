"""Batas percobaan gagal per username dan IP di riwayat masuk.

- Setelah `LOGIN_FAILURE_LIMIT` percobaan gagal untuk username yang sama dalam
  `LOGIN_FAILURE_WINDOW_MINUTES`, `/auth/login` menjawab 429, dari IP mana pun.
  Ini menahan tebak PIN yang disebar ke banyak IP.
- Login yang berhasil mengosongkan hitungan.
- Jawabannya sama persis, ada atau tidak ada user-nya (tidak bisa menebak akun).
- Riwayat masuk menyimpan IP yang dipercaya (lihat `core.client_ip`).
"""
from datetime import timedelta

import bcrypt
import pyotp
import pytest

from core.base_model import get_utc_now
from core.client_ip import CLIENT_IP_HEADER, PROXY_SECRET_HEADER
from core.config import settings
from domains.identity import service
from domains.identity.constants import (
    LOGIN_FAILURE_LIMIT,
    LOGIN_FAILURE_WINDOW_MINUTES,
    LOGIN_LOCKED_REASON,
)
from domains.identity.models import LoginActivity, LoginStatus
from domains.identity.schemas import RoleEnum, UserCreate

PIN = "4826"
WRONG_PIN = "0000"
SECRET = "test-proxy-secret-0123456789abcdef"
LOCKED_DETAIL = "Terlalu banyak percobaan masuk yang gagal. Tunggu 15 menit, lalu coba lagi."


@pytest.fixture(autouse=True)
def _proxy_and_fresh_limits(monkeypatch):
    """Rahasia proxy aktif, dan batas per IP (5/menit) dikosongkan tiap test."""
    from domains.identity import router as identity_router

    monkeypatch.setattr(settings, "PROXY_SHARED_SECRET", SECRET)
    # Hash PIN murah untuk user test: tiap PIN salah memanggil bcrypt.
    monkeypatch.setattr(
        service,
        "get_pin_hash",
        lambda pin: bcrypt.hashpw(pin.encode("utf-8"), bcrypt.gensalt(rounds=4)).decode("utf-8"),
    )
    dummy = bcrypt.hashpw(b"dummy-pin", bcrypt.gensalt(rounds=4)).decode("utf-8")
    monkeypatch.setattr(service, "_dummy_pin_hash", lambda: dummy)
    identity_router.limiter.reset()
    yield
    identity_router.limiter.reset()


_ip_counter = iter(range(1, 10_000))


def _fresh_ip():
    """IP berbeda tiap percobaan, supaya hanya batas per username yang diuji."""
    n = next(_ip_counter)
    return f"198.51.{n // 250}.{n % 250 + 1}"


def _via_proxy(ip=None):
    return {PROXY_SECRET_HEADER: SECRET, CLIENT_IP_HEADER: ip or _fresh_ip()}


def _login(client, username, pin, ip=None):
    return client.post("/auth/login", data={"username": username, "password": pin}, headers=_via_proxy(ip))


def _make_user(db_session, username, two_factor_secret=None):
    user = service.create_user(
        db_session,
        UserCreate(username=username, pin=PIN, role=RoleEnum.ADMIN, full_name=username),
    )
    if two_factor_secret:
        user.two_factor_secret = two_factor_secret
        user.two_factor_enabled = True
        db_session.commit()
    return user


def _fail(client, username, times):
    statuses = [_login(client, username, WRONG_PIN).status_code for _ in range(times)]
    assert statuses == [401] * times, statuses


def test_username_is_locked_after_failures_from_different_ips(client, db_session):
    _make_user(db_session, "kasir_lock")
    _fail(client, "kasir_lock", LOGIN_FAILURE_LIMIT)

    # PIN benar pun ditolak selama terkunci, dan dari IP baru.
    response = _login(client, "kasir_lock", PIN)

    assert response.status_code == 429, response.text
    assert response.json() == {"detail": LOCKED_DETAIL}
    assert response.headers["Retry-After"] == str(LOGIN_FAILURE_WINDOW_MINUTES * 60)


def test_lock_message_follows_accept_language(client, db_session):
    _fail(client, "ghost_lock_en", LOGIN_FAILURE_LIMIT)

    response = client.post(
        "/auth/login",
        data={"username": "ghost_lock_en", "password": PIN},
        headers={**_via_proxy(), "Accept-Language": "en"},
    )

    assert response.status_code == 429
    assert response.json()["detail"] == "Too many failed sign-in attempts. Wait 15 minutes, then try again."


def test_one_failure_short_of_the_limit_still_signs_in(client, db_session):
    _make_user(db_session, "kasir_almost")
    _fail(client, "kasir_almost", LOGIN_FAILURE_LIMIT - 1)

    assert _login(client, "kasir_almost", PIN).status_code == 200


def test_successful_login_resets_the_count(client, db_session):
    _make_user(db_session, "kasir_reset")
    _fail(client, "kasir_reset", LOGIN_FAILURE_LIMIT - 1)
    assert _login(client, "kasir_reset", PIN).status_code == 200

    # Tanpa reset, percobaan kedua di sini sudah 429.
    _fail(client, "kasir_reset", LOGIN_FAILURE_LIMIT)
    assert _login(client, "kasir_reset", PIN).status_code == 429


def test_failures_older_than_the_window_do_not_count(client, db_session):
    _make_user(db_session, "kasir_old_failures")
    long_ago = get_utc_now() - timedelta(minutes=LOGIN_FAILURE_WINDOW_MINUTES + 1)
    for _ in range(LOGIN_FAILURE_LIMIT + 5):
        db_session.add(
            LoginActivity(
                username_attempted="kasir_old_failures",
                status=LoginStatus.FAILED,
                failure_reason="invalid_pin",
                ip_address="198.51.100.1",
                timestamp=long_ago,
            )
        )
    db_session.commit()

    assert _login(client, "kasir_old_failures", PIN).status_code == 200


def test_other_usernames_are_not_locked(client, db_session):
    _make_user(db_session, "kasir_neighbour")
    _fail(client, "kasir_target", LOGIN_FAILURE_LIMIT)

    assert _login(client, "kasir_neighbour", PIN).status_code == 200


def test_unknown_username_gets_the_same_answers(client, db_session):
    _make_user(db_session, "kasir_exists")

    known_401 = _login(client, "kasir_exists", WRONG_PIN)
    unknown_401 = _login(client, "kasir_missing", WRONG_PIN)
    assert known_401.status_code == unknown_401.status_code == 401
    assert known_401.json() == unknown_401.json()

    _fail(client, "kasir_exists", LOGIN_FAILURE_LIMIT - 1)
    _fail(client, "kasir_missing", LOGIN_FAILURE_LIMIT - 1)
    known_429 = _login(client, "kasir_exists", PIN)
    unknown_429 = _login(client, "kasir_missing", PIN)

    assert known_429.status_code == unknown_429.status_code == 429
    assert known_429.json() == unknown_429.json()
    assert known_429.headers.get("Retry-After") == unknown_429.headers.get("Retry-After")
    assert known_429.headers.get("WWW-Authenticate") == unknown_429.headers.get("WWW-Authenticate")


def test_blocked_attempts_are_recorded_but_do_not_extend_the_lock(client, db_session):
    user = _make_user(db_session, "kasir_blocked_rows")
    _fail(client, "kasir_blocked_rows", LOGIN_FAILURE_LIMIT)
    for _ in range(3):
        assert _login(client, "kasir_blocked_rows", PIN).status_code == 429

    blocked = (
        db_session.query(LoginActivity)
        .filter(
            LoginActivity.username_attempted == "kasir_blocked_rows",
            LoginActivity.failure_reason == LOGIN_LOCKED_REASON,
        )
        .all()
    )
    assert len(blocked) == 3
    assert all(row.user_id == user.id and row.status == LoginStatus.FAILED for row in blocked)
    assert service.count_recent_login_failures(db_session, "kasir_blocked_rows") == LOGIN_FAILURE_LIMIT


def test_correct_pin_awaiting_2fa_is_not_a_failure(client, db_session):
    _make_user(db_session, "admin_2fa_pin_ok", two_factor_secret=pyotp.random_base32())

    for _ in range(LOGIN_FAILURE_LIMIT + 1):
        response = _login(client, "admin_2fa_pin_ok", PIN)
        assert response.status_code == 200
        assert response.json()["requires_2fa"] is True


def test_wrong_2fa_codes_count_and_lock_the_code_step(client, db_session):
    secret = pyotp.random_base32()
    _make_user(db_session, "admin_2fa_guess", two_factor_secret=secret)
    challenge = _login(client, "admin_2fa_guess", PIN).json()["challenge_token"]
    good_code = pyotp.TOTP(secret).now()
    wrong_code = "000000" if good_code != "000000" else "111111"

    for _ in range(LOGIN_FAILURE_LIMIT):
        wrong = client.post(
            "/auth/login/verify-2fa",
            json={"challenge_token": challenge, "code": wrong_code},
            headers=_via_proxy(),
        )
        assert wrong.status_code == 401, wrong.text

    locked = client.post(
        "/auth/login/verify-2fa",
        json={"challenge_token": challenge, "code": good_code},
        headers=_via_proxy(),
    )
    assert locked.status_code == 429, locked.text
    assert locked.json() == {"detail": LOCKED_DETAIL}
    # Langkah PIN ikut terkunci untuk username itu.
    assert _login(client, "admin_2fa_guess", PIN).status_code == 429


# ------------------------------------------------------------------
# IP di riwayat masuk
# ------------------------------------------------------------------

def _last_row(db_session, username):
    return (
        db_session.query(LoginActivity)
        .filter(LoginActivity.username_attempted == username)
        .order_by(LoginActivity.timestamp.desc())
        .first()
    )


def test_login_history_stores_the_trusted_client_ip(client, db_session):
    _make_user(db_session, "kasir_history_ip")

    response = client.post(
        "/auth/login",
        data={"username": "kasir_history_ip", "password": PIN},
        headers={**_via_proxy("203.0.113.7"), "X-Forwarded-For": "198.51.100.66"},
    )

    assert response.status_code == 200, response.text
    row = _last_row(db_session, "kasir_history_ip")
    assert row.status == LoginStatus.SUCCESS
    assert row.ip_address == "203.0.113.7"


@pytest.mark.parametrize(
    "headers",
    [
        {"X-Forwarded-For": "198.51.100.66"},
        {CLIENT_IP_HEADER: "198.51.100.67"},
        {PROXY_SECRET_HEADER: "wrong-secret", CLIENT_IP_HEADER: "198.51.100.68"},
    ],
    ids=["x-forwarded-for", "no-secret", "wrong-secret"],
)
def test_login_history_ignores_forged_ips(client, db_session, headers):
    client.post("/auth/login", data={"username": "kasir_forged_ip", "password": WRONG_PIN}, headers=headers)

    row = _last_row(db_session, "kasir_forged_ip")
    assert row.ip_address == "testclient"  # peer TestClient
