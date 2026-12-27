"""Diskon dengan PIN atasan (SPEC 4.1).

- `POST /transactions/discount-approvals`: atasan memasukkan username dan PIN di
  layar kasir; server memberi kode sekali pakai (5 menit, kasir dan cabang itu,
  isi keranjang itu).
- `POST /transactions/`: diskon dari kasir hanya diterima dengan kode itu.

Memakai fixture `test_checkout_integrity.py`: engine SQLite sendiri dengan
commit dan rollback sungguhan.
"""
import hashlib
from datetime import timedelta

import bcrypt
import pytest

from core.base_model import get_utc_now
from core.security import get_current_user_payload
from core.rate_limit import limiter
from domains.identity import service as identity_service
from domains.identity import supervisor
from domains.identity.models import LoginActivity, LoginStatus, User
from domains.inventory.models import Product
from domains.notification.models import Notification
from domains.observability.models import AuditEvent
from domains.sales.models import DiscountApproval, Transaction, TransactionItem
from main import app
from domains.identity.constants import APPROVAL_FAILURE_REASONS, MAX_APPROVAL_FAILURES_PER_DAY
from tests.conftest_values import LOGIN_FAILURE_LIMIT
from tests.factories import counted_failures
from tests.domains.test_checkout_integrity import (  # noqa: F401  (fixture)
    ADMIN_USERNAME,
    CASHIER_USERNAME,
    OTHER_STORE_NBR,
    STORE_NBR,
    _add_product,
    _item,
    _move_shift,
    _stock,
    _transaction,
    _transaction_count,
    _user_id,
    admin_checkout_client,
    anonymous_client,
    checkout_client,
    session_factory,
)

APPROVALS = "/transactions/discount-approvals"
PIN = "482615"
WRONG_PIN = "0000"
OWNER = "pemilik"
MANAGER = "manajer_toko_1"
OTHER_MANAGER = "manajer_toko_2"
SECOND_CASHIER = "kasir_kedua"


@pytest.fixture(autouse=True)
def _fresh_rate_limit(monkeypatch):
    dummy = bcrypt.hashpw(b"dummy-pin", bcrypt.gensalt(rounds=4)).decode("utf-8")
    monkeypatch.setattr(identity_service, "_dummy_pin_hash", lambda: dummy)
    limiter.reset()
    yield
    limiter.reset()


@pytest.fixture(autouse=True)
def staff(session_factory):  # noqa: F811
    """Atasan dan kasir kedua dengan PIN sungguhan (bcrypt murah)."""
    pin_hash = bcrypt.hashpw(PIN.encode(), bcrypt.gensalt(rounds=4)).decode()
    people = [
        (OWNER, "owner", None, "Ibu Lisna"),
        (MANAGER, "inventory_manager", STORE_NBR, "Budi Manajer"),
        (OTHER_MANAGER, "inventory_manager", OTHER_STORE_NBR, "Manajer Lain"),
        (SECOND_CASHIER, "cashier", STORE_NBR, "Kasir Kedua"),
    ]
    with session_factory() as db:
        for username, role, store_nbr, full_name in people:
            db.add(User(username=username, role=role, store_nbr=store_nbr, full_name=full_name, pin_hash=pin_hash,
                        approval_pin_hash=pin_hash))
        db.commit()


def _login(username, role, store_nbr):
    app.dependency_overrides[get_current_user_payload] = lambda: {
        "sub": username, "role": role, "store_nbr": store_nbr,
    }


def _discounted(product_id, quantity=1, discount_pct=0.0, version=1):
    return {**_item(product_id, quantity, version=version), "discount_pct": discount_pct}


def _approval_request(items, discount_pct=0.0, username=OWNER, pin=PIN, **extra):
    return {
        "username": username,
        "pin": pin,
        "store_nbr": STORE_NBR,
        "discount_pct": discount_pct,
        "items": [
            {"product_id": i["product_id"], "quantity": i["quantity"], "discount_pct": i.get("discount_pct", 0.0)}
            for i in items
        ],
        **extra,
    }


def _approve(client, items, discount_pct=0.0, **kwargs):
    response = client.post(APPROVALS, json=_approval_request(items, discount_pct, **kwargs))
    assert response.status_code == 201, response.text
    return response.json()


def _error_code(response):
    return response.json()["detail"]["code"]


def _set_expiry(session_factory, moment):  # noqa: F811
    with session_factory() as db:
        db.query(DiscountApproval).update({"expires_at": moment})
        db.commit()


