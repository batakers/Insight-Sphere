"""Kunci yang makin lama, perangkat yang dikenal, dan batas per fitur (SPEC 4.12, T12-05)."""
from datetime import timedelta

import pytest

from core.base_model import get_utc_now
from core.rate_limit import limiter
from domains.identity import service
from domains.identity.constants import LOGIN_LOCK_TIERS
from domains.identity.models import LoginActivity, LoginStatus, User
from tests.conftest_values import TEST_PIN
from tests.factories import add_branch

PIN = "482615"
WRONG_PIN = "000000"
DEVICE_HEADER = "X-Ritma-Device-Token"


def _add_user(db, username, role="owner", **fields):
    user = User(username=username, full_name=username, role=role, pin_hash=service.get_pin_hash(PIN), **fields)
    db.add(user)
    db.commit()
    return user


def _login(client, username, pin, device=None):
    limiter.reset()  # hanya batas per akun yang diuji
    headers = {DEVICE_HEADER: device} if device else {}
    return client.post("/auth/login", data={"username": username, "password": pin}, headers=headers)


def _past_failures(db, username, times, ago, reason="invalid_pin", device_id=None):
    at = get_utc_now() - ago
    db.add_all(
        LoginActivity(
            username_attempted=username, status=LoginStatus.FAILED, failure_reason=reason,
            timestamp=at, device_id=device_id,
        )
        for _ in range(times)
    )
    db.commit()


# ---- Kunci makin lama ----

@pytest.mark.parametrize(
    ("times", "ago", "locked"),
    [
        (10, timedelta(minutes=14), True),
        (10, timedelta(minutes=16), False),
        (20, timedelta(minutes=16), True),
        (20, timedelta(hours=5, minutes=59), True),
        (20, timedelta(hours=6, minutes=1), False),
        (30, timedelta(hours=23), True),
        (30, timedelta(hours=25), False),
    ],
)
def test_repeated_failures_lock_for_longer(client, db_session, times, ago, locked):
    _add_user(db_session, "pemilik")
    _past_failures(db_session, "pemilik", times, ago)

    assert _login(client, "pemilik", PIN).status_code == (429 if locked else 200)


def test_a_day_of_guessing_is_capped(client, db_session):
    """Dulu 10 tebakan tiap 15 menit, sekitar 960 sehari."""
    _add_user(db_session, "pemilik")
    checked = 0
    for quarter in range(96):
        for _ in range(12):
            if _login(client, "pemilik", WRONG_PIN).status_code != 401:
                break
            checked += 1
        for row in db_session.query(LoginActivity).all():
            row.timestamp = service._as_utc(row.timestamp) - timedelta(minutes=15, seconds=1)
        db_session.commit()

    assert checked == LOGIN_LOCK_TIERS[-1][0] == 30


def test_the_answer_says_how_long_to_wait(client, db_session):
    _add_user(db_session, "pemilik")
    _past_failures(db_session, "pemilik", 20, timedelta(hours=1))

    wait = int(_login(client, "pemilik", PIN).headers["Retry-After"])

    assert timedelta(hours=4, minutes=59) < timedelta(seconds=wait) <= timedelta(hours=5)


def test_signing_in_does_not_hand_out_new_guesses(client, db_session):
    _add_user(db_session, "pemilik")
    _past_failures(db_session, "pemilik", 9, timedelta(minutes=1))
    assert _login(client, "pemilik", PIN).status_code == 200

    assert _login(client, "pemilik", WRONG_PIN).status_code == 401
    assert _login(client, "pemilik", PIN).status_code == 429


def test_a_new_pin_opens_the_lock(client, db_session):
    owner = _add_user(db_session, "pemilik")
    _past_failures(db_session, "pemilik", 30, timedelta(minutes=1))
    reset = service.create_password_reset(db_session, owner)

    assert client.post(f"/auth/reset-password/{reset.token}", json={"new_pin": "739164"}).status_code == 200

    assert _login(client, "pemilik", "739164").status_code == 200


# ---- Perangkat yang dikenal ----

def test_a_stranger_cannot_lock_a_device_that_signed_in_before(client, db_session):
    _add_user(db_session, "pemilik")
    device = _login(client, "pemilik", PIN).json()["device_token"]
    _past_failures(db_session, "pemilik", 30, timedelta(minutes=1))

    assert _login(client, "pemilik", PIN).status_code == 429
    assert _login(client, "pemilik", PIN, device).status_code == 200


