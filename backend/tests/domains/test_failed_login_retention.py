"""Percobaan masuk yang gagal dihapus setelah 90 hari (SPEC 4.12, T12-11)."""
import asyncio
import logging
from datetime import timedelta

import pytest

import main
from core.base_model import get_utc_now
from core.rate_limit import limiter
from domains.identity import service, tasks
from domains.identity.constants import (
    APPROVAL_FAILURE_REASONS,
    CONFIRM_FAILURE_REASONS,
    LOGIN_CLEARING_REASONS,
    LOGIN_LOCKED_REASON,
    SIGN_IN_FAILURE_REASONS,
)
from domains.identity.models import LoginActivity, LoginStatus, User

PIN = "482615"
JUST_OVER = timedelta(days=90, minutes=1)
JUST_UNDER = timedelta(days=89, hours=23, minutes=59)


def _add(db, reason, ago, status=LoginStatus.FAILED, times=1):
    at = get_utc_now() - ago
    db.add_all(
        LoginActivity(username_attempted="pemilik", status=status, failure_reason=reason, timestamp=at)
        for _ in range(times)
    )
    db.commit()


def _reasons_left(db):
    db.expire_all()
    return [row.failure_reason for row in db.query(LoginActivity)]


@pytest.mark.parametrize("reason", [*SIGN_IN_FAILURE_REASONS, LOGIN_LOCKED_REASON])
def test_a_failed_sign_in_is_deleted_after_90_days(db_session, reason):
    _add(db_session, reason, JUST_OVER)
    _add(db_session, reason, JUST_UNDER)

    assert service.forget_old_failed_logins(db_session) == 1
    assert service.forget_old_failed_logins(db_session) == 0
    assert _reasons_left(db_session) == [reason]


@pytest.mark.parametrize("reason", [*APPROVAL_FAILURE_REASONS, *CONFIRM_FAILURE_REASONS, "awaiting_2fa"])
def test_other_wrong_pins_are_kept(db_session, reason):
    """PIN salah di sesi yang sudah masuk, seperti persetujuan di kasir, bukan percobaan masuk."""
    _add(db_session, reason, timedelta(days=400))

    assert service.forget_old_failed_logins(db_session) == 0
    assert _reasons_left(db_session) == [reason]


@pytest.mark.parametrize("reason", [None, *LOGIN_CLEARING_REASONS])
def test_successful_sign_ins_are_kept(db_session, reason):
    _add(db_session, reason, timedelta(days=400), status=LoginStatus.SUCCESS)

    assert service.forget_old_failed_logins(db_session) == 0
    assert _reasons_left(db_session) == [reason]


def test_the_cleanup_does_not_open_a_lock(client, db_session):
    db_session.add(User(username="pemilik", full_name="Pemilik", role="owner", pin_hash=service.get_pin_hash(PIN)))
    _add(db_session, "invalid_pin", timedelta(hours=23), times=30)

    service.forget_old_failed_logins(db_session)

    limiter.reset()
    assert client.post("/auth/login", data={"username": "pemilik", "password": PIN}).status_code == 429


def test_a_failed_cleanup_does_not_stop_the_server(monkeypatch, caplog):
    def broken(_db):
        raise RuntimeError("database is away")

    monkeypatch.setattr(service, "forget_old_failed_logins", broken)
    with caplog.at_level(logging.ERROR):
        tasks.forget_old_failed_logins_tick()

    assert "Deleting old failed sign-ins failed" in caplog.text


def test_the_server_runs_the_cleanup_when_it_starts(monkeypatch):
    jobs = {}

    class RecordingScheduler:
        def add_job(self, func, *_args, **options):
            jobs[options["id"]] = (func, options)

        def start(self):
            pass

        def shutdown(self):
            pass

    monkeypatch.setattr(main, "AsyncIOScheduler", RecordingScheduler)
    monkeypatch.setattr(main, "is_vercel", False)

    async def start_and_stop():
        async with main.lifespan(main.app):
            pass

    asyncio.run(start_and_stop())

    func, options = jobs["identity_forget_failed_logins"]
    assert func is tasks.forget_old_failed_logins_tick
    assert options["next_run_time"] is not None