# ---------------------------------------------------------------------------
# Kasir tidak bisa memberi diskon sendiri
# ---------------------------------------------------------------------------

@pytest.mark.parametrize(
    ("item_pct", "transaction_pct"),
    [pytest.param(10.0, 0.0, id="item-discount"), pytest.param(0.0, 10.0, id="transaction-discount")],
)
def test_cashier_cannot_give_a_discount_without_approval(checkout_client, session_factory, item_pct, transaction_pct):  # noqa: F811
    product_id = _add_product(session_factory, sku="DSC-1", base_price=75_000.0)

    response = checkout_client.post(
        "/transactions/",
        json=_transaction([_discounted(product_id, 1, item_pct)], discount_pct=transaction_pct),
    )

    assert response.status_code == 403, response.text
    assert _error_code(response) == "DISKON_BUTUH_PERSETUJUAN"
    assert _transaction_count(session_factory) == 0
    assert _stock(session_factory, product_id) == (10, 1)


def test_cashier_with_an_old_admin_token_still_needs_approval(checkout_client, session_factory):  # noqa: F811
    """Peran dibaca dari tabel users: token lama setelah perannya diturunkan tidak berlaku untuk diskon."""
    _login(CASHIER_USERNAME, "admin", None)
    product_id = _add_product(session_factory, sku="DSC-2", base_price=75_000.0)

    response = checkout_client.post(
        "/transactions/", json=_transaction([_discounted(product_id, 1, 10.0)])
    )

    assert response.status_code == 403, response.text
    assert _error_code(response) == "DISKON_BUTUH_PERSETUJUAN"
    assert _transaction_count(session_factory) == 0


@pytest.mark.parametrize("discount_pct", [-1, 100.01, 10.123, "NaN"])
def test_discount_must_be_a_percent_between_0_and_100(checkout_client, session_factory, discount_pct):  # noqa: F811
    product_id = _add_product(session_factory, sku="DSC-3", base_price=75_000.0)

    checkout = checkout_client.post(
        "/transactions/", json=_transaction([_discounted(product_id, 1, discount_pct)])
    )
    approval = checkout_client.post(APPROVALS, json=_approval_request([_discounted(product_id)], discount_pct))

    assert (checkout.status_code, approval.status_code) == (422, 422)
    assert _transaction_count(session_factory) == 0


# ---------------------------------------------------------------------------
# Persetujuan atasan, lalu penjualan
# ---------------------------------------------------------------------------

def test_approved_discount_is_recorded_with_the_approver(checkout_client, session_factory):  # noqa: F811
    first_id = _add_product(session_factory, sku="APR-1", base_price=50_000.0)
    second_id = _add_product(session_factory, sku="APR-2", base_price=25_000.0)
    items = [_discounted(first_id, 1, 10.0), _discounted(second_id, 1)]

    approval = _approve(checkout_client, items, discount_pct=5.0)
    response = checkout_client.post(
        "/transactions/",
        json=_transaction(items, discount_pct=5.0, discount_approval_code=approval["approval_code"]),
    )

    # 75.000 - 5.000 (10% barang pertama) = 70.000; 5% dari sisanya = 3.500.
    assert response.status_code == 201, response.text
    data = response.json()
    assert (data["subtotal_amount"], data["discount_amount"], data["total_amount"]) == (75_000, 8_500, 66_500)
    assert data["discount_pct"] == 5.0
    assert data["discount_approved_by"] == str(_user_id(session_factory, OWNER))
    assert data["discount_approved_by_name"] == "Ibu Lisna"
    assert data["cashier_id"] == str(_user_id(session_factory, CASHIER_USERNAME))

    with session_factory() as db:
        transaction = db.query(Transaction).one()
        assert (transaction.subtotal_amount, transaction.discount_amount, transaction.total_amount) == (
            75_000, 8_500, 66_500,
        )
        assert transaction.discount_approved_by == _user_id(session_factory, OWNER)
        rows = {str(row.product_id): row for row in db.query(TransactionItem).all()}
        assert (rows[first_id].discount_pct, rows[first_id].discount_amount) == (10.0, 5_000)
        assert (rows[second_id].discount_pct, rows[second_id].discount_amount) == (0.0, 0)
        assert sum(row.subtotal for row in rows.values()) == transaction.total_amount
        used = db.query(DiscountApproval).one()
        assert used.used_at is not None
        assert used.transaction_id == transaction.id


