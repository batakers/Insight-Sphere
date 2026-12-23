"""Antrian pekerjaan (SPEC 4.8, T4-02): dibayar di depan, bernomor per cabang per hari, dan batal lewat refund."""
import uuid
from datetime import datetime, timedelta

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from core import clock
from core.clock import WIB
from core.database import Base
from core.security import get_current_user_payload
from domains.identity.models import User
from domains.inventory.models import Inventory, Product
from domains.queue.models import QueueOrder
from domains.queue.service import forget_old_phones
from domains.sales.models import Transaction
from main import app
from tests.factories import add_branch, add_open_shift

NOW = datetime(2026, 12, 23, 14, 30, tzinfo=WIB)
PEOPLE = {
    "ayu": ("cashier", 1), "budi": ("cashier", 2), "gita": ("inventory_manager", 1), "pemilik": ("owner", None),
}


@pytest.fixture
def db_session():
    """Commit dan rollback sungguhan (menggantikan fixture conftest yang dibungkus satu transaksi luar)."""
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(bind=engine)
    with sessionmaker(autocommit=False, autoflush=False, bind=engine)() as session:
        yield session
    engine.dispose()


@pytest.fixture
def shop(client, db_session, monkeypatch):
    shop = Shop(client, db_session)
    monkeypatch.setattr(clock, "now_wib", lambda: shop.now)
    monkeypatch.setattr("domains.sales.service.now_wib", lambda: shop.now)
    for store_nbr, name in ((1, "Rawamangun"), (2, "Pulogadung")):
        add_branch(db_session, store_nbr, name=name)
    for username, (role, store_nbr) in PEOPLE.items():
        db_session.add(
            User(username=username, role=role, store_nbr=store_nbr, full_name=username.title(), pin_hash="x")
        )
    services = (("JILID", 15_000, 60, True), ("FOTO", 3_000, 10, True), ("FC", 300, None, False))
    for sku, price, minutes, waiting in services:
        db_session.add(Product(
            sku=sku, name=sku.title(), category="Layanan", family="LAYANAN", unit="buku", base_price=price,
            is_service=True, needs_waiting=waiting, work_minutes=minutes,
        ))
    pen = Product(sku="PEN", name="Pulpen", category="ATK", family="ATK", base_price=2_500)
    db_session.add(pen)
    db_session.flush()
    db_session.add_all(Inventory(product_id=pen.id, store_nbr=number, current_stock=50) for number in (1, 2))
    db_session.commit()
    for username, store_nbr in (("ayu", 1), ("budi", 2), ("pemilik", 1)):
        add_open_shift(db_session, username, store_nbr)
    shop.login("ayu")
    yield shop
    app.dependency_overrides.pop(get_current_user_payload, None)


class Shop:
    def __init__(self, client, db):
        self.client, self.db, self.now, self.store_nbr = client, db, NOW, 1

    def login(self, username):
        role, store_nbr = PEOPLE[username]
        self.store_nbr = store_nbr or 1
        app.dependency_overrides[get_current_user_payload] = lambda: {
            "sub": username, "username": username, "role": role, "store_nbr": store_nbr,
        }
        return self

    def body(self, items=(("JILID", 1),), *, queued=("JILID", "FOTO"), queue=None, **extra):
        rows = []
        for sku, quantity in items:
            product = self.db.query(Product).filter_by(sku=sku).one()
            version = self.db.query(Inventory.version).filter_by(
                product_id=product.id, store_nbr=self.store_nbr).scalar()
            rows.append({"product_id": str(product.id), "quantity": quantity, "unit_price_at_time": 1,
                         "version_at_transaction": version or 0, "queued": sku in queued})
        return {"store_nbr": self.store_nbr, "payment_method": "QRIS", "items": rows,
                "queue": {"customer_name": "Rina"} if queue is None else queue, **extra}

    def post(self, *args, **kwargs):
        return self.client.post("/transactions/", json=self.body(*args, **kwargs))

    def order(self, *args, **kwargs):
        response = self.post(*args, **kwargs)
        assert response.status_code == 201, response.text
        return response.json()["queue"]

    def board(self, **params):
        response = self.client.get("/queue", params=params)
        assert response.status_code == 200, response.text
        return response.json()

    def move(self, order_id, current, status):
        return self.client.post(f"/queue/{order_id}/status", json={"current": current, "status": status})


def _code(response):
    return response.json()["detail"]["code"]


def _wib(text):
    return datetime.fromisoformat(text).astimezone(WIB)


# --- Masuk antrian saat dibayar ---


