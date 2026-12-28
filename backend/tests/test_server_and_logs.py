"""Server dan log tidak membocorkan rahasia atau tautan sekali pakai (SPEC 4.12, T12-09)."""
import logging
import re
import smtplib
import threading
from pathlib import Path
from unittest.mock import MagicMock

import pytest
from pydantic import ValidationError

from core import client_ip
from core.config import Settings, settings
from core.database import engine, get_db
from core.email import EmailService, report_email_status
from core.log_filter import HideTokensFilter, hide_tokens
from domains.identity import mirror_service, service
from domains.identity.models import MirrorSession, User
from domains.identity.router import _issue_access_token
from domains.identity.schemas import RoleEnum, UserCreate, UserUpdate
from domains.observability.models import AuditEvent
from main import app
from tests.conftest_values import TEST_PIN

REPO_ROOT = Path(__file__).resolve().parents[2]
LINK = "https://toko.test/reset-password/tautan-rahasia-123"


# ---- Email ----

def _send(monkeypatch, app_env):
    monkeypatch.setattr(settings, "APP_ENV", app_env)
    monkeypatch.setattr(settings, "SMTP_HOST", None)
    return EmailService.send("dewi@toko.test", "Reset PIN", f"Buka {LINK}")


@pytest.mark.parametrize("app_env", ["production", "staging"])
def test_a_live_server_never_logs_an_unsent_email(monkeypatch, caplog, app_env):
    with caplog.at_level(logging.DEBUG):
        sent = _send(monkeypatch, app_env)

    assert sent is False
    assert "Reset PIN" in caplog.text
    assert "tautan-rahasia" not in caplog.text
    assert "dewi@toko.test" not in caplog.text


def test_development_still_prints_the_email(monkeypatch, caplog):
    assert _send(monkeypatch, "development") is True
    assert LINK in caplog.text


@pytest.mark.parametrize("refusal", [
    None,
    smtplib.SMTPRecipientsRefused({"dewi@toko.test": (550, b"unknown")}),
    smtplib.SMTPAuthenticationError(535, b"no"),
])
def test_a_sent_or_refused_email_is_logged_without_its_address(monkeypatch, caplog, refusal):
    for name, value in {"SMTP_HOST": "smtp.toko.test", "SMTP_USER": "toko", "SMTP_PASSWORD": "x"}.items():
        monkeypatch.setattr(settings, name, value)
    server = MagicMock()
    server.__enter__.return_value.send_message.side_effect = refusal
    monkeypatch.setattr(smtplib, "SMTP", lambda *_, **__: server)
    monkeypatch.setattr(smtplib, "SMTP_SSL", lambda *_, **__: server)

    with caplog.at_level(logging.INFO):
        assert EmailService.send("dewi@toko.test", "Reset PIN", LINK) is (refusal is None)

    assert "Reset PIN" in caplog.text
    assert "dewi@toko.test" not in caplog.text and "tautan-rahasia" not in caplog.text
    if refusal is not None:
        assert type(refusal).__name__ in caplog.text


@pytest.mark.parametrize("app_env,warned", [("production", True), ("staging", True), ("development", False)])
def test_a_live_server_without_smtp_says_so_at_start(monkeypatch, caplog, app_env, warned):
    monkeypatch.setattr(settings, "APP_ENV", app_env)
    monkeypatch.setattr(settings, "SMTP_HOST", None)

    report_email_status()

    assert ("SMTP" in caplog.text) is warned


# ---- Pengaturan ----

LIVE = {
    "APP_ENV": "production",
    "DATABASE_URL": "postgresql+psycopg2://toko:sandi-database@db.internal/pos",
    "SECRET_KEY": "k" * 48,
    "FRONTEND_URL": "https://toko.test",
    "PROXY_SHARED_SECRET": "rahasia-proxy-" + "p" * 32,
    "SMTP_PASSWORD": "sandi-email",
    "FONNTE_TOKEN": "token-fonnte",
}
SECRETS = ("sandi-database", "k" * 48, "rahasia-proxy", "sandi-email", "token-fonnte")


def test_the_example_key_is_refused_on_a_live_server():
    with pytest.raises(ValidationError, match="example value: SECRET_KEY"):
        Settings(_env_file=None, **{**LIVE, "SECRET_KEY": "replace-with-48-plus-random-url-safe-characters"})


