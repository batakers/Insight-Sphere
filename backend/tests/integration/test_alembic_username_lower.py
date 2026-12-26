"""Revisi `e0f1a2b3c4d5` (username tanpa beda huruf besar, K-17) di PostgreSQL sungguhan.

Pola sama dengan `test_alembic_session_version.py`.
"""
from __future__ import annotations

import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.exc import IntegrityError

from tests.integration.test_alembic_session_version import _user, _version
from tests.integration.test_alembic_upgrade import (  # noqa: F401  (fixture)
    HEAD_REVISION,
    _alembic,
    _assert_ok,
    fresh_alembic_database,
)

PREVIOUS = "d9e0f1a2b3c4"


def _has_username_index(conn) -> bool:
    return bool(
        conn.execute(
            text("SELECT 1 FROM pg_indexes WHERE tablename = 'users' AND indexname = 'ux_users_username_lower'")
        ).scalar()
    )


def test_username_migration_lowercases_and_can_be_undone(fresh_alembic_database: str) -> None:  # noqa: F811 (imported fixture)
    _assert_ok(_alembic(fresh_alembic_database, "upgrade", "head"))
    _assert_ok(_alembic(fresh_alembic_database, "downgrade", PREVIOUS))
    engine = create_engine(fresh_alembic_database, pool_pre_ping=True)
    try:
        with engine.begin() as conn:
            assert not _has_username_index(conn)
            _user(conn, "Sari", None)
            _user(conn, " budi ", None)
            _user(conn, "Dewi Kasir", None)

        _assert_ok(_alembic(fresh_alembic_database, "upgrade", "head"))

        with engine.connect() as conn:
            assert _version(conn) == HEAD_REVISION
            assert _has_username_index(conn)
            # Spasi di tengah dibiarkan: pemilik akunnya masih masuk dengan username itu.
            assert set(conn.execute(text("SELECT username FROM users")).scalars()) == {"sari", "budi", "dewi kasir"}
            with pytest.raises(IntegrityError):
                _user(conn, "SARI", None)
            conn.rollback()
    finally:
        engine.dispose()


def test_username_migration_stops_on_usernames_that_differ_only_in_case(fresh_alembic_database: str) -> None:  # noqa: F811 (imported fixture)
    _assert_ok(_alembic(fresh_alembic_database, "upgrade", "head"))
    _assert_ok(_alembic(fresh_alembic_database, "downgrade", PREVIOUS))
    engine = create_engine(fresh_alembic_database, pool_pre_ping=True)
    try:
        with engine.begin() as conn:
            _user(conn, "sari", None)
            _user(conn, "Sari", None)

        result = _alembic(fresh_alembic_database, "upgrade", "head")

        assert result.returncode != 0
        assert "Cek username kembar" in result.stdout + result.stderr
        with engine.connect() as conn:
            assert _version(conn) == PREVIOUS
            assert set(conn.execute(text("SELECT username FROM users")).scalars()) == {"sari", "Sari"}
    finally:
        engine.dispose()
