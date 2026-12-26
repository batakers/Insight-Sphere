"""
WhatsApp antrian (SPEC 4.8): satu pesan saat pesanan dibuat dan satu saat selesai.

Pesannya dicatat bersama penjualan atau perubahan statusnya, lalu dikirim pekerjaan
berkala, jadi kasir tidak menunggu Fonnte. Setiap pesan dicoba satu kali: kalau gagal,
staf mengirimnya lewat tombol. Teks dan nomornya tidak disimpan di catatan pesan.
"""
import re
from datetime import datetime, time, timedelta, timezone
from typing import Optional
from uuid import UUID

from sqlalchemy.orm import Session

from core import clock, fonnte
from domains.identity.demo import is_demo_account
from domains.queue import repository
from domains.queue.exceptions import QueueNotFoundError
from domains.queue.models import (
    CREATED, FAILED, MANUAL, NOTED, PENDING, READY, SENT, TAKEN, WAITING, WORKING, QueueMessage, QueueOrder,
)
from domains.settings import service as settings_service

SEND_DELAY_SECONDS = 15  # waktu untuk membatalkan salah tekan
MAX_AGE_MINUTES = 60  # pesan yang tertahan lebih lama, misalnya karena server tertidur, tidak dikirim lagi
STATE_DAYS = 7
# Pesan otomatis per hari. Satu nomor WhatsApp dipakai semua cabang, dan bisa diblokir kalau terlalu banyak.
MAX_PER_CASHIER = 200
MAX_PER_PHONE = 6
MAX_NAME_LENGTH = 40

_MONTHS = (
    "Januari", "Februari", "Maret", "April", "Mei", "Juni",
    "Juli", "Agustus", "September", "Oktober", "November", "Desember",
)
_KIND_BY_STATUS = {WAITING: CREATED, WORKING: CREATED, READY: READY}


def _now() -> datetime:
    return clock.now_wib().astimezone(timezone.utc)


def _utc(value: datetime) -> datetime:
    """SQLite mengembalikan waktu tanpa zona; yang tersimpan selalu UTC."""
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value


def _due_text(due_at: datetime, entered_on) -> str:
    due = _utc(due_at).astimezone(clock.WIB)
    day = "" if due.date() == entered_on else f"{due.day} {_MONTHS[due.month - 1]} "
    return f"{day}pukul {due:%H.%M}"


def message_name(name: str) -> str:
    """Nama pelanggan di dalam pesan, tanpa apa pun yang dibaca WhatsApp sebagai tautan."""
    name = re.sub(r"[/\\:@]", " ", name[:MAX_NAME_LENGTH])
    return " ".join(re.sub(r"\.(?=\S)", ". ", name).split())


def _compose(kind: str, *, name: str, code: str, place: str, due: str) -> str:
    """Teks tetap untuk pelanggan, atas nama toko."""
    if kind == CREATED:
        return (
            f"Halo Kak {name}, pesanan {code} di {place} sudah kami terima. "
            f"Perkiraan selesai {due}. Kami kabari lagi kalau sudah siap."
        )
    return f"Halo Kak {name}, pesanan {code} sudah selesai dan siap diambil di {place}."


def text_for(order: QueueOrder, kind: str, store_name: str) -> str:
    return _compose(
        kind,
        name=message_name(order.customer_name),
        code=order.code,
        place=f"{store_name} {order.branch_name}".strip(),
        due=_due_text(order.due_at, order.day),
    )


def note(db: Session, order: QueueOrder, kind: str) -> None:
    """Catat pesan yang perlu dikirim, paling banyak satu per jenis. Yang memanggil yang menyimpan."""
    if order.customer_phone is None or repository.find_message(db, order.id, kind) is not None:
        return
    # Pesanan dari pengunjung demo tidak pernah dikirim dari nomor pemilik (SPEC 4.14).
    sends = (
        fonnte.is_enabled()
        and not is_demo_account(db, order.transaction.cashier.username)
        and not _too_many_today(db, order)
    )
    db.add(QueueMessage(order_id=order.id, kind=kind, status=PENDING if sends else NOTED, at=_now()))


def _too_many_today(db: Session, order: QueueOrder) -> bool:
    start_of_day = datetime.combine(clock.today_wib(), time.min, clock.WIB).astimezone(timezone.utc)
    count = repository.count_automatic_messages
    return (
        count(db, start_of_day, cashier_id=order.transaction.cashier_id) >= MAX_PER_CASHIER
        or count(db, start_of_day, phone=order.customer_phone) >= MAX_PER_PHONE
    )


def forget_pending(db: Session, order: QueueOrder, kind: Optional[str] = None) -> None:
    """Batalkan pesan yang belum terkirim: statusnya dimundurkan, atau pesanannya di-refund."""
    repository.delete_unsent_messages(db, order.id, kind)


def send_pending(db: Session) -> int:
    """Kirim pesan yang menunggu, satu per satu; berapa yang diproses. Aman walau dijalankan dua proses."""
    store_name = settings_service.get_store_name(db)
    processed = 0
    while (message := repository.next_pending(db, _now() - timedelta(seconds=SEND_DELAY_SECONDS))) is not None:
        order = message.order
        if order.customer_phone is None or _now() - _utc(message.at) > timedelta(minutes=MAX_AGE_MINUTES):
            result = fonnte.Result(ok=False, reason="expired")
        else:
            result = fonnte.send(order.customer_phone, text_for(order, message.kind, store_name))
        message.status, message.reason, message.at = (SENT if result.ok else FAILED), result.reason, _now()
        db.commit()
        processed += 1
    db.rollback()
    return processed


def manual_message(order: QueueOrder, store_name: str) -> Optional[dict]:
    """Teks untuk tombol kirim manual, sesuai status pesanannya sekarang."""
    kind = _KIND_BY_STATUS.get(order.status)
    if kind is None or order.customer_phone is None:
        return None
    return {"kind": kind, "text": text_for(order, kind, store_name)}


def mark_manual(db: Session, order_id: UUID, kind: str, *, user_id: UUID, store_nbr: Optional[int]) -> None:
    """Staf membuka WhatsApp dengan teksnya; pesan otomatisnya tidak dikirim lagi."""
    order = repository.find_for_update(db, order_id)
    if order is None or (store_nbr is not None and order.store_nbr != store_nbr) or order.status == TAKEN:
        db.rollback()
        raise QueueNotFoundError("Queue order not found.")
    message = repository.find_message(db, order_id, kind) or QueueMessage(order_id=order_id, kind=kind)
    message.status, message.reason, message.at, message.user_id = MANUAL, None, _now(), user_id
    db.add(message)
    db.commit()


def get_state(db: Session) -> dict:
    """Untuk Pengaturan: nyala atau tidak, hasil 7 hari terakhir, dan contoh teksnya. Tanpa token."""
    counts, last_failure = repository.message_counts(db, _now() - timedelta(days=STATE_DAYS))
    example = {
        "name": "Rina", "code": "A-012", "place": settings_service.get_store_name(db) or "toko", "due": "pukul 15.30",
    }
    return {
        "enabled": fonnte.is_enabled(),
        "sent": counts.get(SENT, 0),
        "failed": counts.get(FAILED, 0),
        "last_failure": last_failure,
        "examples": [_compose(kind, **example) for kind in (CREATED, READY)],
    }
