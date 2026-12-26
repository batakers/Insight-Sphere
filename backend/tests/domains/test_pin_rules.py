"""PIN baru, akun yang belum aman, dan Lupa PIN (SPEC 4.12, T12-05)."""
import json
from datetime import timedelta
from pathlib import Path

import pyotp
import pytest
from fastapi import HTTPException

from core.base_model import get_utc_now
from domains.identity import account_security, service
from domains.identity.demo import DEMO_ACCOUNTS, DEMO_PIN
from domains.identity.models import PasswordReset, User
from domains.identity.pin_policy import pin_problem
from domains.identity.schemas import RoleEnum, UserCreate
from domains.settings import repository as settings_repo
from scripts import create_admin
from tests.factories import add_branch

STAFF_PIN = "4826"
PIN = "482615"
NEW_PIN = "739164"


def _add_user(db, username, role="owner", pin=PIN, **fields):
    """Langsung ke tabel, seperti akun yang dibuat sebelum aturan PIN ini ada."""
    user = User(username=username, full_name=username, role=role, pin_hash=service.get_pin_hash(pin), **fields)
    db.add(user)
    db.commit()
    return user


def _sign_in(client, username, pin):
    response = client.post("/auth/login", data={"username": username, "password": pin})
    assert response.status_code == 200, response.text
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


# ---- Aturan PIN ----

# Dipakai juga oleh frontend (tests/ui/pin-dan-kunci.test.mjs), supaya keduanya menolak PIN yang sama.
PIN_RULES = json.loads(
    (Path(__file__).resolve().parents[3] / "frontend/tests/ui/fixtures/pin-rules.json").read_text(encoding="utf-8")
)


@pytest.mark.parametrize("pin", PIN_RULES["easy"])
def test_easy_pins_are_refused_for_every_role(pin):
    role = "owner" if len(pin) == 6 else "cashier"
    assert pin_problem(role, pin) == "PIN_MUDAH_DITEBAK"


@pytest.mark.parametrize("pin", PIN_RULES["good"])
def test_other_pins_are_fine_for_store_staff(pin):
    assert pin_problem("cashier", pin) is None


@pytest.mark.parametrize(
    ("role", "pin", "expected"),
    [
        ("admin", STAFF_PIN, "PIN_WAJIB_6_ANGKA"),
        ("owner", "48261", "PIN_WAJIB_6_ANGKA"),
        ("admin", PIN, None),
        ("owner", PIN, None),
        ("cashier", STAFF_PIN, None),
        ("inventory_manager", "48261", None),
    ],
)
def test_admin_and_owner_need_six_digits(role, pin, expected):
    assert pin_problem(role, pin) == expected


@pytest.mark.parametrize(("role", "pin"), [(RoleEnum.OWNER, STAFF_PIN), (RoleEnum.ADMIN, "123456")])
def test_new_accounts_follow_the_rule(db_session, role, pin):
    with pytest.raises(HTTPException) as refused:
        service.create_user(db_session, UserCreate(username="baru", pin=pin, role=role))
    assert refused.value.status_code == 400
    assert db_session.query(User).count() == 0


def test_an_invited_owner_needs_six_digits(client, db_session):
    inviter = _add_user(db_session, "pemilik")
    invite = service.create_invite(
        db_session, email=None, role="owner", invited_by=inviter.id, full_name="Pemilik Baru"
    )

    short = client.post(f"/auth/accept-invite/{invite.token}", json={"username": "pemilik2", "pin": STAFF_PIN})
    assert short.status_code == 400
    assert short.json()["detail"]["code"] == "PIN_WAJIB_6_ANGKA"

    # Undangannya masih bisa dipakai.
    good = client.post(f"/auth/accept-invite/{invite.token}", json={"username": "pemilik2", "pin": NEW_PIN})
    assert good.status_code == 200, good.text


def test_changing_and_resetting_the_pin_follow_the_rule(client, db_session):
    owner = _add_user(db_session, "pemilik")
    session = _sign_in(client, "pemilik", PIN)

    change = client.post(
        "/auth/change-password", headers=session, json={"current_pin": PIN, "new_pin": STAFF_PIN}
    )
    assert (change.status_code, change.json()["detail"]["code"]) == (400, "PIN_WAJIB_6_ANGKA")

    reset = service.create_password_reset(db_session, owner)
    refused = client.post(f"/auth/reset-password/{reset.token}", json={"new_pin": "123456"})
    assert (refused.status_code, refused.json()["detail"]["code"]) == (400, "PIN_MUDAH_DITEBAK")
    assert client.post(f"/auth/reset-password/{reset.token}", json={"new_pin": NEW_PIN}).status_code == 200


def test_create_admin_asks_for_six_digits_that_are_not_easy():
    for pin in (STAFF_PIN, "123456"):
        with pytest.raises(create_admin.AdminScriptError):
            create_admin.read_pin(lambda _prompt, pin=pin: pin)
    assert create_admin.read_pin(lambda _prompt: PIN) == PIN


# ---- Akun yang belum aman ----

def test_an_old_owner_pin_must_be_changed_before_anything_else(client, db_session):
    _add_user(db_session, "pemilik", pin=STAFF_PIN)
    session = _sign_in(client, "pemilik", STAFF_PIN)

    assert client.get("/auth/me", headers=session).json()["secure_steps"] == ["pin"]
    blocked = client.get("/auth/users", headers=session)
    assert (blocked.status_code, blocked.json()["detail"]["code"]) == (403, "AKUN_BELUM_AMAN")
    # Mengganti email juga menunggu, padahal alamatnya sama dengan GET /auth/me.
    assert client.patch("/auth/me", headers=session, json={"full_name": "X"}).status_code == 403

    changed = client.post(
        "/auth/change-password", headers=session, json={"current_pin": STAFF_PIN, "new_pin": NEW_PIN}
    )
    assert changed.status_code == 200, changed.text
    session = {"Authorization": f"Bearer {changed.json()['access_token']}"}
    assert client.get("/auth/me", headers=session).json()["secure_steps"] == []
    assert client.get("/auth/users", headers=session).status_code == 200