def test_a_known_device_has_its_own_limit(client, db_session):
    _add_user(db_session, "pemilik")
    device = _login(client, "pemilik", PIN).json()["device_token"]
    for _ in range(10):
        assert _login(client, "pemilik", WRONG_PIN, device).status_code == 401

    assert _login(client, "pemilik", PIN, device).status_code == 429
    assert _login(client, "pemilik", PIN).status_code == 200


def test_one_device_is_shared_by_several_people(client, db_session):
    _add_user(db_session, "pemilik")
    _add_user(db_session, "pemilik2")
    device = _login(client, "pemilik", PIN).json()["device_token"]
    device = _login(client, "pemilik2", PIN, device).json()["device_token"]
    for username in ("pemilik", "pemilik2"):
        _past_failures(db_session, username, 30, timedelta(minutes=1))
        assert _login(client, username, PIN, device).status_code == 200


@pytest.mark.parametrize("case", ["orang lain", "PIN sudah diganti", "palsu", "token sesi"])
def test_a_device_token_only_helps_its_own_account(client, db_session, case):
    owner = _add_user(db_session, "pemilik")
    _add_user(db_session, "pegawai")
    signed_in = _login(client, "pegawai" if case == "orang lain" else "pemilik", PIN).json()
    device = {"palsu": "a.b.c", "token sesi": signed_in["access_token"]}.get(case, signed_in["device_token"])
    if case == "PIN sudah diganti":
        service.update_user_pin(db_session, owner, "739164")
    _past_failures(db_session, "pemilik", 30, timedelta(seconds=-1))

    assert _login(client, "pemilik", PIN, device).status_code == 429


def test_a_device_token_is_not_a_session(client, db_session):
    _add_user(db_session, "pemilik")
    device = _login(client, "pemilik", PIN).json()["device_token"]
    assert client.get("/auth/me", headers={"Authorization": f"Bearer {device}"}).status_code == 401


# ---- Hitungan terpisah ----

def test_a_stranger_cannot_block_changes_in_an_open_session(client, db_session):
    _add_user(db_session, "pemilik")
    session = {"Authorization": f"Bearer {_login(client, 'pemilik', PIN).json()['access_token']}"}
    _past_failures(db_session, "pemilik", 30, timedelta(minutes=1))

    changed = client.post(
        "/auth/change-password", headers=session, json={"current_pin": PIN, "new_pin": "739164"}
    )
    assert changed.status_code == 200, changed.text


def test_wrong_pins_in_a_session_are_still_limited(client, db_session):
    _add_user(db_session, "pemilik")
    session = {"Authorization": f"Bearer {_login(client, 'pemilik', PIN).json()['access_token']}"}
    _past_failures(db_session, "pemilik", 10, timedelta(minutes=1), reason="email_reauth_failed")

    changed = client.post(
        "/auth/change-password", headers=session, json={"current_pin": PIN, "new_pin": "739164"}
    )
    assert changed.status_code == 429


def test_the_user_list_shows_a_lock_until_it_is_opened(admin_client, db_session):
    add_branch(db_session, 1)
    cashier = _add_user(db_session, "kasir", role="cashier", store_nbr=1)
    _past_failures(db_session, "kasir", 20, timedelta(hours=2))

    def locked():
        users = admin_client.get("/auth/users").json()
        return next(user["login_locked"] for user in users if user["username"] == "kasir")

    assert locked() is True
    assert admin_client.post(f"/auth/users/{cashier.id}/unlock-login").status_code == 200
    assert locked() is False
    assert _login(admin_client, "kasir", PIN).status_code == 200


# ---- Batas per fitur ----

def test_the_receipt_number_limit_counts_every_number(login_as):
    client = login_as("cashier", 1)
    answers = [client.get(f"/transactions/by-number/{number:08x}").status_code for number in range(31)]
    assert answers == [404] * 30 + [429]


def test_the_refund_limit_counts_every_sale(login_as):
    client = login_as("cashier", 1)
    item = {"item_id": "00000000-0000-0000-0000-000000000001", "quantity": 1}
    refund = {"items": [item], "reason": "damaged", "total_amount": 0}
    answers = [
        client.post(f"/transactions/00000000-0000-0000-0000-{sale:012d}/refunds", json=refund).status_code
        for sale in range(6)
    ]
    assert answers[-1] == 429 and 429 not in answers[:-1]


# ---- Catatan masuk ----

def test_a_long_user_agent_is_cut(client, db_session):
    client.post(
        "/auth/login", data={"username": "siapa", "password": TEST_PIN}, headers={"User-Agent": "x" * 20_000}
    )
    assert len(db_session.query(LoginActivity).one().user_agent) == 512
