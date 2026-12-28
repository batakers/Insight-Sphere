"""PIN persetujuan atasan: terpisah dari PIN masuk, dan setiap pemakaiannya dikabarkan (SPEC 4.1, 4.12, T12-07)."""
import pyotp
import pytest

from core.rate_limit import limiter
from domains.identity import service, supervisor
from domains.identity.demo import DEMO_ACCOUNTS
from domains.identity.models import LoginActivity, User
from domains.notification.models import Notification
from domains.observability.models import AuditEvent
from domains.settings import repository as settings_repo
from tests.domains.test_refunds import cashier, db_session, shop  # noqa: F401  (fixture)
from tests.factories import add_branch

PIN = "482615"
APPROVAL_PIN = "739164"
PATH = "/auth/approval-pin"


def _add_user(db, username, role="owner", **fields):
    if fields.get("store_nbr"):
        add_branch(db, fields["store_nbr"])
    user = User(username=username, full_name=username.title(), role=role, pin_hash=service.get_pin_hash(PIN), **fields)
    db.add(user)
    db.commit()
    return user


def _sign_in(client, username, pin=PIN):
    limiter.reset()
    return client.post("/auth/login", data={"username": username, "password": pin})


def _headers(client, username):
    return {"Authorization": f"Bearer {_sign_in(client, username).json()['access_token']}"}


def _approve(db, username, pin):
    return supervisor.verify_supervisor_pin(
        db, username=username, pin=pin, requested_by="kasir", ip_address=None, user_agent=None
    )


# --- Membuat ---


@pytest.mark.parametrize(("role", "store_nbr"), [("owner", None), ("inventory_manager", 1)])
def test_a_supervisor_makes_an_approval_pin_with_the_sign_in_pin(client, db_session, role, store_nbr):  # noqa: F811
    _add_user(db_session, "atasan", role, store_nbr=store_nbr)
    headers = _headers(client, "atasan")
    assert client.get("/auth/me", headers=headers).json()["approval_pin"] == "missing"

    made = client.post(PATH, headers=headers, json={"new_pin": APPROVAL_PIN, "current_pin": PIN})

    assert made.status_code == 200, made.text
    assert client.get("/auth/me", headers=headers).json()["approval_pin"] == "set"
    assert _approve(db_session, "atasan", APPROVAL_PIN).username == "atasan"
    event = db_session.query(AuditEvent).filter_by(event_type="APPROVAL_PIN_SET").one()
    assert APPROVAL_PIN not in str(event.event_data)


def test_the_two_pins_do_not_replace_each_other(client, db_session):  # noqa: F811
    _add_user(db_session, "atasan")
    headers = _headers(client, "atasan")
    with pytest.raises(supervisor.SupervisorPinRejected):
        _approve(db_session, "atasan", PIN)  # belum punya PIN persetujuan
    client.post(PATH, headers=headers, json={"new_pin": APPROVAL_PIN, "current_pin": PIN})

    with pytest.raises(supervisor.SupervisorPinRejected):
        _approve(db_session, "atasan", PIN)
    assert _sign_in(client, "atasan", APPROVAL_PIN).status_code == 401


@pytest.mark.parametrize(
    ("new_pin", "code"), [("123456", "PIN_MUDAH_DITEBAK"), (PIN, "PIN_SAMA_DENGAN_PIN_LAIN")]
)
def test_an_easy_or_reused_approval_pin_is_refused(client, db_session, new_pin, code):  # noqa: F811
    _add_user(db_session, "atasan")
    refused = client.post(PATH, headers=_headers(client, "atasan"), json={"new_pin": new_pin, "current_pin": PIN})
    assert (refused.status_code, refused.json()["detail"]["code"]) == (400, code)
    assert db_session.query(User).one().approval_pin_hash is None


def test_an_approval_pin_has_six_digits(client, db_session):  # noqa: F811
    _add_user(db_session, "atasan")
    short = client.post(PATH, headers=_headers(client, "atasan"), json={"new_pin": "7391", "current_pin": PIN})
    assert short.status_code == 422


def test_the_sign_in_pin_cannot_become_the_approval_pin(client, db_session):  # noqa: F811
    _add_user(db_session, "atasan", approval_pin_hash=service.get_pin_hash(APPROVAL_PIN))
    changed = client.post(
        "/auth/change-password", headers=_headers(client, "atasan"), json={"current_pin": PIN, "new_pin": APPROVAL_PIN}
    )
    assert (changed.status_code, changed.json()["detail"]["code"]) == (400, "PIN_SAMA_DENGAN_PIN_LAIN")


