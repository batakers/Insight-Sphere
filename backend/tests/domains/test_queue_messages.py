"""WhatsApp antrian lewat Fonnte (SPEC 4.8, T4-04): dua pesan per pesanan, dicatat, dan bisa manual."""
import json
import urllib.error
from datetime import datetime, timedelta

import pytest

from core import clock, fonnte
from core.clock import WIB
from core.config import settings
from domains.inventory.models import Product
from domains.queue import messages
from domains.queue.models import QueueMessage
from domains.settings import repository as settings_repo
from tests.factories import add_branch, add_open_shift, committing_session

NOW = datetime(2026, 12, 23, 14, 30, tzinfo=WIB)
PHONE = "6281234567890"


@pytest.fixture
def db_session():
    with committing_session() as session:
        yield session


@pytest.fixture
def shop(client, db_session, login_as, monkeypatch):
    login_as("owner")
    add_branch(db_session, 1, name="Rawamangun")
    db_session.add(Product(sku="JILID", name="Jilid spiral", category="Jilid", family="LAYANAN", unit="buku",
                           base_price=15_000, is_service=True, needs_waiting=True, work_minutes=60))
    db_session.commit()
    add_open_shift(db_session, "owner_None_reader", 1)
    shop = Shop(client, db_session)
    monkeypatch.setattr(clock, "now_wib", lambda: shop.now)
    monkeypatch.setattr("domains.sales.service.now_wib", lambda: shop.now)
    monkeypatch.setattr(settings, "FONNTE_TOKEN", "token-uji")
    monkeypatch.setattr(fonnte, "send", shop.fonnte)
    client.put("/settings", json={"store_name": "Toko Contoh", "receipt_name": "", "receipt_thanks": "",
                                  "receipt_show_cashier": True, "receipt_auto_print": False})
    return shop


class Shop:
    def __init__(self, client, db):
        self.client, self.db, self.now = client, db, NOW
        self.outbox, self.answer = [], fonnte.Result(ok=True)

    def fonnte(self, phone, text):
        self.outbox.append((phone, text))
        return self.answer

    def order(self, phone=PHONE):
        product_id = str(self.db.query(Product.id).scalar())
        response = self.client.post("/transactions/", json={
            "store_nbr": 1, "payment_method": "QRIS", "queue": {"customer_name": "Rina", "customer_phone": phone},
            "items": [{"product_id": product_id, "quantity": 1, "unit_price_at_time": 1, "version_at_transaction": 0,
                       "queued": True}],
        })
        assert response.status_code == 201, response.text
        return response.json()["queue"]

    def tick(self, seconds=messages.SEND_DELAY_SECONDS):
        self.now += timedelta(seconds=seconds)
        return messages.send_pending(self.db)

    def move(self, order, *steps):
        for current, status in zip(steps, steps[1:]):
            response = self.client.post(f"/queue/{order['id']}/status", json={"current": current, "status": status})
            assert response.status_code == 200, response.text
        return response.json()

    def row(self):
        return self.client.get("/queue").json()["items"][0]

    def statuses(self):
        return {message["kind"]: message["status"] for message in self.row()["messages"]}


def test_two_messages_per_order(shop):
    order = shop.order()
    assert (shop.statuses(), shop.outbox) == ({"created": "pending"}, [])

    assert shop.tick() == 1
    shop.move(order, "waiting", "working", "ready")
    assert shop.tick() == 1

    assert shop.outbox == [
        (PHONE, "Halo Kak Rina, pesanan A-001 di Toko Contoh Rawamangun sudah kami terima. "
                "Perkiraan selesai pukul 15.30. Kami kabari lagi kalau sudah siap."),
        (PHONE, "Halo Kak Rina, pesanan A-001 sudah selesai dan siap diambil di Toko Contoh Rawamangun."),
    ]
    assert shop.statuses() == {"created": "sent", "ready": "sent"}
    assert shop.tick() == 0


def test_the_promise_on_another_day_names_the_day(shop):
    shop.now = datetime(2026, 12, 23, 23, 30, tzinfo=WIB)
    shop.order()
    shop.tick()
    assert "Perkiraan selesai 24 Desember pukul 00.30." in shop.outbox[0][1]


def test_an_order_without_a_number_gets_no_message(shop):
    shop.order(phone=None)
    assert (shop.tick(), shop.row()["messages"], shop.row()["manual_message"]) == (0, [], None)


def test_a_mistaken_tap_can_be_undone_before_it_is_sent(shop):
    order = shop.order()
    shop.tick()
    shop.move(order, "waiting", "working", "ready")
    assert shop.tick(messages.SEND_DELAY_SECONDS - 5) == 0
    shop.move(order, "ready", "working")
    assert (shop.tick(), len(shop.outbox)) == (0, 1)


def test_going_back_and_forth_does_not_send_again(shop):
    order = shop.order()
    shop.move(order, "waiting", "working", "ready")
    shop.tick()
    shop.move(order, "ready", "working", "ready")
    assert (shop.tick(), len(shop.outbox)) == (0, 2)


def test_a_failure_is_noted_and_not_repeated(shop):
    shop.answer = fonnte.Result(ok=False, reason="token invalid")
    shop.order()
    assert (shop.tick(), shop.tick()) == (1, 0)
    assert shop.row()["messages"][0]["status"] == "failed"
    assert shop.db.query(QueueMessage).one().reason == "token invalid"


