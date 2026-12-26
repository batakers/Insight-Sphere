"""Undangan tanpa email, dan tanda terkunci di daftar pengguna, di PostgreSQL sungguhan."""
from __future__ import annotations

import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone

import pytest
from fastapi import HTTPException
from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session

from domains.branches import service as branch_service
from domains.branches.service import BranchConflictError
from domains.branches.models import Branch
from domains.identity import service
from domains.identity.constants import LOGIN_UNLOCK_REASON
from domains.identity.models import LoginActivity, LoginStatus, User
from tests.factories import add_branch
from tests.conftest_values import LOGIN_FAILURE_LIMIT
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
        db.add(LoginActivity(
            username_attempted=names["dibuka"], status=LoginStatus.SUCCESS, failure_reason=LOGIN_UNLOCK_REASON,
            timestamp=now,
        ))
        users = [User(username=name, pin_hash="x", role="owner") for name in names.values()]
        db.add_all(users)
        db.flush()

        locked = {row["username"] for row in service.with_login_state(db, users) if row["login_locked"]}

        assert locked == {names["terkunci"]}
        assert {name for name in names.values() if service.login_lock_wait(db, name)} == locked
        db.rollback()


def _shop(engine: Engine, code: int) -> tuple[uuid.UUID, uuid.UUID, str]:
    """(id admin, id cabang, token undangan kasir), semuanya tersimpan."""
    with Session(engine) as db:
        admin = User(username=f"admin_{uuid.uuid4().hex[:8]}", pin_hash="x", role="admin", is_active=True)
        db.add(admin)
        add_branch(db, code)
        db.commit()
        branch = db.query(Branch).filter(Branch.store_nbr == code).one()
        invite = service.create_invite(
            db, email=None, role="cashier", store_nbr=code, invited_by=admin.id, full_name="Dewi"
        )
        return admin.id, branch.id, invite.token


def _join(engine: Engine, token: str, username: str) -> bool:
    with Session(engine) as db:
        try:
            service.accept_invite(db, token=token, username=username, pin="193745")
            return True
        except HTTPException:
            return False


def test_one_invite_makes_one_account(integration_engine: Engine) -> None:
    code = 910_000 + uuid.uuid4().int % 9_000
    _, _, token = _shop(integration_engine, code)

    with ThreadPoolExecutor(max_workers=4) as pool:
        joined = list(pool.map(lambda n: _join(integration_engine, token, f"dewi_{code}_{n}"), range(4)))

    assert sorted(joined) == [False, False, False, True]
    with Session(integration_engine) as db:
        assert db.query(User).filter(User.store_nbr == code).count() == 1


def test_two_people_who_take_the_same_name_at_once_get_one_account_and_one_clear_answer(
    integration_engine: Engine, monkeypatch
) -> None:
    code = 930_000 + uuid.uuid4().int % 9_000
    admin_id, _, first = _shop(integration_engine, code)
    with Session(integration_engine) as db:
        second = service.create_invite(
            db, email=None, role="cashier", store_nbr=code, invited_by=admin_id, full_name="Dewi"
        ).token
    # Keduanya sudah melewati pemeriksaan nama sebelum salah satunya tersimpan.
    ready = threading.Barrier(2)
    monkeypatch.setattr(service, "get_pin_hash", lambda pin: f"x{ready.wait(10)}")

    def join(token: str) -> int:
        with Session(integration_engine) as db:
            try:
                service.accept_invite(db, token=token, username=f"dewi_{code}", pin="193745")
                return 200
            except HTTPException as refused:
                return refused.status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(join, [first, second])) == [200, 409]


def test_a_branch_does_not_close_while_someone_joins_it(integration_engine: Engine, monkeypatch) -> None:
    code = 920_000 + uuid.uuid4().int % 9_000
    admin_id, branch_id, token = _shop(integration_engine, code)
    hashing = threading.Event()

    def slow_hash(pin: str) -> str:
        hashing.set()
        time.sleep(0.5)
        return "x"

    monkeypatch.setattr(service, "get_pin_hash", slow_hash)
    with ThreadPoolExecutor(max_workers=1) as pool:
        joining = pool.submit(_join, integration_engine, token, f"dewi_{code}")
        assert hashing.wait(5)
        with Session(integration_engine) as db, pytest.raises(BranchConflictError):
            branch_service.deactivate_branch(db, branch_id=branch_id, actor=db.get(User, admin_id))
        assert joining.result() is True
