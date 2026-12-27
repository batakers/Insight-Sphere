"""
Finance Repository — Data Access Layer.
Hanya query database. Tidak ada hitungan bisnis di sini.
"""
from datetime import datetime
from typing import Iterable, Optional
from uuid import UUID

from sqlalchemy import exists, func, or_
from sqlalchemy.orm import Session, joinedload

from domains.branches.models import Branch
from domains.finance.models import CashSession, PettyCashTransaction
from domains.identity.models import User
from domains.sales.models import Refund, Transaction
from domains.observability.models import AuditEvent


# Laci yang uangnya belum boleh dilihat kasir dan manajer stok (SPEC 4.3).
UNCOUNTED = (CashSession.status == "open", CashSession.counted_at.is_(None))
# Penjualan yang bisa membuka isi laci itu: uangnya ada di sana, atau di-refund sejak lacinya dibuka.
# Refund QRIS ikut, supaya refund yang disembunyikan tidak selalu berarti tunai.
SALE_UNCOUNTED = or_(
    exists().where(CashSession.id == Transaction.cash_session_id, *UNCOUNTED).correlate(Transaction),
    exists().where(
        Refund.transaction_id == Transaction.id,
        Refund.store_nbr == CashSession.store_nbr,
        Refund.created_at >= CashSession.start_time,
        *UNCOUNTED,
    ).correlate(Transaction),
)


def lock_user(db: Session, user_id: UUID) -> None:
    """Kunci baris pengguna, supaya dua permintaan buka shift orang yang sama berjalan bergantian."""
    db.query(User.id).filter(User.id == user_id).with_for_update(key_share=True).first()


def get_open_session_by_cashier(db: Session, cashier_id: UUID) -> Optional[CashSession]:
    return _with_names(db).filter(CashSession.cashier_id == cashier_id, CashSession.status == "open").first()


def get_uncounted_session_by_cashier(db: Session, cashier_id: UUID) -> Optional[CashSession]:
    """Shift terbuka milik orang ini yang lacinya belum dihitung sejak uangnya terakhir berubah."""
    return db.query(CashSession).filter(CashSession.cashier_id == cashier_id, *UNCOUNTED).first()


def has_uncounted_session(db: Session, store_nbr: Optional[int], until: Optional[datetime]) -> bool:
    query = db.query(CashSession.id).filter(*UNCOUNTED)
    if store_nbr is not None:
        query = query.filter(CashSession.store_nbr == store_nbr)
    if until is not None:
        query = query.filter(CashSession.start_time < until)
    return query.first() is not None


def uncounted_sale_ids(db: Session, sale_ids: Iterable[UUID]) -> set[UUID]:
    """Dari penjualan ini, yang nomornya belum boleh dilihat (`SALE_UNCOUNTED`)."""
    return {id for (id,) in db.query(Transaction.id).filter(Transaction.id.in_(sale_ids), SALE_UNCOUNTED)}


def lock_open_session_by_cashier(db: Session, cashier_id: UUID) -> Optional[CashSession]:
    """Shift terbuka milik kasir, dikunci sampai commit: penjualan dan tutup shift berjalan bergantian."""
    return (
        db.query(CashSession)
        .filter(CashSession.cashier_id == cashier_id, CashSession.status == "open")
        .populate_existing()
        .with_for_update()
        .first()
    )


def lock_session(db: Session, session_id: UUID) -> Optional[CashSession]:
    return (
        db.query(CashSession).filter(CashSession.id == session_id).populate_existing().with_for_update().first()
    )


def get_cash_session_by_id(db: Session, session_id: UUID) -> Optional[CashSession]:
    return _with_names(db).filter(CashSession.id == session_id).first()


def _with_names(db: Session):
    return db.query(CashSession).options(
        joinedload(CashSession.cashier), joinedload(CashSession.checker), joinedload(CashSession.branch)
    )


def get_branch(db: Session, store_nbr: int) -> Branch | None:
    return db.query(Branch).filter(Branch.store_nbr == store_nbr).first()


def create_session(db: Session, cashier_id, store_nbr, opening_balance) -> CashSession:
    """Buat sesi kasir baru di cabang `store_nbr`."""
    db_session = CashSession(
        cashier_id=cashier_id,
        store_nbr=store_nbr,
        opening_balance=opening_balance
    )
    db.add(db_session)
    return db_session