def test_a_paid_job_gets_a_number_and_a_promise(shop):
    ticket = shop.order((("JILID", 2), ("FOTO", 6), ("FC", 10), ("PEN", 1)))

    assert (ticket["code"], ticket["customer_name"], ticket["status"]) == ("A-001", "Rina", "waiting")
    assert _wib(ticket["due_at"]) == NOW + timedelta(minutes=60)  # pekerjaan yang paling lama
    row = shop.board()["items"][0]
    jobs = sorted((job["name"], job["quantity"], job["unit"]) for job in row["jobs"])
    assert jobs == [("Foto", 6, "buku"), ("Jilid", 2, "buku")]
    assert row["total_amount"] == 30_000 + 18_000 + 3_000 + 2_500
    assert (row["payment_method"], row["branch_name"]) == ("QRIS", "Rawamangun")
    assert [(event["status"], event["by"]) for event in row["events"]] == [("waiting", "Ayu")]


def test_a_sale_without_waiting_jobs_has_no_queue(shop):
    response = shop.client.post("/transactions/", json={**shop.body((("FC", 5),), queued=()), "queue": None})
    assert response.status_code == 201, response.text
    assert response.json()["queue"] is None
    assert shop.db.query(QueueOrder).count() == 0


def test_numbers_restart_every_day_in_every_branch(shop):
    assert [shop.order()["code"], shop.order()["code"]] == ["A-001", "A-002"]
    shop.login("budi")
    assert shop.order()["code"] == "A-001"
    shop.login("ayu").now = NOW + timedelta(days=1)
    assert shop.order()["code"] == "A-001"


def test_the_cashier_can_change_the_promise(shop):
    ticket = shop.order(queue={"customer_name": "Rina", "due_at": "2026-12-24T10:00:00+07:00"})
    assert _wib(ticket["due_at"]) == datetime(2026, 12, 24, 10, tzinfo=WIB)
    past = shop.post(queue={"customer_name": "Rina", "due_at": "2026-12-23T14:00:00+07:00"})
    assert (past.status_code, _code(past)) == (400, "ANTRIAN_TIDAK_VALID")
    assert shop.db.query(Transaction).count() == 1


def test_a_service_that_normally_does_not_wait_gets_half_an_hour(shop):
    ticket = shop.order((("FC", 5),), queued=("FC",))
    assert _wib(ticket["due_at"]) == NOW + timedelta(minutes=30)


@pytest.mark.parametrize("sent, stored", [
    ("0812-3456-7890", "6281234567890"), ("+62 812 3456 7890", "6281234567890"), ("", None), (None, None),
])
def test_the_phone_number_is_optional_and_stored_one_way(shop, sent, stored):
    shop.order(queue={"customer_name": " Rina ", "customer_phone": sent})
    order = shop.db.query(QueueOrder).one()
    assert (order.customer_name, order.customer_phone) == ("Rina", stored)


@pytest.mark.parametrize("queue", [
    {"customer_name": "  "}, {"customer_name": "Rina", "customer_phone": "123"},
    {"customer_name": "Rina", "customer_phone": "0215551234"},
])
def test_incomplete_queue_data_is_refused(shop, queue):
    assert shop.post(queue=queue).status_code == 422
    assert shop.db.query(Transaction).count() == 0


def test_queue_data_and_queued_items_belong_together(shop):
    assert shop.client.post("/transactions/", json={**shop.body(), "queue": None}).status_code == 422
    assert shop.post(queued=()).status_code == 422
    goods = shop.post((("PEN", 1),), queued=("PEN",))
    assert (goods.status_code, _code(goods)) == (400, "ANTRIAN_TIDAK_VALID")


def test_the_same_sale_sent_twice_has_one_number(shop):
    first = shop.order(client_txn_id="jilid-1")
    assert shop.order(client_txn_id="jilid-1") == first
    assert shop.db.query(QueueOrder).count() == 1


# --- Papan ---


def test_the_board_shows_open_orders_of_any_day_and_what_was_taken_today(shop):
    old = shop.order()
    taken_before = shop.order()
    for current, status in (("waiting", "working"), ("working", "ready"), ("ready", "taken")):
        assert shop.move(taken_before["id"], current, status).status_code == 200
    shop.now = NOW + timedelta(days=1)
    today = shop.order()
    for current, status in (("waiting", "working"), ("working", "ready")):
        shop.now += timedelta(minutes=11)
        shop.move(today["id"], current, status)
    shop.move(today["id"], "ready", "taken")

    board = shop.board()

    assert {row["id"]: row["status"] for row in board["items"]} == {old["id"]: "waiting", today["id"]: "taken"}
    assert (board["today_count"], board["average_minutes"]) == (1, 22)