def test_approval_answer_shows_the_totals_the_sale_will_record(checkout_client, session_factory):  # noqa: F811
    product_id = _add_product(session_factory, sku="APR-3", base_price=3_333.0)
    items = [_discounted(product_id, 2, 12.5)]

    approval = _approve(checkout_client, items, discount_pct=10.0)
    sale = checkout_client.post(
        "/transactions/",
        json=_transaction(items, discount_pct=10.0, discount_approval_code=approval["approval_code"]),
    ).json()

    for key in ("subtotal_amount", "discount_amount", "total_amount", "discount_pct"):
        assert approval[key] == sale[key]
    assert approval["items"] == sale["items"]
    assert approval["approved_by"] == {
        "id": str(_user_id(session_factory, OWNER)), "name": "Ibu Lisna", "role": "owner",
    }
    assert approval["expires_in_seconds"] == 300


def test_approval_code_and_pin_are_not_stored_in_plain_text(checkout_client, session_factory):  # noqa: F811
    product_id = _add_product(session_factory, sku="APR-4", base_price=5_000.0)

    approval = _approve(checkout_client, [_discounted(product_id, 1, 10.0)])

    with session_factory() as db:
        row = db.query(DiscountApproval).one()
        assert row.code_hash == hashlib.sha256(approval["approval_code"].encode()).hexdigest()
        audit = db.query(AuditEvent).filter(AuditEvent.event_type == "DISCOUNT_APPROVED").one()
        assert approval["approval_code"] not in str(audit.event_data)
        assert PIN not in audit.event_data.values()
        assert audit.event_data["approved_by"] == str(_user_id(session_factory, OWNER))
        assert audit.event_data["cashier_id"] == str(_user_id(session_factory, CASHIER_USERNAME))
        assert audit.event_data["ip_address"]
        assert audit.store_nbr == STORE_NBR


def test_inventory_manager_approves_only_for_the_own_branch(checkout_client, session_factory):  # noqa: F811
    product_id = _add_product(session_factory, sku="APR-5", base_price=5_000.0)
    items = [_discounted(product_id, 1, 10.0)]

    own = checkout_client.post(APPROVALS, json=_approval_request(items, username=MANAGER))
    other = checkout_client.post(APPROVALS, json=_approval_request(items, username=OTHER_MANAGER))

    assert own.status_code == 201, own.text
    assert other.status_code == 403, other.text
    assert _error_code(other) == "PENYETUJU_TIDAK_BERHAK"


def test_cashier_cannot_approve_a_discount(checkout_client, session_factory):  # noqa: F811
    product_id = _add_product(session_factory, sku="APR-6", base_price=5_000.0)

    response = checkout_client.post(
        APPROVALS, json=_approval_request([_discounted(product_id, 1, 10.0)], username=SECOND_CASHIER)
    )

    assert response.status_code == 403, response.text
    assert _error_code(response) == "PENYETUJU_TIDAK_BERHAK"
    with session_factory() as db:
        assert db.query(DiscountApproval).count() == 0
        audit = db.query(AuditEvent).filter(AuditEvent.event_type == "DISCOUNT_APPROVAL_REJECTED").one()
        assert audit.event_data["reason"] == "PENYETUJU_TIDAK_BERHAK"


def test_approval_without_any_discount_is_rejected_before_the_pin_is_checked(checkout_client, session_factory):  # noqa: F811
    product_id = _add_product(session_factory, sku="APR-7", base_price=5_000.0)

    response = checkout_client.post(APPROVALS, json=_approval_request([_discounted(product_id)], pin=WRONG_PIN))

    assert response.status_code == 400, response.text
    assert _error_code(response) == "DISKON_KOSONG"
    with session_factory() as db:
        assert db.query(LoginActivity).count() == 0


def test_approval_requires_login(anonymous_client, session_factory):  # noqa: F811
    product_id = _add_product(session_factory, sku="APR-8", base_price=5_000.0)

    response = anonymous_client.post(APPROVALS, json=_approval_request([_discounted(product_id, 1, 10.0)]))

    assert response.status_code == 401


def test_cashier_cannot_request_an_approval_for_another_branch(checkout_client, session_factory):  # noqa: F811
    product_id = _add_product(session_factory, sku="APR-9", base_price=5_000.0, store_nbr=OTHER_STORE_NBR)

    response = checkout_client.post(
        APPROVALS, json=_approval_request([_discounted(product_id, 1, 10.0)], store_nbr=OTHER_STORE_NBR)
    )

    assert response.status_code == 403, response.text
    assert _error_code(response) == "AKSES_TOKO_DITOLAK"


