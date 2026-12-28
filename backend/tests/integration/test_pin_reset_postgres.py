"""Permintaan yang mengubah akun yang sama berjalan bergantian, di PostgreSQL sungguhan (SPEC 4.12)."""
from __future__ import annotations

import uuid
import threading
from concurrent.futures import ThreadPoolExecutor, TimeoutError

import pyotp
import pytest
from fastapi import HTTPException
from sqlalchemy.orm import Session, sessionmaker

from domains.identity import account_security, service
from domains.identity.models import PasswordReset, User
from domains.identity.schemas import SelfProfileUpdate, UserUpdate
from scripts import create_admin

PIN = "482615"


def _person(session: Session, role: str = "cashier", **values) -> User:
    name = f"pg_reset_{uuid.uuid4().hex[:8]}"
    user = User(
        username=name, role=role, full_name="Sari", is_active=False, pin_hash=service.get_pin_hash(PIN), **values
    )
    session.add(user)
    session.commit()
    return user


@pytest.fixture
def factory(pg_session: Session):
    return sessionmaker(bind=pg_session.get_bind(), autoflush=False)


@pytest.fixture
def paused_hash(monkeypatch):
    """`get_pin_hash` di utas `slow` berhenti sebentar, di tengah transaksinya. Yang lain mulai saat itu."""
    reached, make = threading.Event(), service.get_pin_hash

    def slow_hash(pin):
        if threading.current_thread().name.startswith("slow"):
            reached.set()
            threading.Event().wait(1)
        return make(pin)

    monkeypatch.setattr(service, "get_pin_hash", slow_hash)
    return reached


def _overlap(paused, slow, other):
    """Jalankan `slow`, lalu `other` di tengahnya. Mengembalikan kesalahan `other`, kalau ada."""
    with ThreadPoolExecutor(1, thread_name_prefix="slow") as first, ThreadPoolExecutor(1) as second:
        running = first.submit(slow)
        assert paused.wait(10)
        following = second.submit(other)
        running.result(timeout=20)
        return following.exception(timeout=20)


def _update(factory, person_id, actor_id, **change):
    def run():
        with factory() as db:
            service.update_user(
                db, person_id, UserUpdate(**change), actor=db.get(User, actor_id), confirmed="email" not in change
            )

    return run


def test_a_reset_waits_for_a_sign_in_of_the_same_account(pg_session: Session, factory) -> None:
    person = _person(pg_session)
    username, token = person.username, service.create_password_reset(pg_session, person).token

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


def _change_pin(db, user):
    service.update_user_pin(db, user, "915273")


def _set_approval_pin(db, user):
    service.set_approval_pin(db, user, "915273")


def _change_email(db, user):
    service.update_self_profile(db, user, SelfProfileUpdate(email=f"{user.username}@example.com", current_pin=PIN))


def _turn_2fa_on(db, user):
    secret = pyotp.random_base32()
    token = account_security.create_2fa_setup_token(user, secret)
    service.setup_2fa_verify(db, user, setup_token=token, code=pyotp.TOTP(secret).now(), pin=PIN)


def _turn_2fa_off(db, user):
    service.disable_2fa(db, user, pin=PIN, code=pyotp.TOTP(user.two_factor_secret).now())


@pytest.mark.parametrize("change", [_change_pin, _set_approval_pin, _change_email, _turn_2fa_on, _turn_2fa_off])
def test_a_change_with_the_old_pin_is_refused_after_the_account_changed(pg_session, factory, change) -> None:
    """Akunnya dibaca, lalu orang lain menjadikannya pemilik sebelum perubahan dengan PIN lama ini tersimpan."""
    secret = {"two_factor_secret": pyotp.random_base32(), "two_factor_enabled": True}
    person_id = _person(pg_session, "inventory_manager", **(secret if change is _turn_2fa_off else {})).id
    admin_id = _person(pg_session, "admin").id

    with factory() as late:
        user = late.get(User, person_id)
        _update(factory, person_id, admin_id, role="owner")()

        with pytest.raises(account_security.ReauthFailed):
            change(late, user)

    pg_session.expire_all()
    person = pg_session.get(User, person_id)
    assert (person.role, person.must_change_pin, person.token_version) == ("owner", True, 1)
    assert (person.email, person.approval_pin_hash) == (None, None)
    assert person.two_factor_enabled is (change is _turn_2fa_off)