def test_the_example_file_ships_no_key():
    example = (REPO_ROOT / ".env.example").read_text(encoding="utf-8")

    assert re.search(r"^SECRET_KEY=$", example, re.M)


def test_settings_do_not_print_their_secrets():
    text = repr(Settings(_env_file=None, **LIVE))

    assert "https://toko.test" in text
    assert not [secret for secret in SECRETS if secret in text]


def test_a_failed_start_does_not_print_the_secrets():
    with pytest.raises(ValidationError) as failed:
        Settings(_env_file=None, **{**LIVE, "FRONTEND_URL": ""})

    assert "FRONTEND_URL" in str(failed.value)
    assert not [secret for secret in SECRETS if secret in str(failed.value)]


def test_docker_compose_has_no_password_and_stays_on_this_computer():
    compose = (REPO_ROOT / "docker-compose.yml").read_text(encoding="utf-8")

    assert "rahasia" not in compose
    assert re.search(r"POSTGRES_PASSWORD: \$\{POSTGRES_PASSWORD:\?", compose)
    ports = re.findall(r'^\s*- "([\d.:]+)"$', compose, re.M)
    assert ports == ["127.0.0.1:5433:5432", "127.0.0.1:8000:8000"]


# ---- Database ----

def test_database_errors_do_not_carry_the_values():
    assert engine.hide_parameters is True


# ---- Tautan sekali pakai di log ----

@pytest.mark.parametrize("path", [
    "/auth/invite-preview", "/auth/accept-invite", "/auth/reset-password", "/receipts",
])
def test_tokens_in_an_address_are_hidden(path):
    assert hide_tokens(f"{path}/tautan-rahasia-123?x=1") == f"{path}/***?x=1"
    assert hide_tokens("/auth/users/12") == "/auth/users/12"


def test_the_access_log_hides_tokens():
    logger = logging.getLogger("uvicorn.access")
    assert any(isinstance(item, HideTokensFilter) for item in logger.filters)

    record = logger.makeRecord(
        logger.name, logging.INFO, __file__, 1, '%s - "%s %s HTTP/%s" %d',
        ("127.0.0.1:5", "GET", "/auth/invite-preview/tautan-rahasia-123", "1.1", 200), None,
    )
    assert logger.filter(record)
    assert record.getMessage() == '127.0.0.1:5 - "GET /auth/invite-preview/*** HTTP/1.1" 200'


def test_every_public_address_with_a_secret_is_hidden():
    """Endpoint baru tanpa login yang membawa kode di alamatnya harus ikut disamarkan."""
    open_paths = [path for path in app.openapi()["paths"] if re.search(r"\{(token|code)\}", path)]

    assert len(open_paths) == 4, open_paths
    for path in open_paths:
        assert hide_tokens(re.sub(r"\{[^}]*\}", "rahasia", path)).endswith("/***"), path


@pytest.mark.parametrize("path", ["/auth/invite-preview/tautan-rahasia-123", "/receipts/tautan-rahasia-123"])
def test_a_wrong_proxy_secret_is_logged_without_the_token(client, monkeypatch, caplog, path):
    monkeypatch.setattr(client_ip, "_last_mismatch_warning", None)

    client.get(path, headers={client_ip.PROXY_SECRET_HEADER: "rahasia-lama"})

    written = [record.getMessage() for record in caplog.records if record.name != "httpx"]  # httpx: klien test ini
    assert any("does not match PROXY_SHARED_SECRET" in line for line in written)
    assert not [line for line in written if "tautan-rahasia" in line]


def test_an_unexpected_error_is_logged_without_the_token(client, monkeypatch, caplog):
    monkeypatch.setattr(service, "get_invite_preview", lambda *_: 1 / 0)

    with pytest.raises(ZeroDivisionError):  # TestClient meneruskannya; server menjawab 500
        client.get("/auth/invite-preview/tautan-rahasia-123")

    assert "Unhandled exception" in caplog.text
    assert "tautan-rahasia" not in caplog.text


# ---- Undangan ----

def _user(db, username, role=RoleEnum.ADMIN, email=None):
    return service.create_user(
        db, UserCreate(username=username, pin=TEST_PIN, role=role, full_name=username, email=email)
    )


def _join(client, invite):
    return client.post(f"/auth/accept-invite/{invite.token}", json={"username": "pemilik_baru", "pin": TEST_PIN})