def test_a_message_that_waited_too_long_is_not_sent(shop):
    shop.order()
    shop.tick(messages.MAX_AGE_MINUTES * 60 + 1)
    assert (shop.outbox, shop.statuses()) == ([], {"created": "failed"})


def test_a_refunded_order_is_not_announced(shop):
    order = shop.order()
    detail = shop.client.get(f"/transactions/{order['transaction_id']}").json()
    refund = shop.client.post(f"/transactions/{order['transaction_id']}/refunds", json={
        "items": [{"item_id": detail["items"][0]["id"], "quantity": 1}],
        "reason": "changed_mind", "total_amount": 15_000,
    })
    assert refund.status_code == 201, refund.text
    assert (shop.tick(), shop.outbox) == (0, [])


def test_without_a_token_messages_are_only_noted_and_sent_by_hand(shop, monkeypatch):
    monkeypatch.setattr(settings, "FONNTE_TOKEN", "")
    order = shop.order()
    assert (shop.tick(), shop.statuses()) == (0, {"created": "noted"})
    manual = shop.row()["manual_message"]
    assert (manual["kind"], manual["text"][:28]) == ("created", "Halo Kak Rina, pesanan A-001")

    done = shop.client.post(f"/queue/{order['id']}/messages/created/manual")

    assert done.status_code == 200, done.text
    assert done.json()["messages"][0]["status"] == "manual"
    assert shop.db.query(QueueMessage).one().user_id is not None
    ready = shop.move(order, "waiting", "working", "ready")
    assert ready["manual_message"]["kind"] == "ready"


def test_a_demo_database_never_sends_by_itself(shop):
    """Pengunjung bisa mengubah nama toko dan menggeser pesanan milik siapa pun, termasuk yang diisi admin asli."""
    waiting = shop.order()  # masih menunggu saat databasenya ditandai demo
    assert shop.statuses() == {"created": "pending"}
    settings_repo.find(shop.db).is_demo = True
    shop.db.commit()

    assert shop.tick() == 0
    shop.move(waiting, "waiting", "working", "ready")
    second = shop.order()
    shop.move(second, "waiting", "working", "ready")
    assert shop.tick() == 0

    assert shop.outbox == []
    noted = {(row.order_id.hex, row.kind): row.status for row in shop.db.query(QueueMessage)}
    assert noted[second["id"].replace("-", ""), "ready"] == "noted"
    state = shop.client.get("/queue/whatsapp").json()
    assert (state["enabled"], state["demo"]) == (False, True)


def test_staff_of_another_branch_cannot_mark_it(shop, login_as):
    order = shop.order()
    login_as("cashier", 2)
    assert shop.client.post(f"/queue/{order['id']}/messages/created/manual").status_code == 404


def test_the_settings_page_tells_the_state_but_never_the_token(shop, login_as):
    shop.answer = fonnte.Result(ok=False, reason="target invalid")
    shop.order()
    shop.tick()
    response = shop.client.get("/queue/whatsapp")
    assert response.json() == {
        "enabled": True, "demo": False, "sent": 0, "failed": 1, "last_failure": "target invalid",
        "examples": [
            "Halo Kak Rina, pesanan A-012 di Toko Contoh sudah kami terima. "
            "Perkiraan selesai pukul 15.30. Kami kabari lagi kalau sudah siap.",
            "Halo Kak Rina, pesanan A-012 sudah selesai dan siap diambil di Toko Contoh.",
        ],
    }
    assert "token-uji" not in response.text
    login_as("cashier", 1)
    assert shop.client.get("/queue/whatsapp").status_code == 403


# --- Fonnte ---


class _Answer:
    def __init__(self, body):
        self.body = body

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False

    def read(self):
        return self.body.encode()


@pytest.mark.parametrize("answer, result", [
    (json.dumps({"status": True, "id": ["1"]}), fonnte.Result(ok=True)),
    (json.dumps({"status": False, "reason": "target invalid"}), fonnte.Result(ok=False, reason="target invalid")),
    (json.dumps({"Status": False, "reason": "token invalid"}), fonnte.Result(ok=False, reason="token invalid")),
    ("<html>", fonnte.Result(ok=False, reason="unexpected answer")),
    (urllib.error.URLError("dns"), fonnte.Result(ok=False, reason="unreachable")),
    (TimeoutError(), fonnte.Result(ok=False, reason="unreachable")),
])
def test_fonnte_answers(monkeypatch, answer, result):
    sent = {}

    def urlopen(request, timeout):
        sent.update(url=request.full_url, token=request.headers["Authorization"], body=request.data, timeout=timeout)
        if isinstance(answer, Exception):
            raise answer
        return _Answer(answer)

    monkeypatch.setattr(settings, "FONNTE_TOKEN", "token-uji")
    monkeypatch.setattr("urllib.request.urlopen", urlopen)

    assert fonnte.send(PHONE, "Halo Kak & kawan") == result
    assert (sent["url"], sent["token"]) == ("https://api.fonnte.com/send", "token-uji")
    assert sent["body"] == b"target=6281234567890&message=Halo+Kak+%26+kawan&countryCode=62"