# ---------------------------------------------------------------------------
# Kode hanya berlaku sekali, 5 menit, untuk kasir, cabang, dan keranjang itu
# ---------------------------------------------------------------------------

def test_approval_code_works_only_once(checkout_client, session_factory):  # noqa: F811
    product_id = _add_product(session_factory, sku="ONE-1", base_price=5_000.0)
    approval = _approve(checkout_client, [_discounted(product_id, 1, 10.0)])

    def _pay(client_txn_id, version):
        return checkout_client.post(
            "/transactions/",
            json=_transaction(
                [_discounted(product_id, 1, 10.0, version=version)],
                client_txn_id=client_txn_id,
                discount_approval_code=approval["approval_code"],
            ),
        )

    assert _pay("sale-1", 1).status_code == 201
    second = _pay("sale-2", 2)

    assert second.status_code == 409, second.text
    assert _error_code(second) == "PERSETUJUAN_TIDAK_BERLAKU"
    assert _transaction_count(session_factory) == 1
    assert _stock(session_factory, product_id) == (9, 2)


def test_expired_approval_code_is_rejected(checkout_client, session_factory):  # noqa: F811
    product_id = _add_product(session_factory, sku="EXP-1", base_price=5_000.0)
    items = [_discounted(product_id, 1, 10.0)]
    approval = _approve(checkout_client, items)
    _set_expiry(session_factory, get_utc_now() - timedelta(seconds=1))

    response = checkout_client.post(
        "/transactions/", json=_transaction(items, discount_approval_code=approval["approval_code"])
    )

    assert response.status_code == 409, response.text
    assert _error_code(response) == "PERSETUJUAN_TIDAK_BERLAKU"
    assert _transaction_count(session_factory) == 0


def test_approval_lasts_five_minutes(checkout_client, session_factory):  # noqa: F811
    product_id = _add_product(session_factory, sku="EXP-2", base_price=5_000.0)
    before = get_utc_now()

    _approve(checkout_client, [_discounted(product_id, 1, 10.0)])

    with session_factory() as db:
        expires_at = db.query(DiscountApproval.expires_at).scalar().replace(tzinfo=before.tzinfo)
    assert timedelta(minutes=5) <= expires_at - before < timedelta(minutes=5, seconds=30)


def test_approval_code_belongs_to_the_cashier_who_asked(checkout_client, session_factory):  # noqa: F811
    product_id = _add_product(session_factory, sku="OWN-1", base_price=5_000.0)
    items = [_discounted(product_id, 1, 10.0)]
    approval = _approve(checkout_client, items)

    _login(SECOND_CASHIER, "cashier", STORE_NBR)
    _move_shift(session_factory, SECOND_CASHIER, STORE_NBR)
    response = checkout_client.post(
        "/transactions/", json=_transaction(items, discount_approval_code=approval["approval_code"])
    )

    assert response.status_code == 409, response.text
    assert _error_code(response) == "PERSETUJUAN_TIDAK_BERLAKU"
    assert _transaction_count(session_factory) == 0


@pytest.mark.parametrize(
    "change",
    [
        pytest.param({"quantity": 5}, id="more-of-the-item"),
        pytest.param({"item_pct": 50.0}, id="bigger-item-discount"),
        pytest.param({"transaction_pct": 20.0}, id="bigger-transaction-discount"),
        pytest.param({"extra_item": True}, id="another-item"),
    ],
)
def test_changed_cart_needs_a_new_approval(checkout_client, session_factory, change):  # noqa: F811
    product_id = _add_product(session_factory, sku="CRT-1", base_price=5_000.0)
    other_id = _add_product(session_factory, sku="CRT-2", base_price=500_000.0)
    approval = _approve(checkout_client, [_discounted(product_id, 1, 10.0)], discount_pct=5.0)

    items = [_discounted(product_id, change.get("quantity", 1), change.get("item_pct", 10.0))]
    if change.get("extra_item"):
        items.append(_discounted(other_id, 1))
    response = checkout_client.post(
        "/transactions/",
        json=_transaction(
            items,
            discount_pct=change.get("transaction_pct", 5.0),
            discount_approval_code=approval["approval_code"],
        ),
    )

    assert response.status_code == 409, response.text
    assert _error_code(response) == "PERSETUJUAN_TIDAK_COCOK"
    assert _transaction_count(session_factory) == 0
    with session_factory() as db:
        assert db.query(DiscountApproval).one().used_at is None


