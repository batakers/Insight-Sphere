"""Isi dan jumlah WhatsApp otomatis dari satu-satunya nomor toko (SPEC 4.8, T13-08)."""
import pytest

from domains.queue import messages
from domains.queue.models import CREATED, FAILED, MANUAL, NOTED, PENDING, READY, SENT, QueueMessage
from tests.domains.test_queue_messages import NOW, db_session, shop  # noqa: F401  (fixture)

STAFF_TEXT = "Halo Kak, pesanan"


@pytest.fixture(autouse=True)
def _fresh_rate_limit():
    from core.rate_limit import limiter

    limiter.reset()
    yield
    limiter.reset()


def _rows(shop):  # noqa: F811
    shop.db.expire_all()
    return shop.db.query(QueueMessage).order_by(QueueMessage.created_at).all()


def _mark_manual(shop, order, kind=CREATED):  # noqa: F811
    return shop.client.post(f"/queue/{order['id']}/messages/{kind}/manual")


# --- Nama di dalam pesan ---


@pytest.mark.parametrize("name", [
    "Transfer ke 081234567890",
    "BCA 12 34 56 78",
    "Hubungi \uff10\uff18\uff11\uff12\uff13\uff14",  # angka lebar
    "WA \u0660\u0668\u0661\u0662\u0663",  # angka Arab
    "\U0001f389\U0001f389",
    "...",
])
def test_a_name_that_is_not_a_name_is_left_out(name):
    assert messages.message_name(name) is None


@pytest.mark.parametrize("name,shown", [
    ("evil\u3002example\u3002com", "evil example com"),
    ("evil\u2024example", "evil. example"),
    ("evil\u200b.example", "evil. example"),
    ("Rina $$ *menang* _hadiah_", "Rina menang hadiah"),
    ("Siti Nur\u2019aini, S.Pd", "Siti Nur\u2019aini, S. Pd"),
    ("Bu Ani (kelas 5B)", "Bu Ani (kelas 5B)"),
])
def test_only_letters_and_name_marks_reach_the_message(name, shown):
    assert messages.message_name(name) == shown


def test_the_greeting_works_without_a_name(shop):  # noqa: F811
    shop.order()
    order = messages.repository.load(shop.db, _rows(shop)[0].order_id)
    order.customer_name = "Transfer 081234567890"
    shop.db.commit()

    shop.tick()

    ((_, text),) = shop.outbox
    assert text.startswith(STAFF_TEXT)
    assert "0812" not in text


# --- Batas harian ---


def test_a_sent_message_stays_sent(shop):  # noqa: F811
    order = shop.order()
    shop.tick()

    assert _mark_manual(shop, order).status_code == 200

    (row,) = _rows(shop)
    assert (row.status, row.user_id) == (SENT, None)


def test_marking_messages_as_manual_gives_no_new_room(shop, monkeypatch):  # noqa: F811
    monkeypatch.setattr(messages, "MAX_PER_PHONE", 2)
    shop.answer = messages.fonnte.Result(ok=False, reason="ditolak")  # Fonnte tetap dipanggil
    for order in (shop.order(), shop.order()):
        shop.tick()
        assert _mark_manual(shop, order).status_code == 200
    assert [row.status for row in _rows(shop)] == [MANUAL, MANUAL]

    shop.order()

    assert _rows(shop)[-1].status == NOTED
    assert len(shop.outbox) == 2


def test_a_message_that_never_left_does_not_count(shop, monkeypatch):  # noqa: F811
    monkeypatch.setattr(messages, "MAX_PER_PHONE", 1)
    order = shop.order()
    assert _mark_manual(shop, order).status_code == 200  # dikirim sendiri sebelum pekerjaan berkalanya jalan
    shop.order()
    assert [row.status for row in _rows(shop)] == [MANUAL, PENDING]

    shop.tick(seconds=(messages.MAX_AGE_MINUTES + 1) * 60)  # kedaluwarsa, tidak pernah sampai ke Fonnte
    assert (_rows(shop)[-1].status, shop.outbox) == (FAILED, [])
    shop.order()
    assert _rows(shop)[-1].status == PENDING


def test_a_message_from_just_before_midnight_counts_on_the_day_it_is_sent(shop, monkeypatch):  # noqa: F811
    monkeypatch.setattr(messages, "MAX_PER_PHONE", 1)
    shop.now = NOW.replace(hour=23, minute=59, second=55)
    shop.order()
    shop.now = shop.now.replace(second=59)
    shop.tick(seconds=2)  # lewat tengah malam, pesannya masih menunggu
    shop.order()
    assert [row.status for row in _rows(shop)] == [PENDING, NOTED]

    shop.tick()
    shop.order()
    assert [row.status for row in _rows(shop)] == [SENT, NOTED, NOTED]


def test_ready_messages_share_the_same_limit(shop, monkeypatch):  # noqa: F811
    monkeypatch.setattr(messages, "MAX_PER_PHONE", 1)
    order = shop.order()
    shop.tick()
    shop.move(order, "waiting", "working", "ready")
    assert [(row.kind, row.status) for row in _rows(shop)] == [(CREATED, SENT), (READY, NOTED)]
