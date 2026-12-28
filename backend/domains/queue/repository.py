from datetime import date, datetime
from typing import Optional
from uuid import UUID

from sqlalchemy import and_, case, func, or_, select
from sqlalchemy.orm import Session, joinedload, selectinload

from core.database import advisory_xact_lock
from domains.branches.models import Branch
from domains.queue.models import (
    CANCELLED, FAILED, OPEN, PENDING, READY, SENT, TAKEN, WAITING, QueueEvent, QueueJob, QueueMessage, QueueOrder,
)
from domains.sales.models import Transaction, TransactionItem


MAX_PER_STATUS = 200  # pesanan per kolom di papan antrian
MAX_BOARD_JOBS = 2_000  # pekerjaan di seluruh papan; satu pesanan bisa berisi 200
_PHONE_LOCK_SPACE, _CASHIER_LOCK_SPACE = 7401, 7402  # lihat `advisory_xact_lock`

def next_number(db: Session, store_nbr: int, day: date) -> int:
    """
    Nomor berikutnya di cabang ini hari ini. Baris cabangnya dikunci sampai penjualannya
    tersimpan, jadi dua kasir tidak mendapat nomor yang sama. `key_share` supaya tidak
    menunggu penjualan lain yang baru menunjuk ke cabang ini.
    """
    db.query(Branch.id).filter(Branch.store_nbr == store_nbr).with_for_update(key_share=True).first()
    last = db.query(func.max(QueueOrder.number)).filter_by(store_nbr=store_nbr, day=day).scalar()
    return (last or 0) + 1


def add_order(
    db: Session, items: list[TransactionItem], *, at: datetime, user_id: Optional[UUID], **values
) -> QueueOrder:
    order = QueueOrder(status=WAITING, **values)
    db.add(order)
    db.flush()
    db.add_all(QueueJob(order_id=order.id, transaction_item_id=item.id) for item in items)
    add_event(db, order, at=at, user_id=user_id)
    return order


def add_event(db: Session, order: QueueOrder, *, at: datetime, user_id: Optional[UUID]) -> None:
    db.add(QueueEvent(order_id=order.id, status=order.status, at=at, user_id=user_id))


def _with_details(query):
    items = selectinload(QueueOrder.jobs).joinedload(QueueJob.item)
    return query.options(
        joinedload(QueueOrder.transaction),
        joinedload(QueueOrder.branch),
        items.joinedload(TransactionItem.product),
        items.selectinload(TransactionItem.refund_items),
        selectinload(QueueOrder.events).joinedload(QueueEvent.user),
        selectinload(QueueOrder.messages),
    )


def list_board(db: Session, store_nbr: Optional[int], start_of_day: datetime) -> tuple[list[QueueOrder], int]:
    """Yang masih terbuka dari hari apa pun, ditambah yang diambil sejak `start_of_day`; urut janji selesai.

    Tiap status paling banyak `MAX_PER_STATUS`, dan semuanya bersama-sama `MAX_BOARD_JOBS` pekerjaan, dengan
    janji terdekat dan yang belum diambil lebih dulu; angka kedua berapa yang tidak ikut.
    """
    taken_today = db.query(QueueEvent.order_id).filter(QueueEvent.status == TAKEN, QueueEvent.at >= start_of_day)
    by_promise = (QueueOrder.due_at, QueueOrder.number, QueueOrder.id)
    place = func.row_number().over(partition_by=QueueOrder.status, order_by=by_promise).label("place")
    jobs = select(func.count(QueueJob.id)).where(QueueJob.order_id == QueueOrder.id).scalar_subquery()
    taken = case((QueueOrder.status == TAKEN, 1), else_=0)
    query = db.query(
        QueueOrder.id, place, jobs.label("jobs"), taken.label("taken"), QueueOrder.due_at, QueueOrder.number
    ).filter(or_(
        QueueOrder.status.in_(OPEN), and_(QueueOrder.status == TAKEN, QueueOrder.id.in_(taken_today))
    ))
    if store_nbr is not None:
        query = query.filter(QueueOrder.store_nbr == store_nbr)
    places = query.subquery()
    jobs_so_far = func.sum(places.c.jobs).over(
        order_by=(places.c.taken, places.c.due_at, places.c.number, places.c.id)
    ).label("jobs_so_far")
    near = db.query(places.c.id, jobs_so_far).filter(places.c.place <= MAX_PER_STATUS).subquery()
    orders = (
        _with_details(db.query(QueueOrder).join(near, near.c.id == QueueOrder.id))
        .filter(near.c.jobs_so_far <= MAX_BOARD_JOBS)
        .order_by(*by_promise)
        .all()
    )
    return orders, db.query(func.count()).select_from(places).scalar() - len(orders)


def count_events(db: Session, order_id: UUID) -> int:
    return db.query(func.count(QueueEvent.id)).filter(QueueEvent.order_id == order_id).scalar()