def test_price_change_after_the_approval_needs_a_new_approval(checkout_client, session_factory):  # noqa: F811
    """Atasan menyetujui jumlah uang tertentu, jadi total yang dicatat tidak boleh berbeda."""
    product_id = _add_product(session_factory, sku="PRC-1", base_price=5_000.0)
    items = [_discounted(product_id, 1, 50.0)]
    approval = _approve(checkout_client, items)
    with session_factory() as db:
        db.query(Product).filter(Product.sku == "PRC-1").update({"base_price": 50_000.0})
        db.commit()

    response = checkout_client.post(
        "/transactions/", json=_transaction(items, discount_approval_code=approval["approval_code"])
    )

    assert approval["total_amount"] == 2_500
    assert response.status_code == 409, response.text
    assert _error_code(response) == "PERSETUJUAN_TIDAK_COCOK"
    assert _transaction_count(session_factory) == 0


def test_splitting_a_line_cannot_round_the_discount_up(checkout_client, session_factory):  # noqa: F811
    # 4 x Rp 1 diskon 50% = Rp 2. Dipecah jadi 4 baris, tiap Rp 0,5 dibulatkan jadi Rp 1 dan totalnya Rp 0.
    product_id = _add_product(session_factory, sku="SPL-1", base_price=1.0)
    approval = _approve(checkout_client, [_discounted(product_id, 4, 50.0)])

    response = checkout_client.post(
        "/transactions/",
        json=_transaction(
            [_discounted(product_id, 1, 50.0, version=version) for version in (1, 2, 3, 4)],
            discount_approval_code=approval["approval_code"],
        ),
    )

    assert response.status_code == 409, response.text
    assert _error_code(response) == "PERSETUJUAN_TIDAK_COCOK"
    assert _transaction_count(session_factory) == 0


def test_approval_code_belongs_to_the_branch_it_was_asked_for(admin_checkout_client, session_factory):  # noqa: F811
    """Kode untuk cabang 1 tidak berlaku setelah akun yang sama pindah ke cabang 2."""
    _login(SECOND_CASHIER, "cashier", STORE_NBR)
    product_id = _add_product(session_factory, sku="BRC-1", base_price=5_000.0, store_nbr=OTHER_STORE_NBR)
    items = [_discounted(product_id, 1, 10.0)]
    approval = _approve(admin_checkout_client, items)

    _login(SECOND_CASHIER, "cashier", OTHER_STORE_NBR)
    _move_shift(session_factory, SECOND_CASHIER, OTHER_STORE_NBR)
    response = admin_checkout_client.post(
        "/transactions/",
        json=_transaction(items, store_nbr=OTHER_STORE_NBR, discount_approval_code=approval["approval_code"]),
    )

    assert response.status_code == 409, response.text
    assert _error_code(response) == "PERSETUJUAN_TIDAK_BERLAKU"
    assert _transaction_count(session_factory) == 0


def test_same_cart_in_another_order_keeps_the_approval(checkout_client, session_factory):  # noqa: F811
    first_id = _add_product(session_factory, sku="ORD-1", base_price=5_000.0)
    second_id = _add_product(session_factory, sku="ORD-2", base_price=2_000.0)
    items = [_discounted(first_id, 1, 10.0), _discounted(second_id, 2)]
    approval = _approve(checkout_client, items)

    response = checkout_client.post(
        "/transactions/",
        json=_transaction(items[::-1], discount_approval_code=approval["approval_code"]),
    )

    assert response.status_code == 201, response.text


def test_failed_sale_does_not_burn_the_approval(checkout_client, session_factory):  # noqa: F811
    product_id = _add_product(session_factory, sku="BRN-9", base_price=5_000.0, version=3)
    items = [_discounted(product_id, 1, 10.0, version=1)]
    approval = _approve(checkout_client, items)

    stale = checkout_client.post(
        "/transactions/", json=_transaction(items, discount_approval_code=approval["approval_code"])
    )
    retry = checkout_client.post(
        "/transactions/",
        json=_transaction(
            [_discounted(product_id, 1, 10.0, version=3)], discount_approval_code=approval["approval_code"]
        ),
    )

    assert (stale.status_code, _error_code(stale)) == (409, "STOK_CONFLICT")
    assert retry.status_code == 201, retry.text


