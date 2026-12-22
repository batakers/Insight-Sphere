"""Undangan tanpa email, dan tanda terkunci di daftar pengguna, di PostgreSQL sungguhan."""
from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone

from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session

from domains.identity import repository, service
from domains.identity.constants import LOGIN_COUNTED_FAILURE_REASONS, LOGIN_FAILURE_LIMIT
from domains.identity.models import LoginActivity, LoginStatus
from tests.integration.test_alembic_upgrade import (  # noqa: F401  (fixture)
    _alembic,
    _assert_ok,
    _insert,
    fresh_alembic_database,
)

PREVIOUS = "b4d5e6f7a8c9"


def _invite(conn, token: str, email: str | None):
    return _insert(
        conn, "user_invites", token=token, email=email, role="owner", accepted=False,
        expires_at=datetime.now(timezone.utc) + timedelta(days=7),
    )


def test_migration_allows_invites_without_email_and_can_be_undone(fresh_alembic_database: str) -> None:  # noqa: F811
    _assert_ok(_alembic(fresh_alembic_database, "upgrade", "head"))
    _assert_ok(_alembic(fresh_alembic_database, "downgrade", PREVIOUS))
    engine = create_engine(fresh_alembic_database, pool_pre_ping=True)
    try:
        with engine.begin() as conn:
            _invite(conn, "lama", "lama@example.com")
        _assert_ok(_alembic(fresh_alembic_database, "upgrade", "head"))
        with engine.begin() as conn:
            _invite(conn, "baru", None)
        _assert_ok(_alembic(fresh_alembic_database, "downgrade", PREVIOUS))
        with engine.connect() as conn:
            emails = dict(conn.execute(text("SELECT token, email FROM user_invites")).all())
    finally:
        engine.dispose()

    assert emails["lama"] == "lama@example.com"
    assert emails["baru"].endswith(".invalid")  # tidak ada undangan yang hilang


def test_locked_users_follow_the_login_rule(integration_engine: Engine) -> None:
    prefix = uuid.uuid4().hex[:8]
    names = {key: f"{prefix}_{key}" for key in ("terkunci", "hampir", "dibuka")}
    now = datetime.now(timezone.utc)
    with Session(integration_engine) as db:
        limit = LOGIN_FAILURE_LIMIT
        for key, failures in (("terkunci", limit), ("hampir", limit - 1), ("dibuka", limit)):
            for second in range(failures):
                db.add(LoginActivity(
                    username_attempted=names[key], status=LoginStatus.FAILED, failure_reason="invalid_pin",
                    timestamp=now - timedelta(minutes=5, seconds=second),
                ))
        db.add(LoginActivity(username_attempted=names["dibuka"], status=LoginStatus.SUCCESS, timestamp=now))
        db.flush()

        locked = repository.usernames_with_login_failures(
            db, names.values(), now - timedelta(minutes=15), LOGIN_COUNTED_FAILURE_REASONS, LOGIN_FAILURE_LIMIT,
        )

        assert locked == {names["terkunci"]}
        assert {name for name in names.values() if service.is_login_locked(db, name)} == locked
        db.rollback()
