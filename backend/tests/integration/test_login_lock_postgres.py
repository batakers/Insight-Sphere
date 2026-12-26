"""Kunci per username tetap tepat saat percobaan datang serentak (Postgres sungguhan).

Review keamanan 21 Des: 60 PIN salah serentak di Postgres, 22 sampai ke bcrypt.
Sekarang cek kunci → periksa PIN → catat dijalankan berurutan per username lewat
`pg_advisory_xact_lock`, jadi paling banyak LOGIN_FAILURE_LIMIT yang diperiksa.
"""

from __future__ import annotations

import threading
import time
from concurrent.futures import ThreadPoolExecutor

import bcrypt
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker

from core.client_ip import CLIENT_IP_HEADER, PROXY_SECRET_HEADER
from core.config import settings
from core.database import get_db
from domains.identity import service
from domains.identity.constants import LOGIN_LOCKED_REASON
from domains.identity.models import LoginActivity, LoginStatus, User
from tests.conftest_values import LOGIN_FAILURE_LIMIT

SECRET = "pytest-proxy-secret-0123456789abcdef"
CONCURRENT_ATTEMPTS = 40


@pytest.fixture
def pg_app(integration_engine, monkeypatch):
    """`main.app` dengan get_db ke database integrasi; satu sesi per permintaan."""
    from domains.identity import router as identity_router
    from main import app

    engine = create_engine(integration_engine.url, pool_size=CONCURRENT_ATTEMPTS + 5, pool_pre_ping=True)
    SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)

    def override_get_db():
        db = SessionLocal()
        try:
            yield db
        finally:
            db.close()

    monkeypatch.setattr(settings, "PROXY_SHARED_SECRET", SECRET)
    app.dependency_overrides[get_db] = override_get_db
    identity_router.limiter.reset()
    try:
        yield app, SessionLocal
    finally:
        app.dependency_overrides.pop(get_db, None)
        identity_router.limiter.reset()
        with engine.begin() as conn:
            conn.execute(text("DELETE FROM login_activities WHERE username_attempted LIKE 'pg\\_lock\\_%'"))
            conn.execute(text("DELETE FROM users WHERE username LIKE 'pg\\_lock\\_%'"))
        engine.dispose()


def _slow_pin_checks(monkeypatch):
    """Hitung pemeriksaan PIN dan perlebar jendela balapan seperti bcrypt sungguhan."""
    checks = []
    guard = threading.Lock()
    real_verify = service.verify_pin

    def counting_verify(pin, hashed):
        with guard:
            checks.append(pin)
        time.sleep(0.05)
        return real_verify(pin, hashed)

    monkeypatch.setattr(service, "verify_pin", counting_verify)
    return checks


def _hammer(app, username):
    def attempt(n):
        # Tanpa `with`: lifespan (scheduler) tidak perlu jalan untuk tiap klien.
        client = TestClient(app)
        response = client.post(
            "/auth/login",
            data={"username": username, "password": "0000"},
            headers={PROXY_SECRET_HEADER: SECRET, CLIENT_IP_HEADER: f"198.19.{n // 250}.{n % 250 + 1}"},
        )
        return response.status_code

    with ThreadPoolExecutor(max_workers=CONCURRENT_ATTEMPTS) as pool:
        return list(pool.map(attempt, range(CONCURRENT_ATTEMPTS)))


@pytest.mark.parametrize("existing_user", [True, False], ids=["known", "unknown"])
def test_concurrent_wrong_pins_check_at_most_the_limit(pg_app, monkeypatch, existing_user):
    app, SessionLocal = pg_app
    username = "pg_lock_known" if existing_user else "pg_lock_unknown"
    if existing_user:
        with SessionLocal() as db:
            db.add(
                User(
                    username=username,
                    pin_hash=bcrypt.hashpw(b"482615", bcrypt.gensalt(rounds=4)).decode(),
                    role="owner",
                    full_name=username,
                    is_active=True,
                )
            )
            db.commit()
    monkeypatch.setattr(service, "_dummy_pin_hash", lambda: bcrypt.hashpw(b"x", bcrypt.gensalt(rounds=4)).decode())
    checks = _slow_pin_checks(monkeypatch)

    statuses = _hammer(app, username)

    assert len(checks) <= LOGIN_FAILURE_LIMIT, f"{len(checks)} PIN checks reached bcrypt"
    assert statuses.count(401) == LOGIN_FAILURE_LIMIT
    assert statuses.count(429) == CONCURRENT_ATTEMPTS - LOGIN_FAILURE_LIMIT
    with SessionLocal() as db:
        rows = db.query(LoginActivity).filter(LoginActivity.username_attempted == username).all()
    assert sum(r.failure_reason == LOGIN_LOCKED_REASON for r in rows) == CONCURRENT_ATTEMPTS - LOGIN_FAILURE_LIMIT
    assert sum(r.status == LoginStatus.FAILED for r in rows) == CONCURRENT_ATTEMPTS


def test_advisory_lock_is_a_no_op_outside_postgres():
    from domains.identity import repository

    class FakeDialect:
        name = "sqlite"

    class FakeBind:
        dialect = FakeDialect()

    class FakeSession:
        executed = []

        def get_bind(self):
            return FakeBind()

        def execute(self, *args, **kwargs):  # pragma: no cover - must not be called
            self.executed.append(args)

    session = FakeSession()
    repository.lock_login_attempts(session, "anyone")
    assert session.executed == []


def test_concurrent_forgot_pin_requests_send_one_email(pg_app, monkeypatch):
    _, SessionLocal = pg_app
    sent = []
    monkeypatch.setattr(service, "send_password_reset_email", lambda to, token: sent.append(token))
    email = "pg_lock_lupa@example.com"
    with SessionLocal() as db:
        db.add(User(username="pg_lock_lupa", pin_hash="x", role="owner", email=email, is_active=True))
        db.commit()

    def ask(_):
        with SessionLocal() as db:
            service.request_pin_reset(db, email)

    with ThreadPoolExecutor(max_workers=8) as pool:
        list(pool.map(ask, range(8)))

    assert len(sent) == 1
