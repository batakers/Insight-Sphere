"""Antrian pekerjaan (SPEC 4.8). Dibuat bersama penjualannya, lalu maju satu langkah demi satu langkah."""
from dataclasses import dataclass
from datetime import datetime, time, timedelta, timezone
from typing import Iterable, Optional
from uuid import UUID

from sqlalchemy.orm import Session

from core import clock
from domains.identity.constants import ADMIN_OWNER_ROLES
from domains.identity.models import User
from domains.identity.names import viewer_is_demo
from domains.queue import messages, repository
from domains.queue.exceptions import QueueChangedError, QueueInvalidError, QueueNotFoundError, QueueStepError
from domains.queue.models import CANCELLED, CREATED, READY, STEPS, TAKEN, QueueOrder
from domains.queue.schemas import QueueBoardResponse, QueueMove, QueueOrderResponse, QueueRequest
from domains.sales.models import Transaction, TransactionItem
from domains.settings import service as settings_service

DEFAULT_WORK_MINUTES = 30  # layanan yang biasanya tidak ditunggu
MAX_DAYS_AHEAD = 60
PHONE_DAYS = 30
MAX_MOVES = 50  # setelah ini statusnya hanya bisa maju, jadi riwayat satu pesanan tidak tumbuh terus


@dataclass(frozen=True)
class QueuePlan:
    """Antrian yang akan dibuat bersama penjualan; `product_ids` baris yang dikerjakan."""

    request: QueueRequest
    product_ids: frozenset[UUID]
    entered_at: datetime
    due_at: datetime


def _utc(value: datetime) -> datetime:
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)


def plan(
    request: Optional[QueueRequest], queued: dict[UUID, Optional[int]], service_ids: set[UUID], sold_at: datetime
) -> Optional[QueuePlan]:
    """`queued`: barang yang ditunggu dan lama kerjanya. None kalau tidak ada yang ditunggu."""
    if request is None:
        return None
    if not set(queued) <= service_ids:
        raise QueueInvalidError("Only services can wait in the queue.")
    minutes = max(value or DEFAULT_WORK_MINUTES for value in queued.values())
    due_at = request.due_at or sold_at + timedelta(minutes=minutes)
    if not sold_at <= due_at <= sold_at + timedelta(days=MAX_DAYS_AHEAD):
        raise QueueInvalidError("The promised time is not possible.")
    return QueuePlan(request, frozenset(queued), entered_at=_utc(sold_at), due_at=_utc(due_at))


def open_order(db: Session, sale: Transaction, items: Iterable[TransactionItem], queue: QueuePlan) -> None:
    """Dipanggil di dalam penyimpanan penjualan; yang memanggil yang menyimpan."""
    order = repository.add_order(
        db,
        [item for item in items if item.product_id in queue.product_ids],
        at=queue.entered_at,
        user_id=sale.cashier_id,
        transaction_id=sale.id,
        store_nbr=sale.store_nbr,
        day=sale.date,
        number=repository.next_number(db, sale.store_nbr, sale.date),
        customer_name=queue.request.customer_name,
        # Akun demo dipakai bersama, jadi nomor yang diketik pengunjung tidak disimpan (SPEC 4.14).
        customer_phone=None if viewer_is_demo(db) else queue.request.customer_phone,
        due_at=queue.due_at,
    )
    messages.note(db, order, CREATED)


def _response(order: QueueOrder, store_name: str, viewer: User) -> QueueOrderResponse:
    """Penjualan orang lain hanya dibuka dengan nomor di struknya (SPEC 4.4), jadi nomornya tidak ikut."""
    sale = ("transaction_id", "total_amount", "payment_method")
    sees_sale = viewer.role in ADMIN_OWNER_ROLES or order.transaction.cashier_id == viewer.id
    return QueueOrderResponse(
        **{name: getattr(order, name) for name in (
            "id", "code", "status", "customer_name", "shown_phone", "due_at", "events",
            "messages", "store_nbr", "branch_name", *(sale if sees_sale else ()),
        )},
        day=order.day.isoformat(),
        jobs=[job for job in order.jobs if job.quantity > 0],
        manual_message=messages.manual_message(order, store_name),
    )


def get_board(db: Session, store_nbr: Optional[int], viewer: User) -> QueueBoardResponse:
    today = clock.today_wib()
    start_of_day = _utc(datetime.combine(today, time.min, clock.WIB))
    times = repository.list_day_times(db, store_nbr, today)
    finished = [(_utc(end) - _utc(start)).total_seconds() / 60 for start, end in times if end is not None]
    store_name = settings_service.get_store_name(db)
    orders, hidden = repository.list_board(db, store_nbr, start_of_day)
    return QueueBoardResponse(
        items=[_response(order, store_name, viewer) for order in orders],
        hidden_count=hidden,
        today_count=len(times),
        average_minutes=round(sum(finished) / len(finished)) if finished else None,
    )


def move(
    db: Session, order_id: UUID, request: QueueMove, *, user: User, store_nbr: Optional[int]
) -> QueueOrderResponse:
    """Maju atau mundur satu langkah. `store_nbr`: cabang pengguna; None untuk admin dan pemilik."""
    try:
        order = repository.find_for_update(db, order_id)
        if order is None or (store_nbr is not None and order.store_nbr != store_nbr):
            raise QueueNotFoundError("Queue order not found.")
        if CANCELLED in (request.current, request.status) or abs(
            STEPS.index(request.status) - STEPS.index(request.current)
        ) != 1:
            raise QueueStepError("The status moves one step at a time.")
        if order.status != request.current:
            raise QueueChangedError("Someone else already changed this order.", status=order.status)
        goes_back = STEPS.index(request.status) < STEPS.index(request.current)
        if goes_back and repository.count_events(db, order_id) >= MAX_MOVES:
            raise QueueStepError("This order changed too many times; it can only move forward now.")
        order.status = request.status
        repository.add_event(db, order, at=_utc(clock.now_wib()), user_id=user.id)
        if request.status == READY and request.current != TAKEN:
            messages.note(db, order, READY)
        elif request.current == READY and request.status != TAKEN:
            messages.forget_pending(db, order, READY)
        db.commit()
    except Exception:
        db.rollback()
        raise
    return get_order(db, order_id, user)


def get_order(db: Session, order_id: UUID, viewer: User) -> QueueOrderResponse:
    return _response(repository.load(db, order_id), settings_service.get_store_name(db), viewer)


def forget_old_phones(db: Session) -> int:
    """Hapus nomor HP pelanggan yang lebih dari 30 hari (SPEC 4.8). Nama dan pekerjaannya tetap."""
    cleared = repository.clear_phones_before(db, clock.today_wib() - timedelta(days=PHONE_DAYS))
    db.commit()
    return cleared


def cancel_if_refunded(db: Session, sale: Transaction, *, user_id: UUID) -> None:
    """Batalkan antriannya kalau semua pekerjaannya sudah di-refund. Yang memanggil yang menyimpan."""
    order = repository.find_by_transaction_for_update(db, sale.id)
    if order is None or order.status in (TAKEN, CANCELLED):
        return
    db.flush()
    db.expire_all()
    if all(job.quantity == 0 for job in order.jobs):
        order.status = CANCELLED
        messages.forget_pending(db, order)
        repository.add_event(db, order, at=_utc(clock.now_wib()), user_id=user_id)