def list_day_times(db: Session, store_nbr: Optional[int], day: date) -> list[tuple[datetime, Optional[datetime]]]:
    """Jam masuk dan jam selesai pertama untuk setiap nomor yang keluar pada `day`, tanpa yang batal."""
    def first(status: str):
        return (
            db.query(QueueEvent.order_id, func.min(QueueEvent.at).label("at"))
            .filter(QueueEvent.status == status).group_by(QueueEvent.order_id).subquery()
        )

    entered, ready = first(WAITING), first(READY)
    query = (
        db.query(entered.c.at, ready.c.at)
        .select_from(QueueOrder)
        .join(entered, entered.c.order_id == QueueOrder.id)
        .outerjoin(ready, ready.c.order_id == QueueOrder.id)
        .filter(QueueOrder.day == day, QueueOrder.status != CANCELLED)
    )
    if store_nbr is not None:
        query = query.filter(QueueOrder.store_nbr == store_nbr)
    return [(start, end) for start, end in query]


def find_for_update(db: Session, order_id: UUID) -> Optional[QueueOrder]:
    return db.query(QueueOrder).filter(QueueOrder.id == order_id).with_for_update().first()


def find_by_transaction_for_update(db: Session, transaction_id: UUID) -> Optional[QueueOrder]:
    return db.query(QueueOrder).filter(QueueOrder.transaction_id == transaction_id).with_for_update().first()


def find_message(db: Session, order_id: UUID, kind: str) -> Optional[QueueMessage]:
    db.flush()
    return db.query(QueueMessage).filter_by(order_id=order_id, kind=kind).first()


def lock_message_limits(db: Session, *, phone: str, cashier_id: UUID) -> None:
    """Hitung lalu catat bergantian per nomor dan per kasir, sampai commit. Urutannya selalu sama."""
    advisory_xact_lock(db, _PHONE_LOCK_SPACE, phone)
    advisory_xact_lock(db, _CASHIER_LOCK_SPACE, str(cashier_id))


def count_automatic_messages(
    db: Session, *, sent_since: datetime, waiting_since: datetime,
    cashier_id: Optional[UUID] = None, phone: Optional[str] = None,
) -> int:
    """Pesan yang sudah diserahkan ke Fonnte atau masih akan dikirim, untuk satu kasir atau satu nomor."""
    waiting = and_(QueueMessage.status == PENDING, QueueMessage.at >= waiting_since)
    query = (
        db.query(func.count(QueueMessage.id))
        .join(QueueOrder, QueueOrder.id == QueueMessage.order_id)
        .filter(or_(QueueMessage.sent_at >= sent_since, waiting))
    )
    if cashier_id is not None:
        query = query.join(Transaction, Transaction.id == QueueOrder.transaction_id).filter(
            Transaction.cashier_id == cashier_id
        )
    if phone is not None:
        query = query.filter(QueueOrder.customer_phone == phone)
    return query.scalar()


def delete_unsent_messages(db: Session, order_id: UUID, kind: Optional[str]) -> None:
    query = db.query(QueueMessage).filter_by(order_id=order_id, status=PENDING)
    (query.filter_by(kind=kind) if kind else query).delete(synchronize_session=False)


def next_pending(db: Session, before: datetime) -> Optional[QueueMessage]:
    """Pesan tertua yang dicatat sampai `before`, dikunci supaya proses lain tidak mengirimnya juga."""
    return (
        db.query(QueueMessage)
        .filter(QueueMessage.status == PENDING, QueueMessage.at <= before)
        .order_by(QueueMessage.at, QueueMessage.id)
        .with_for_update(skip_locked=True)
        .first()
    )


def message_counts(db: Session, since: datetime) -> tuple[dict[str, int], Optional[str]]:
    """Jumlah pesan otomatis per status sejak `since`, dan alasan gagal yang terakhir."""
    recent = db.query(QueueMessage).filter(QueueMessage.at >= since, QueueMessage.status.in_((SENT, FAILED)))
    counts = recent.with_entities(QueueMessage.status, func.count()).group_by(QueueMessage.status)
    last = recent.filter(QueueMessage.status == FAILED).order_by(QueueMessage.at.desc()).first()
    return {status: count for status, count in counts}, last.reason if last else None


def clear_phones_before(db: Session, day: date) -> int:
    """Kosongkan nomor HP antrian yang masuk sebelum `day`; berapa yang dihapus."""
    return (
        db.query(QueueOrder)
        .filter(QueueOrder.day < day, QueueOrder.customer_phone.is_not(None))
        .update({"customer_phone": None}, synchronize_session=False)
    )


def load(db: Session, order_id: UUID) -> QueueOrder:
    return _with_details(db.query(QueueOrder).filter(QueueOrder.id == order_id)).populate_existing().one()