# ---------------------------------------------------------------------------
# PIN salah
# ---------------------------------------------------------------------------

@pytest.mark.parametrize("username", [OWNER, "tidak_ada"])
def test_wrong_pin_and_unknown_user_get_the_same_answer(checkout_client, session_factory, username):  # noqa: F811
    product_id = _add_product(session_factory, sku="PIN-1", base_price=5_000.0)

    response = checkout_client.post(
        APPROVALS,
        json=_approval_request([_discounted(product_id, 1, 10.0)], username=username, pin=WRONG_PIN),
    )

    # Bukan 401: frontend mengeluarkan pengguna yang login setiap kali menerima 401.
    assert response.status_code == 403, response.text
    assert response.json()["detail"] == {
        "code": "PENYETUJU_DITOLAK", "message": "Approver username or PIN is incorrect.",
    }
    with session_factory() as db:
        activity = db.query(LoginActivity).filter_by(failure_reason="supervisor_approval_failed").one()
        assert (activity.username_attempted, activity.status) == (username, LoginStatus.FAILED)
        typist = db.query(LoginActivity).filter_by(failure_reason="approval_guess").one()
        assert (typist.username_attempted, typist.user_id) == (CASHIER_USERNAME, None)
        audit = db.query(AuditEvent).filter(AuditEvent.event_type == "DISCOUNT_APPROVAL_REJECTED").one()
        assert audit.event_data["cashier_id"] == str(_user_id(session_factory, CASHIER_USERNAME))
        assert audit.event_data["reason"] == "PENYETUJU_DITOLAK"
        assert db.query(DiscountApproval).count() == 0


def test_inactive_supervisor_cannot_approve(checkout_client, session_factory):  # noqa: F811
    product_id = _add_product(session_factory, sku="PIN-2", base_price=5_000.0)
    with session_factory() as db:
        db.query(User).filter(User.username == OWNER).update({"is_active": False})
        db.commit()

    response = checkout_client.post(APPROVALS, json=_approval_request([_discounted(product_id, 1, 10.0)]))

    assert response.status_code == 403, response.text
    assert _error_code(response) == "PENYETUJU_DITOLAK"


def test_approval_attempts_are_limited_to_five_per_minute(checkout_client, session_factory):  # noqa: F811
    product_id = _add_product(session_factory, sku="PIN-3", base_price=5_000.0)
    body = _approval_request([_discounted(product_id, 1, 10.0)], pin=WRONG_PIN)

    answers = [checkout_client.post(APPROVALS, json=body).status_code for _ in range(6)]

    assert answers == [403] * 5 + [429]


def _guess(client, items, times, **request):
    """`times` PIN salah, tanpa terhalang batas per menit."""
    for _ in range(times):
        limiter.reset()
        assert client.post(APPROVALS, json=_approval_request(items, pin=WRONG_PIN, **request)).status_code == 403
    limiter.reset()


def test_wrong_pins_at_the_register_lock_approvals_but_not_the_sign_in(checkout_client, session_factory):  # noqa: F811
    product_id = _add_product(session_factory, sku="PIN-4", base_price=5_000.0)
    items = [_discounted(product_id, 1, 10.0)]
    _guess(checkout_client, items, LOGIN_FAILURE_LIMIT)

    # PIN yang benar pun ditolak di layar kasir, tetapi keduanya tidak terkunci dari akunnya.
    approval = checkout_client.post(APPROVALS, json=_approval_request(items))
    login = checkout_client.post("/auth/login", data={"username": OWNER, "password": PIN})

    assert approval.status_code == 429, approval.text
    assert _error_code(approval) == "PENYETUJU_TERKUNCI"
    assert 0 < int(approval.headers["Retry-After"]) <= 900
    assert login.status_code == 200, login.text
    with session_factory() as db:
        assert identity_service.login_lock_wait(db, CASHIER_USERNAME) == 0


def _pin_of(db, username):
    return supervisor.verify_supervisor_pin(
        db, username=username, pin=PIN, requested_by="kasir_lain", ip_address=None, user_agent=None
    )


def test_the_account_that_guesses_is_locked_not_the_supervisor(checkout_client, session_factory):  # noqa: F811
    product_id = _add_product(session_factory, sku="PIN-7", base_price=5_000.0)
    items = [_discounted(product_id, 1, 10.0)]
    _guess(checkout_client, items, LOGIN_FAILURE_LIMIT - 1)
    _guess(checkout_client, items, 1, username="tidak_ada")  # berpindah nama atasan tidak memberi jatah baru

    assert _error_code(checkout_client.post(APPROVALS, json=_approval_request(items))) == "PENYETUJU_TERKUNCI"
    with session_factory() as db:
        assert _pin_of(db, OWNER).username == OWNER, "kasir lain tetap bisa memakai PIN atasan ini"