def test_an_admin_and_a_reset_link_do_not_wait_for_each_other(pg_session, factory, paused_hash) -> None:
    person = _person(pg_session, "owner")
    person_id, admin_id = person.id, _person(pg_session, "admin").id
    token = service.create_password_reset(pg_session, person).token

    def reset():
        with factory() as db:
            service.consume_password_reset(db, token, "739164")

    assert _overlap(paused_hash, reset, _update(factory, person_id, admin_id, is_active=True)) is None

    pg_session.expire_all()
    person = pg_session.get(User, person_id)
    assert (person.is_active, person.token_version) == (True, 2)


def test_an_owner_cannot_put_an_email_on_an_account_that_is_becoming_admin(pg_session, factory, paused_hash) -> None:
    person_id = _person(pg_session).id
    admin_id, owner_id = _person(pg_session, "admin").id, _person(pg_session, "owner").id
    promote = _update(factory, person_id, admin_id, role="admin")

    refused = _overlap(paused_hash, promote, _update(factory, person_id, owner_id, email="pemilik@example.com"))

    assert isinstance(refused, HTTPException) and refused.detail["code"] == "ADMIN_ONLY"
    pg_session.expire_all()
    assert (pg_session.get(User, person_id).role, pg_session.get(User, person_id).email) == ("admin", None)


def test_a_pin_link_for_staff_is_refused_when_the_account_is_becoming_owner(pg_session, factory, paused_hash) -> None:
    """Tautan kasir dibuat tanpa PIN, jadi tidak boleh sampai ke akun yang baru saja menjadi pemilik."""
    person = _person(pg_session)
    person.is_active = True
    pg_session.commit()
    person_id, admin_id = person.id, _person(pg_session, "admin").id

    def link():
        with factory() as db:
            service.create_pin_reset_link(db, actor=db.get(User, admin_id), target=db.get(User, person_id))

    promote = _update(factory, person_id, admin_id, role="owner")

    refused = _overlap(paused_hash, promote, link)

    assert isinstance(refused, HTTPException) and refused.detail["code"] == "KONFIRMASI_GAGAL"
    assert pg_session.query(PasswordReset).filter_by(user_id=person_id, used=False).count() == 0


def test_the_admin_script_waits_for_a_reset_of_the_same_account(pg_session, factory, paused_hash) -> None:
    person = _person(pg_session)
    username, person_id = person.username, person.id
    token = service.create_password_reset(pg_session, person).token

    def reset():
        with factory() as db:
            service.consume_password_reset(db, token, "739164")

    def promote():
        with factory() as db:
            create_admin.create_or_promote(db, username=username, pin="915273", promote=True)

    assert _overlap(paused_hash, reset, promote) is None

    pg_session.expire_all()
    person = pg_session.get(User, person_id)
    assert (person.role, person.token_version) == ("admin", 2), "sesi dari PIN yang direset tidak ikut menjadi admin"
    assert service.verify_pin("915273", person.pin_hash)


def test_an_admin_confirms_again_when_the_account_became_powerful(pg_session, factory, paused_hash) -> None:
    """Email kasir diganti tanpa PIN; begitu akunnya menjadi pemilik, PIN-nya wajib."""
    person_id, admin_id = _person(pg_session).id, _person(pg_session, "admin").id
    promote = _update(factory, person_id, admin_id, role="owner")

    refused = _overlap(paused_hash, promote, _update(factory, person_id, admin_id, email="lain@example.com"))

    assert isinstance(refused, HTTPException) and refused.detail["code"] == "KONFIRMASI_GAGAL"


def test_a_forgotten_pin_asked_during_a_promotion_sends_no_link(
    pg_session, factory, paused_hash, monkeypatch
) -> None:
    """Alamat lamanya diisi orang lain, dan dihapus saat akunnya naik peran."""
    email = f"{uuid.uuid4().hex[:8]}@example.com"
    person = _person(pg_session, email=email)
    person.is_active = True
    pg_session.commit()
    person_id, admin_id, sent = person.id, _person(pg_session, "admin").id, []
    monkeypatch.setattr(service, "send_password_reset_email", lambda *args: sent.append(args))

    def ask():
        with factory() as db:
            service.request_pin_reset(db, email)

    assert _overlap(paused_hash, _update(factory, person_id, admin_id, role="admin"), ask) is None

    assert sent == []
    assert pg_session.query(PasswordReset).filter_by(user_id=person_id, used=False).count() == 0
