"""Revisi `d9e8f7a6b5c4` (review keamanan R9) di PostgreSQL sungguhan.

Pola sama dengan `test_alembic_upgrade.py`: `upgrade head` → `downgrade` ke
revisi sebelumnya (bentuk skema lama) → isi data lama lewat SQL → `upgrade head`.
"""
from __future__ import annotations

import pytest
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.exc import IntegrityError

from tests.integration.test_alembic_upgrade import (  # noqa: F401  (fixture)
    HEAD_REVISION,
    _alembic,
    _assert_ok,
    _insert,
    fresh_alembic_database,
)

# Revisi PR keamanan #23 (indeks login_activities); revisi R9 ada di atasnya.
PREVIOUS = "b8c9d0e1f2a3"


def _user_columns(conn) -> set[str]:
    return {column["name"] for column in inspect(conn).get_columns("users")}


def _has_email_index(conn) -> bool:
    return bool(
        conn.execute(
            text("SELECT 1 FROM pg_indexes WHERE tablename = 'users' AND indexname = 'ux_users_email_lower'")
        ).scalar()
    )


def _version(conn) -> str:
    return conn.execute(text("SELECT version_num FROM alembic_version")).scalar_one()


def _user(conn, username: str, email: str | None):
    return _insert(
        conn, "users", username=username, pin_hash="x", role="admin", full_name=username,
        email=email, is_active=True, two_factor_enabled=False,
    )


def test_session_version_migration_upgrades_downgrades_and_upgrades_again(fresh_alembic_database: str) -> None:  # noqa: F811 (imported fixture)
    _assert_ok(_alembic(fresh_alembic_database, "upgrade", "head"))
    engine = create_engine(fresh_alembic_database, pool_pre_ping=True)
    try:
        with engine.connect() as conn:
            assert _version(conn) == HEAD_REVISION
            assert {"token_version", "last_totp_step"} <= _user_columns(conn)
            assert _has_email_index(conn)

        _assert_ok(_alembic(fresh_alembic_database, "downgrade", PREVIOUS))
        with engine.connect() as conn:
            assert _version(conn) == PREVIOUS
            assert not {"token_version", "last_totp_step"} & _user_columns(conn)
            assert not _has_email_index(conn)

        _assert_ok(_alembic(fresh_alembic_database, "upgrade", "head"))
        with engine.connect() as conn:
            assert _version(conn) == HEAD_REVISION
            assert {"token_version", "last_totp_step"} <= _user_columns(conn)
            assert _has_email_index(conn)
    finally:
        engine.dispose()


def test_session_version_migration_lowercases_emails_and_keeps_sessions(fresh_alembic_database: str) -> None:  # noqa: F811 (imported fixture)
    _assert_ok(_alembic(fresh_alembic_database, "upgrade", "head"))
    _assert_ok(_alembic(fresh_alembic_database, "downgrade", PREVIOUS))
    engine = create_engine(fresh_alembic_database, pool_pre_ping=True)
    try:
        with engine.begin() as conn:
            _user(conn, "sari", "Sari@Example.COM")
            _user(conn, "budi", "  Budi@Example.com ")
            _user(conn, "tanpa_email", None)

        _assert_ok(_alembic(fresh_alembic_database, "upgrade", "head"))

        with engine.connect() as conn:
            rows = dict(conn.execute(text("SELECT username, email FROM users")).all())
            versions = set(conn.execute(text("SELECT token_version FROM users")).scalars())
            steps = set(conn.execute(text("SELECT last_totp_step FROM users")).scalars())
        assert rows == {"sari": "sari@example.com", "budi": "budi@example.com", "tanpa_email": None}
        assert versions == {0}, "existing sessions (no `ver`) stay valid"
        assert steps == {None}

        with engine.connect() as conn:
            with pytest.raises(IntegrityError):
                _user(conn, "sari_kembar", "SARI@example.com")
            conn.rollback()
    finally:
        engine.dispose()


def test_session_version_migration_stops_on_emails_that_differ_only_in_case(fresh_alembic_database: str) -> None:  # noqa: F811 (imported fixture)
    _assert_ok(_alembic(fresh_alembic_database, "upgrade", "head"))
    _assert_ok(_alembic(fresh_alembic_database, "downgrade", PREVIOUS))
    engine = create_engine(fresh_alembic_database, pool_pre_ping=True)
    try:
        with engine.begin() as conn:
            _user(conn, "kembar_a", "kembar@example.com")
            _user(conn, "kembar_b", "KEMBAR@example.com")

        result = _alembic(fresh_alembic_database, "upgrade", "head")

        assert result.returncode != 0
        assert "Cek email kembar" in result.stdout + result.stderr
        with engine.connect() as conn:
            assert _version(conn) == PREVIOUS
            # Nothing changed: no new columns, emails as they were.
            assert not {"token_version", "last_totp_step"} & _user_columns(conn)
            emails = set(conn.execute(text("SELECT email FROM users")).scalars())
        assert emails == {"kembar@example.com", "KEMBAR@example.com"}
    finally:
        engine.dispose()