def test_a_new_pin_does_not_give_the_guesser_new_tries(checkout_client, session_factory):  # noqa: F811
    product_id = _add_product(session_factory, sku="PIN-8", base_price=5_000.0)
    items = [_discounted(product_id, 1, 10.0)]
    _guess(checkout_client, items, LOGIN_FAILURE_LIMIT)

    with session_factory() as db:
        cashier = db.query(User).filter_by(username=CASHIER_USERNAME).one()
        identity_service.update_user_pin(db, cashier, "915273")
        wait = supervisor.approval_lock_wait(db, OWNER, CASHIER_USERNAME)
        assert wait > 0
        identity_service.unlock_login(db, actor=db.query(User).filter_by(username=OWNER).one(), target=cashier)
        assert supervisor.approval_lock_wait(db, OWNER, CASHIER_USERNAME) == 0


def test_many_accounts_together_still_reach_a_daily_limit(checkout_client, session_factory):  # noqa: F811
    with session_factory() as db:
        for _ in range(MAX_APPROVAL_FAILURES_PER_DAY):
            identity_service.record_login_activity(
                db, username_attempted=OWNER, status=LoginStatus.FAILED, failure_reason="supervisor_approval_failed"
            )
        with pytest.raises(supervisor.SupervisorPinLocked):
            _pin_of(db, OWNER)


def test_the_supervisor_is_told_once_when_somebody_keeps_guessing(checkout_client, session_factory):  # noqa: F811
    product_id = _add_product(session_factory, sku="PIN-9", base_price=5_000.0)
    items = [_discounted(product_id, 1, 10.0)]
    _guess(checkout_client, items, LOGIN_FAILURE_LIMIT)
    checkout_client.post(APPROVALS, json=_approval_request(items, pin=WRONG_PIN))  # sudah terkunci

    with session_factory() as db:
        told = db.query(Notification).filter_by(recipient_id=_user_id(session_factory, OWNER)).one()
        assert told.title == "PIN persetujuanmu salah diketik berkali-kali"
        assert told.meta_data["cashier_id"] == str(_user_id(session_factory, CASHIER_USERNAME))


def test_the_user_list_shows_the_account_that_is_locked_from_approvals(session_factory):  # noqa: F811
    with session_factory() as db:
        for _ in range(LOGIN_FAILURE_LIMIT):
            identity_service.record_login_activity(
                db, username_attempted=CASHIER_USERNAME, status=LoginStatus.FAILED, failure_reason="approval_guess"
            )
        users = identity_service.with_login_state(db, db.query(User).all())

    assert [user["username"] for user in users if user["login_locked"]] == [CASHIER_USERNAME]


def test_a_stranger_at_the_sign_in_page_does_not_stop_approvals(checkout_client, session_factory):  # noqa: F811
    product_id = _add_product(session_factory, sku="PIN-6", base_price=5_000.0)
    with session_factory() as db:
        for _ in range(LOGIN_FAILURE_LIMIT * 3):
            identity_service.record_login_activity(
                db, username_attempted=OWNER, status=LoginStatus.FAILED, failure_reason="invalid_pin"
            )

    _approve(checkout_client, [_discounted(product_id, 1, 10.0)])


def test_approval_does_not_count_as_a_sign_in(checkout_client, session_factory):  # noqa: F811
    """Riwayat masuk atasan tidak terisi "berhasil masuk", dan hitungan PIN salah tidak dikosongkan."""
    product_id = _add_product(session_factory, sku="PIN-5", base_price=5_000.0)
    items = [_discounted(product_id, 1, 10.0)]
    checkout_client.post(APPROVALS, json=_approval_request(items, pin=WRONG_PIN))

    _approve(checkout_client, items)

    with session_factory() as db:
        assert db.query(LoginActivity).filter(LoginActivity.status == LoginStatus.SUCCESS).count() == 0
        assert counted_failures(db, OWNER, APPROVAL_FAILURE_REASONS) == 1


# ---------------------------------------------------------------------------
# Atasan yang melayani sendiri, kiriman ulang, dan penjualan offline
# ---------------------------------------------------------------------------