def test_staff_see_and_change_only_their_own_branch(shop):
    order = shop.order()
    shop.login("budi")
    assert shop.board()["items"] == []
    assert shop.client.get("/queue", params={"store_nbr": 1}).status_code == 403
    assert shop.move(order["id"], "waiting", "working").status_code == 404
    shop.login("gita")
    assert shop.move(order["id"], "waiting", "working").status_code == 200
    shop.login("pemilik")
    assert [row["id"] for row in shop.board()["items"]] == [order["id"]]
    assert shop.board(store_nbr=2)["items"] == []


# --- Status ---


def test_every_step_records_who_and_when(shop):
    order = shop.order()
    shop.now = NOW + timedelta(minutes=5)
    shop.login("gita")
    moved = shop.move(order["id"], "waiting", "working")
    assert moved.status_code == 200, moved.text
    shop.now = NOW + timedelta(minutes=40)
    body = shop.move(order["id"], "working", "ready").json()

    assert body["status"] == "ready"
    assert [(event["status"], event["by"], _wib(event["at"])) for event in body["events"]] == [
        ("waiting", "Ayu", NOW),
        ("working", "Gita", NOW + timedelta(minutes=5)),
        ("ready", "Gita", NOW + timedelta(minutes=40)),
    ]


def test_steps_go_one_at_a_time_and_can_be_undone(shop):
    order = shop.order()
    skipped = shop.move(order["id"], "waiting", "ready")
    assert (skipped.status_code, _code(skipped)) == (400, "LANGKAH_ANTRIAN_SALAH")
    shop.move(order["id"], "waiting", "working")
    assert shop.move(order["id"], "working", "waiting").json()["status"] == "waiting"


def test_a_stale_screen_cannot_move_the_order_twice(shop):
    order = shop.order()
    assert shop.move(order["id"], "waiting", "working").status_code == 200
    stale = shop.move(order["id"], "waiting", "working")
    assert (stale.status_code, _code(stale)) == (409, "ANTRIAN_SUDAH_BERUBAH")
    assert shop.move(uuid.uuid4(), "waiting", "working").status_code == 404


# --- Refund ---


def _refund(shop, ticket, quantities):
    shop.login("pemilik")
    detail = shop.client.get(f"/transactions/{ticket['transaction_id']}").json()
    lines = {item["sku"]: item for item in detail["items"]}
    response = shop.client.post(f"/transactions/{ticket['transaction_id']}/refunds", json={
        "items": [{"item_id": lines[sku]["id"], "quantity": quantity} for sku, quantity in quantities.items()],
        "reason": "changed_mind",
        "total_amount": sum(lines[sku]["unit_price_at_time"] * quantity for sku, quantity in quantities.items()),
    })
    assert response.status_code == 201, response.text


def test_refunding_every_job_cancels_the_order(shop):
    ticket = shop.order((("JILID", 2), ("FOTO", 1), ("PEN", 1)))
    _refund(shop, ticket, {"JILID": 2})
    row = shop.board()["items"][0]
    assert (row["status"], [(job["name"], job["quantity"]) for job in row["jobs"]]) == ("waiting", [("Foto", 1)])

    _refund(shop, ticket, {"FOTO": 1})

    assert shop.board()["items"] == []
    order = shop.db.query(QueueOrder).one()
    shop.db.refresh(order)
    assert order.status == "cancelled"
    assert _code(shop.move(ticket["id"], "cancelled", "waiting")) == "LANGKAH_ANTRIAN_SALAH"


def test_the_history_shows_the_number(shop):
    shop.order()
    shop.client.post("/transactions/", json={**shop.body((("PEN", 1),), queued=()), "queue": None})
    rows = shop.client.get("/transactions/history", params={"date": "2026-12-23"}).json()["items"]
    assert sorted(row["queue_code"] or "-" for row in rows) == ["-", "A-001"]


# --- Nomor HP (T4-09) ---


def test_phone_numbers_are_deleted_after_30_days(shop):
    for days, name in ((31, "Lama"), (30, "Batas"), (0, "Baru")):
        shop.now = NOW - timedelta(days=days)
        shop.order(queue={"customer_name": name, "customer_phone": "081234567890"})
    shop.now = NOW

    assert forget_old_phones(shop.db) == 1
    assert forget_old_phones(shop.db) == 0

    shop.db.expire_all()
    phones = {order.customer_name: order.customer_phone for order in shop.db.query(QueueOrder)}
    assert phones == {"Lama": None, "Batas": "6281234567890", "Baru": "6281234567890"}


def test_the_sale_detail_carries_the_queue(shop):
    ticket = shop.order()
    detail = shop.client.get(f"/transactions/{ticket['transaction_id']}").json()
    assert (detail["queue"]["code"], detail["queue"]["status"]) == ("A-001", "waiting")
