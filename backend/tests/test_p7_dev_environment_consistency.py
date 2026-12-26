"""Guard supaya konfigurasi dev lokal, Docker Compose, dan CI tidak drift.

Semua URL Postgres memakai driver psycopg2 eksplisit dan port host 5433
(lihat `DEV_DATABASE_URL` di `core/config.py`).
"""

import re
from pathlib import Path

import pytest
from sqlalchemy.engine import make_url


REPO_ROOT = Path(__file__).resolve().parents[2]
BACKEND_ROOT = REPO_ROOT / "backend"
# Hanya connection string lengkap (user@host), bukan potongan skema di komentar.
DATABASE_URL_PATTERN = re.compile(r"postgres(?:ql)?(?:\+\w+)?://[^\s\"'`@]+@[^\s\"'`]+")


def _database_urls(path: Path) -> list[str]:
    return DATABASE_URL_PATTERN.findall(path.read_text(encoding="utf-8"))


@pytest.mark.parametrize(
    "relative_path",
    [
        ".env.example",
        "docker-compose.yml",
        ".github/workflows/ci.yml",
        "backend/core/config.py",
        "backend/tests/integration/conftest.py",
        "backend/tests/integration/test_alembic_upgrade.py",
    ],
)
def test_postgres_urls_use_psycopg2_driver(relative_path: str) -> None:
    urls = _database_urls(REPO_ROOT / relative_path)

    assert urls, f"no Postgres URL found in {relative_path}"
    for url in urls:
        assert make_url(url).drivername == "postgresql+psycopg2", f"{relative_path}: {url}"


@pytest.mark.parametrize(
    "relative_path",
    [
        ".env.example",
        ".github/workflows/ci.yml",
        "backend/core/config.py",
        "backend/tests/integration/conftest.py",
        "backend/tests/integration/test_alembic_upgrade.py",
    ],
)
def test_host_postgres_urls_use_port_5433(relative_path: str) -> None:
    for url in _database_urls(REPO_ROOT / relative_path):
        assert make_url(url).port == 5433, f"{relative_path}: {url}"


def test_docker_compose_publishes_postgres_on_host_port_5433() -> None:
    compose = (REPO_ROOT / "docker-compose.yml").read_text(encoding="utf-8")

    assert re.findall(r"\"127\.0\.0\.1:(\d+):5432\"", compose) == ["5433"]
