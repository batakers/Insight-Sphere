"""Mengatur ulang PIN antre dengan masuk dan ganti PIN di akun yang sama, di PostgreSQL sungguhan (SPEC 4.12)."""
from __future__ import annotations

import uuid
from concurrent.futures import ThreadPoolExecutor, TimeoutError

import pytest
from sqlalchemy.orm import Session, sessionmaker

from domains.identity import account_security, service
from domains.identity.models import User


def _person(session: Session) -> User:
    user = User(
        username=f"pg_reset_{uuid.uuid4().hex[:8]}", role="cashier", full_name="Sari", is_active=False,
        pin_hash=service.get_pin_hash("482615"),
    )
    session.add(user)
    session.commit()
    return user


def test_a_reset_waits_for_a_sign_in_of_the_same_account(pg_session: Session) -> None:
    person = _person(pg_session)
    username, token = person.username, service.create_password_reset(pg_session, person).token
    factory = sessionmaker(bind=pg_session.get_bind(), autoflush=False)

    def reset() -> int:
        with factory() as db:
            return account_security.token_version(service.consume_password_reset(db, token, "739164"))

    with factory() as signing_in, ThreadPoolExecutor(1) as pool:
        service.lock_login_attempts(signing_in, username)
        waiting = pool.submit(reset)
        with pytest.raises(TimeoutError):
            waiting.result(timeout=1)
        signing_in.commit()
        assert waiting.result(timeout=10) == 1


def test_two_overlapping_pin_changes_never_share_a_session_version(pg_session: Session) -> None:
    """Keduanya membaca akunnya sebelum yang lain menyimpan, seperti dua permintaan yang tumpang tindih."""
    person_id = _person(pg_session).id
    factory = sessionmaker(bind=pg_session.get_bind(), autoflush=False)

    with factory() as first, factory() as second:
        mine, theirs = first.get(User, person_id), second.get(User, person_id)

        versions = [service.update_user_pin(first, mine, "739164"), service.update_user_pin(second, theirs, "915273")]

    assert versions == [1, 2]