def list_cash_sessions(
    db: Session,
    *,
    limit: int,
    offset: int,
    store_nbr: Optional[int] = None,
    cashier_id: Optional[UUID] = None,
    status: Optional[str] = None,
    ran_between: Optional[tuple[datetime, datetime]] = None,
) -> tuple[list[CashSession], int]:
    """Shift terbaru dulu. `ran_between`: shift yang berjalan di rentang itu, termasuk yang belum ditutup."""
    filters = []
    if store_nbr is not None:
        filters.append(CashSession.store_nbr == store_nbr)
    if cashier_id is not None:
        filters.append(CashSession.cashier_id == cashier_id)
    if status is not None:
        filters.append(CashSession.status == status)
    if ran_between is not None:
        start, end = ran_between
        filters += [CashSession.start_time < end, or_(CashSession.end_time.is_(None), CashSession.end_time >= start)]
    total = db.query(func.count(CashSession.id)).filter(*filters).scalar()
    items = (
        _with_names(db).filter(*filters)
        .order_by(CashSession.start_time.desc(), CashSession.id)
        .offset(offset).limit(limit).all()
    )
    return items, total


def sum_sales_by_method(db: Session, session_ids: Iterable[UUID]) -> dict[tuple[UUID, str], float]:
    """Total yang dibayar per shift dan metode bayar."""
    rows = (
        db.query(Transaction.cash_session_id, Transaction.payment_method, func.sum(Transaction.total_amount))
        .filter(Transaction.cash_session_id.in_(list(session_ids)))
        .group_by(Transaction.cash_session_id, Transaction.payment_method)
    )
    return {(session_id, method): float(total or 0) for session_id, method, total in rows}


def sum_refunds(db: Session, session_ids: Iterable[UUID]) -> dict[UUID, float]:
    """Uang refund yang diambil dari laci tiap shift."""
    rows = (
        db.query(Refund.cash_session_id, func.sum(Refund.total_amount))
        .filter(Refund.cash_session_id.in_(list(session_ids)))
        .group_by(Refund.cash_session_id)
    )
    return {session_id: float(total or 0) for session_id, total in rows}


def sum_petty_by_type(db: Session, session_ids: Iterable[UUID]) -> dict[tuple[UUID, str], float]:
    rows = (
        db.query(PettyCashTransaction.cash_session_id, PettyCashTransaction.type, func.sum(PettyCashTransaction.amount))
        .filter(PettyCashTransaction.cash_session_id.in_(list(session_ids)))
        .group_by(PettyCashTransaction.cash_session_id, PettyCashTransaction.type)
    )
    return {(session_id, kind): float(total or 0) for session_id, kind, total in rows}


def _petty_with_names(db: Session):
    return db.query(PettyCashTransaction).options(
        joinedload(PettyCashTransaction.recorder),
        joinedload(PettyCashTransaction.cash_session).joinedload(CashSession.branch),
    )


def get_petty_cash(db: Session, record_id: UUID) -> Optional[PettyCashTransaction]:
    return _petty_with_names(db).filter(PettyCashTransaction.id == record_id).first()


def create_petty_cash(db: Session, **values) -> PettyCashTransaction:
    record = PettyCashTransaction(**values)
    db.add(record)
    return record


def list_petty_cash(
    db: Session,
    *,
    limit: int,
    offset: int,
    store_nbr: Optional[int] = None,
    cashier_id: Optional[UUID] = None,
    session_id: Optional[UUID] = None,
    created_between: Optional[tuple[datetime, datetime]] = None,
) -> tuple[list[PettyCashTransaction], int]:
    """Catatan kas kecil, terbaru dulu. `cashier_id` adalah pemilik shift-nya."""
    filters = []
    if store_nbr is not None:
        filters.append(CashSession.store_nbr == store_nbr)
    if cashier_id is not None:
        filters.append(CashSession.cashier_id == cashier_id)
    if session_id is not None:
        filters.append(PettyCashTransaction.cash_session_id == session_id)
    if created_between is not None:
        start, end = created_between
        filters += [PettyCashTransaction.created_at >= start, PettyCashTransaction.created_at < end]
    total = (
        db.query(func.count(PettyCashTransaction.id))
        .join(CashSession, CashSession.id == PettyCashTransaction.cash_session_id)
        .filter(*filters).scalar()
    )
    items = (
        _petty_with_names(db)
        .join(CashSession, CashSession.id == PettyCashTransaction.cash_session_id)
        .filter(*filters)
        .order_by(PettyCashTransaction.created_at.desc(), PettyCashTransaction.id)
        .offset(offset).limit(limit).all()
    )
    return items, total


def create_audit_event(db: Session, store_nbr, event_type, event_data):
    """Catat audit event."""
    audit = AuditEvent(
        store_nbr=store_nbr,
        event_type=event_type,
        event_data=event_data
    )
    db.add(audit)