def test_a_wrong_sign_in_pin_is_refused_and_counted(client, db_session):  # noqa: F811
    _add_user(db_session, "atasan")
    headers = _headers(client, "atasan")
    for _ in range(10):
        limiter.reset()
        wrong = client.post(PATH, headers=headers, json={"new_pin": APPROVAL_PIN, "current_pin": "000000"})
        assert wrong.status_code == 401
    limiter.reset()
    assert client.post(PATH, headers=headers, json={"new_pin": APPROVAL_PIN, "current_pin": PIN}).status_code == 429


def test_2fa_asks_for_a_code_too(client, db_session):  # noqa: F811
    secret = pyotp.random_base32()
    user = _add_user(db_session, "atasan")
    headers = _headers(client, "atasan")
    user.two_factor_enabled, user.two_factor_secret = True, secret
    db_session.commit()
    body = {"new_pin": APPROVAL_PIN, "current_pin": PIN}

    assert client.post(PATH, headers=headers, json=body).status_code == 401
    assert client.post(PATH, headers=headers, json={**body, "code": pyotp.TOTP(secret).now()}).status_code == 200


def test_a_cashier_and_a_demo_account_cannot_make_one(client, db_session):  # noqa: F811
    _add_user(db_session, "kasir_x", "cashier", store_nbr=1)
    body = {"new_pin": APPROVAL_PIN, "current_pin": PIN}
    headers = _headers(client, "kasir_x")
    assert client.post(PATH, headers=headers, json=body).status_code == 403
    assert client.get("/auth/me", headers=headers).json()["approval_pin"] is None

    _add_user(db_session, DEMO_ACCOUNTS["owner"])
    settings_repo.add(db_session).is_demo = True
    db_session.commit()
    assert client.post(PATH, headers=_headers(client, DEMO_ACCOUNTS["owner"]), json=body).status_code == 403


# --- Memakai ---


def test_every_approval_is_told_to_the_supervisor(cashier):  # noqa: F811
    db = cashier.db
    owner = db.query(User).filter_by(username="pemilik").one()
    sale = cashier.sell({"PEN-1": 2})
    assert cashier.refund(sale, {"PEN-1": 2}).status_code == 201
    line = {"product_id": str(cashier.product().id), "quantity": 1, "discount_pct": 10}
    approved = cashier.client.post(
        "/transactions/discount-approvals",
        json={"username": "pemilik", "pin": PIN, "store_nbr": 1, "items": [line]},
    )
    assert approved.status_code == 201, approved.text

    told = db.query(Notification).filter_by(recipient_id=owner.id).order_by(Notification.created_at).all()
    assert [row.meta_data["kind"] for row in told] == ["refund", "discount"]
    assert [row.meta_data["amount"] for row in told] == [20_000, 1_000]
    assert {row.title for row in told} == {"PIN persetujuan kamu dipakai"}
    assert "Refund Rp 20.000 di Cabang 1" in told[0].message


def test_a_refund_by_the_owner_tells_nobody(shop):  # noqa: F811
    shop.login("pemilik").open_shift()
    sale = shop.sell()
    assert shop.refund(sale).status_code == 201
    assert shop.db.query(Notification).count() == 0


def test_a_refused_approval_tells_nobody(cashier):  # noqa: F811
    sale = cashier.sell({"PEN-1": 1})
    assert cashier.refund(sale, pin="000000").status_code == 403
    assert cashier.db.query(Notification).count() == 0


def test_a_demo_account_cannot_lock_a_real_supervisor(shop, monkeypatch):  # noqa: F811
    """Akun demo tidak pernah terkunci, jadi tebakannya tidak boleh dihitung ke atasan di luar data demo."""
    shop.login("kasir_a").open_shift()
    sale = shop.sell()
    monkeypatch.setattr(supervisor, "is_demo_account", lambda db, username: username in ("kasir_a", "demo_pemilik"))
    for _ in range(3):
        limiter.reset()
        assert shop.refund(sale, pin="000000").json()["detail"]["code"] == "PENYETUJU_DITOLAK"

    limiter.reset()
    right = shop.refund(sale).json()["detail"]["code"]
    assert right == "PENYETUJU_DITOLAK", "PIN yang benar pun dijawab sama"

    assert shop.db.query(LoginActivity).filter_by(username_attempted="pemilik").count() == 0
    assert supervisor.approval_lock_wait(shop.db, "pemilik", "kasir_b") == 0