def test_an_email_that_got_an_account_after_the_invite_is_refused_clearly(client, db_session):
    admin = _user(db_session, "admin_uji")
    invite = service.create_invite(
        db_session, email="dewi@toko.test", role="owner", invited_by=admin.id, full_name="Dewi", store_nbr=None
    )
    _user(db_session, "dewi", RoleEnum.OWNER, email="Dewi@toko.test")

    response = _join(client, invite)

    assert response.status_code == 409
    assert response.json()["detail"]["code"] == "EMAIL_SUDAH_DIPAKAI"
    db_session.refresh(invite)
    assert invite.accepted is False


# ---- Mode Cermin ----

@pytest.fixture
def mirroring(client, db_session):
    """Admin yang sedang Mode Cermin: (user, header sesinya)."""
    admin = _user(db_session, "admin_uji")
    admin.two_factor_enabled = True
    db_session.commit()
    headers = {"Authorization": f"Bearer {_issue_access_token(admin)['access_token']}"}
    started = client.post("/auth/mirror", json={"target_role": "owner"}, headers=headers)
    assert started.status_code == 201, started.text
    return admin, headers


def _blocked(db):
    return db.query(AuditEvent).filter(AuditEvent.event_type == mirror_service.EVENT_MIRROR_BLOCKED).all()


HOLD_PATH = "/__test/mirror-hold"
seen: dict = {}


@app.post(HOLD_PATH, include_in_schema=False)
async def _look_at_the_open_sessions():
    seen["during_request"] = seen["open"]
    seen["loop_thread"] = threading.get_ident()
    return {}


def test_the_mirror_check_gives_its_connection_back_before_the_request_runs(client, db_session, mirroring):
    admin, headers = mirroring
    mirror_service.end_active_session(db_session, user=admin)
    seen.update(open=0, check_thread=None)

    def counted():
        seen["open"] += 1
        seen["check_thread"] = threading.get_ident()
        try:
            yield db_session
        finally:
            seen["open"] -= 1

    app.dependency_overrides[get_db] = counted

    assert client.post(HOLD_PATH, headers=headers).status_code == 200
    assert seen["during_request"] == 0
    assert seen["check_thread"] not in (None, seen["loop_thread"])


def test_a_session_that_ended_cannot_write_audit_rows(client, db_session, mirroring):
    admin, headers = mirroring
    admin.token_version += 1
    db_session.commit()

    response = client.patch("/auth/me", json={"full_name": "Orang Lain"}, headers=headers)

    assert response.status_code == 401
    assert _blocked(db_session) == []


def test_blocked_writes_are_noted_a_limited_number_of_times(client, db_session, mirroring, monkeypatch):
    _, headers = mirroring
    monkeypatch.setattr(mirror_service, "MAX_BLOCKED_ROWS", 3)

    answers = [client.post("/x" * 400, headers=headers).status_code for _ in range(5)]
    client.post("/auth/reset-password/tautan-rahasia-123", json={}, headers=headers)

    assert answers == [403] * 5
    rows = _blocked(db_session)
    assert len(rows) == 3
    assert max(len(row.event_data["path"]) for row in rows) <= 200


def test_a_blocked_address_is_noted_without_its_token(client, db_session, mirroring):
    _, headers = mirroring

    assert client.post("/auth/reset-password/tautan-rahasia-123", json={}, headers=headers).status_code == 403

    assert [row.event_data["path"] for row in _blocked(db_session)] == ["/auth/reset-password/***"]


@pytest.mark.parametrize("how", ["pin", "deactivated", "role"])
def test_mirror_mode_ends_with_the_session(db_session, mirroring, how):
    admin, _ = mirroring
    other = _user(db_session, "admin_lain")
    if how == "pin":
        service.set_new_pin(db_session, admin, "538261")
        db_session.commit()
    elif how == "deactivated":
        service.soft_delete_user(db_session, admin.id, other)
    else:
        service.update_user(db_session, admin.id, UserUpdate(role=RoleEnum.OWNER), actor=other, confirmed=True)

    ended = db_session.query(MirrorSession).filter_by(actor_user_id=admin.id).one()
    assert ended.ended_at is not None
    assert ended.end_reason == mirror_service.END_REASON_SIGNED_OUT
    assert db_session.query(User).filter_by(id=admin.id).one().token_version > 0
