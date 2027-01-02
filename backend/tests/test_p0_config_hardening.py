import re
from pathlib import Path

import pytest
from pydantic import ValidationError

from core.config import Settings


BACKEND_ROOT = Path(__file__).resolve().parent.parent


def _clear_runtime_env(monkeypatch: pytest.MonkeyPatch) -> None:
    for key in (
        "APP_ENV",
        "ENVIRONMENT",
        "NODE_ENV",
        "DATABASE_URL",
        "SECRET_KEY",
        "FRONTEND_URL",
        "PROXY_SHARED_SECRET",
    ):
        monkeypatch.delenv(key, raising=False)


def test_development_config_uses_explicit_dev_defaults(monkeypatch: pytest.MonkeyPatch) -> None:
    _clear_runtime_env(monkeypatch)

    settings = Settings(_env_file=None)

    assert settings.APP_ENV == "development"
    assert settings.DATABASE_URL
    assert settings.SECRET_KEY
    assert settings.FRONTEND_URL


def test_production_config_requires_runtime_values(monkeypatch: pytest.MonkeyPatch) -> None:
    _clear_runtime_env(monkeypatch)

    with pytest.raises(ValidationError) as exc_info:
        Settings(APP_ENV="production", _env_file=None)

    message = str(exc_info.value)
    assert "DATABASE_URL" in message
    assert "SECRET_KEY" in message
    assert "FRONTEND_URL" in message


def test_production_config_rejects_development_defaults(monkeypatch: pytest.MonkeyPatch) -> None:
    _clear_runtime_env(monkeypatch)

    with pytest.raises(ValidationError) as exc_info:
        Settings(
            APP_ENV="production",
            DATABASE_URL="postgresql://postgres:root@localhost:5433/pos_cerdas_db",
            SECRET_KEY="supersecretkey123",
            FRONTEND_URL="http://localhost:3000",
            _env_file=None,
        )

    assert "development default" in str(exc_info.value)


def test_email_service_does_not_use_placeholder_sender() -> None:
    source = (BACKEND_ROOT / "core" / "email.py").read_text(encoding="utf-8")

    assert "noreply@example.com" not in source

def test_production_config_rejects_short_secret_key(monkeypatch: pytest.MonkeyPatch) -> None:
    _clear_runtime_env(monkeypatch)

    with pytest.raises(ValidationError) as exc_info:
        Settings(
            APP_ENV="production",
            DATABASE_URL="postgresql://prod-db.internal:5432/pos",
            SECRET_KEY="short_key",
            FRONTEND_URL="https://app.example.com",
            _env_file=None,
        )

    message = str(exc_info.value)
    assert "SECRET_KEY too short" in message


def test_staging_config_requires_runtime_values(monkeypatch: pytest.MonkeyPatch) -> None:
    _clear_runtime_env(monkeypatch)

    with pytest.raises(ValidationError) as exc_info:
        Settings(APP_ENV="staging", _env_file=None)

    message = str(exc_info.value)
    assert "DATABASE_URL" in message
    assert "SECRET_KEY" in message
    assert "FRONTEND_URL" in message


def test_bare_postgresql_url_is_pinned_to_psycopg2(monkeypatch: pytest.MonkeyPatch) -> None:
    # SQLAlchemy 2.1 memakai psycopg 3 untuk `postgresql://`, padahal yang
    # terpasang psycopg2. Connection string Neon/Render ditulis tanpa driver.
    _clear_runtime_env(monkeypatch)

    settings = Settings(
        DATABASE_URL="postgresql://user:pass@db.example.com:5432/pos?sslmode=require",
        _env_file=None,
    )

    assert settings.DATABASE_URL == (
        "postgresql+psycopg2://user:pass@db.example.com:5432/pos?sslmode=require"
    )


def test_postgres_scheme_alias_is_pinned_to_psycopg2(monkeypatch: pytest.MonkeyPatch) -> None:
    _clear_runtime_env(monkeypatch)

    settings = Settings(DATABASE_URL="postgres://user:pass@db.example.com/pos", _env_file=None)

    assert settings.DATABASE_URL == "postgresql+psycopg2://user:pass@db.example.com/pos"


@pytest.mark.parametrize(
    "url",
    [
        "postgresql+psycopg2://user:pass@db.example.com/pos",
        "postgresql+psycopg://user:pass@db.example.com/pos",
        "sqlite:///:memory:",
    ],
)
def test_database_url_with_explicit_driver_is_kept(
    monkeypatch: pytest.MonkeyPatch, url: str
) -> None:
    _clear_runtime_env(monkeypatch)

    assert Settings(DATABASE_URL=url, _env_file=None).DATABASE_URL == url


def test_development_default_database_url_uses_psycopg2_on_port_5433(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from sqlalchemy.engine import make_url

    _clear_runtime_env(monkeypatch)

    url = make_url(Settings(_env_file=None).DATABASE_URL)

    assert url.drivername == "postgresql+psycopg2"
    assert url.port == 5433


# ---- PROXY_SHARED_SECRET (batas login per IP browser) ----

VALID_PRODUCTION = {
    "DATABASE_URL": "postgresql://prod-db.internal:5432/pos",
    "SECRET_KEY": "s" * 48,
    "FRONTEND_URL": "https://app.example.com",
}


@pytest.mark.parametrize("app_env", ["production", "staging"])
@pytest.mark.parametrize("secret", ["", "p" * 31, "p" * 32], ids=["missing", "short", "long"])
def test_production_starts_whatever_the_proxy_shared_secret(
    monkeypatch: pytest.MonkeyPatch, app_env: str, secret: str
) -> None:
    # Tidak menolak menyala: tanpa rahasia (atau terlalu pendek) backend memakai IP
    # pengirim dan mencatat CRITICAL saat start (lihat core.client_ip).
    _clear_runtime_env(monkeypatch)

    settings = Settings(APP_ENV=app_env, **VALID_PRODUCTION, PROXY_SHARED_SECRET=secret, _env_file=None)

    assert settings.PROXY_SHARED_SECRET == secret


def test_development_allows_an_empty_proxy_shared_secret(monkeypatch: pytest.MonkeyPatch) -> None:
    _clear_runtime_env(monkeypatch)

    assert Settings(_env_file=None).PROXY_SHARED_SECRET == ""


def test_the_server_migrates_before_starting() -> None:
    start = (BACKEND_ROOT / "scripts" / "start_server.sh").read_text(encoding="utf-8")
    assert start.index("alembic upgrade head") < start.index("uvicorn main:app")
    assert "set -e" in start


def test_the_image_never_contains_secrets_and_workflows_only_read() -> None:
    ignored = (BACKEND_ROOT / ".dockerignore").read_text(encoding="utf-8").splitlines()
    assert {".env", ".env.*"} <= set(ignored)
    for workflow in (BACKEND_ROOT.parent / ".github" / "workflows").glob("*.yml"):
        assert "\npermissions:\n  contents: read\n" in workflow.read_text(encoding="utf-8"), workflow.name


def test_the_demo_reset_starts_just_after_midnight_wib() -> None:
    workflow = (BACKEND_ROOT.parent / ".github" / "workflows" / "demo-data.yml").read_text(encoding="utf-8")
    minute, hour = re.search(r'cron: "(\d+) (\d+) \* \* \*"', workflow).groups()
    # 17.00 UTC = 00.00 WIB: lebih awal berarti data contohnya memakai tanggal kemarin. GitHub terlambat
    # sampai 7 jam, dan paling sering tepat di awal jam.
    assert int(hour) == 17
    assert int(minute) > 0