def test_admin_gives_a_discount_without_pin(admin_checkout_client, session_factory):  # noqa: F811
    product_id = _add_product(session_factory, sku="ADM-1", base_price=10_000.0)

    response = admin_checkout_client.post(
        "/transactions/", json=_transaction([_discounted(product_id, 2, 100.0)])
    )

    assert response.status_code == 201, response.text
    data = response.json()
    assert (data["subtotal_amount"], data["discount_amount"], data["total_amount"]) == (20_000, 20_000, 0)
    assert data["discount_approved_by"] == str(_user_id(session_factory, ADMIN_USERNAME))


def test_inventory_manager_gives_a_discount_at_the_own_branch(anonymous_client, session_factory):  # noqa: F811
    product_id = _add_product(session_factory, sku="MGR-1", base_price=10_000.0)
    _login(MANAGER, "inventory_manager", STORE_NBR)
    _move_shift(session_factory, MANAGER, STORE_NBR)
    try:
        response = anonymous_client.post("/transactions/", json=_transaction([_discounted(product_id, 1, 10.0)]))
    finally:
        app.dependency_overrides.pop(get_current_user_payload, None)

    assert response.status_code == 201, response.text
    assert response.json()["discount_approved_by"] == str(_user_id(session_factory, MANAGER))


def test_absurd_quantity_is_rejected_as_invalid_input(checkout_client, session_factory):  # noqa: F811
    product_id = _add_product(session_factory, sku="QTY-1", base_price=10_000.0)

    approval = checkout_client.post(APPROVALS, json=_approval_request([_discounted(product_id, 10**30, 10.0)]))
    sale = checkout_client.post("/transactions/", json=_transaction([_item(product_id, 10**30)]))

    assert (approval.status_code, sale.status_code) == (422, 422)


def test_sale_without_discount_has_no_approver(checkout_client, session_factory):  # noqa: F811
    product_id = _add_product(session_factory, sku="NON-1", base_price=10_000.0)

    data = checkout_client.post("/transactions/", json=_transaction([_item(product_id, 2)])).json()

    assert (data["subtotal_amount"], data["discount_amount"], data["total_amount"]) == (20_000, 0, 20_000)
    assert (data["discount_approved_by"], data["discount_approved_by_name"]) == (None, None)


def test_retry_of_an_approved_sale_returns_the_recorded_sale(checkout_client, session_factory):  # noqa: F811
    product_id = _add_product(session_factory, sku="RTY-1", base_price=5_000.0)
    items = [_discounted(product_id, 1, 10.0)]
    approval = _approve(checkout_client, items)
    body = _transaction(items, client_txn_id="retry", discount_approval_code=approval["approval_code"])

    first = checkout_client.post("/transactions/", json=body)
    second = checkout_client.post("/transactions/", json=body)

    assert (first.status_code, second.status_code) == (201, 201)
    assert first.json()["id"] == second.json()["id"]
    assert _transaction_count(session_factory) == 1


def test_same_client_txn_id_with_another_discount_is_another_sale(checkout_client, session_factory):  # noqa: F811
    product_id = _add_product(session_factory, sku="RTY-2", base_price=5_000.0)
    first = checkout_client.post(
        "/transactions/", json=_transaction([_item(product_id, 1)], client_txn_id="other-discount")
    )
    items = [_discounted(product_id, 1, 10.0, version=2)]
    approval = _approve(checkout_client, items)

    response = checkout_client.post(
        "/transactions/",
        json=_transaction(items, client_txn_id="other-discount", discount_approval_code=approval["approval_code"]),
    )

    assert first.status_code == 201
    assert response.status_code == 409, response.text
    assert _error_code(response) == "TRANSAKSI_SUDAH_TERCATAT"


def test_the_sale_shows_the_discount_and_the_approver(checkout_client, session_factory):  # noqa: F811
    product_id = _add_product(session_factory, sku="LST-1", base_price=5_000.0)
    items = [_discounted(product_id, 1, 10.0)]
    approval = _approve(checkout_client, items)
    sale = checkout_client.post(
        "/transactions/", json=_transaction(items, discount_approval_code=approval["approval_code"])
    ).json()

    row = checkout_client.get(f"/transactions/{sale['id']}").json()

    assert (row["subtotal_amount"], row["discount_amount"], row["total_amount"]) == (5_000, 500, 4_500)
    assert row["discount_approved_by_name"] == "Ibu Lisna"