def test_a_cashier_keeps_a_four_digit_pin_but_not_an_easy_one(client, db_session):
    add_branch(db_session, 1)
    _add_user(db_session, "kasir", role="cashier", pin=STAFF_PIN, store_nbr=1)
    _add_user(db_session, "kasir2", role="cashier", pin="1234", store_nbr=1)

    assert client.get("/auth/me", headers=_sign_in(client, "kasir", STAFF_PIN)).json()["secure_steps"] == []
    assert client.get("/auth/me", headers=_sign_in(client, "kasir2", "1234")).json()["secure_steps"] == ["pin"]


def test_an_admin_must_turn_on_2fa(client, db_session):
    _add_user(db_session, "admin_uji", role="admin")
    session = _sign_in(client, "admin_uji", PIN)

    assert client.get("/auth/me", headers=session).json()["secure_steps"] == ["2fa"]
    assert client.get("/auth/users", headers=session).status_code == 403

    setup = client.post("/auth/2fa/setup/init", headers=session).json()
    enabled = client.post(
        "/auth/2fa/setup/verify",
        headers=session,
        json={"setup_token": setup["setup_token"], "code": pyotp.TOTP(setup["secret"]).now(), "pin": PIN},
    )
    assert enabled.status_code == 200, enabled.text
    session = {"Authorization": f"Bearer {enabled.json()['access_token']}"}
    assert client.get("/auth/users", headers=session).status_code == 200


def test_the_demo_accounts_are_never_held_up(client, db_session):
    settings_repo.add(db_session).is_demo = True
    db_session.commit()
    _add_user(db_session, DEMO_ACCOUNTS["owner"], pin=DEMO_PIN)

    session = _sign_in(client, DEMO_ACCOUNTS["owner"], DEMO_PIN)

    assert client.get("/auth/me", headers=session).json()["secure_steps"] == []


def test_promoting_an_admin_from_the_server_starts_2fa_over(db_session):
    """Satu-satunya jalan kembali untuk admin yang kehilangan HP dan kode cadangannya."""
    admin = _add_user(db_session, "admin_uji", role="admin", two_factor_enabled=True, two_factor_secret="LAMA")

    create_admin.create_or_promote(db_session, username="admin_uji", pin=NEW_PIN, promote=True)

    db_session.refresh(admin)
    assert (admin.two_factor_enabled, admin.two_factor_secret) == (False, None)
    assert account_security.secure_steps(admin) == ["2fa"]


# ---- Lupa PIN ----

@pytest.fixture
def sent(monkeypatch):
    emails = []
    monkeypatch.setattr(service, "send_password_reset_email", lambda to, token: emails.append(token))
    return emails


def _forgot(client, email="pemilik@example.com"):
    from core.rate_limit import limiter

    limiter.reset()  # hanya batas per akun yang diuji
    return client.post("/auth/forgot-password", json={"email": email})


def _age_links(db, by):
    for reset in db.query(PasswordReset).all():
        reset.created_at = service._as_utc(reset.created_at) - by
    db.commit()


def test_asking_again_keeps_the_earlier_link_and_sends_nothing_too_soon(client, db_session, sent):
    _add_user(db_session, "pemilik", email="pemilik@example.com")

    assert _forgot(client).status_code == 200
    assert _forgot(client).status_code == 200
    assert len(sent) == 1

    _age_links(db_session, timedelta(minutes=3))
    _forgot(client)
    assert len(sent) == 2
    # Tautan pertama tidak dimatikan permintaan orang lain; begitu satu dipakai, sisanya mati.
    assert client.post(f"/auth/reset-password/{sent[0]}", json={"new_pin": NEW_PIN}).status_code == 200
    assert client.post(f"/auth/reset-password/{sent[1]}", json={"new_pin": PIN}).status_code == 400


def test_after_five_links_in_a_day_one_an_hour_is_left(client, db_session, sent):
    _add_user(db_session, "pemilik", email="pemilik@example.com")
    for _ in range(5):
        _forgot(client)
        _age_links(db_session, timedelta(minutes=3))
    assert len(sent) == 5

    _forgot(client)
    assert len(sent) == 5
    _age_links(db_session, timedelta(hours=1))
    _forgot(client)
    assert len(sent) == 6


def test_forgot_pin_answers_before_looking_for_the_account(client, db_session, monkeypatch):
    """Lama jawaban tidak boleh menunjukkan email mana yang terdaftar."""
    looked_up = []
    monkeypatch.setattr(service, "request_pin_reset", lambda db, email: looked_up.append(email))
    monkeypatch.setattr(service, "get_user_by_email", lambda *_: pytest.fail("dicari sebelum dijawab"))

    assert _forgot(client).json() == _forgot(client, "siapa@example.com").json()
    assert looked_up == ["pemilik@example.com", "siapa@example.com"]


def test_reset_links_time_out(client, db_session):
    owner = _add_user(db_session, "pemilik")
    reset = service.create_password_reset(db_session, owner)
    reset.expires_at = get_utc_now() - timedelta(minutes=1)
    db_session.commit()
    assert client.post(f"/auth/reset-password/{reset.token}", json={"new_pin": NEW_PIN}).status_code == 400
