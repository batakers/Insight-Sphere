"""
Finance Service — aturan shift dan kas (SPEC 4.3).

Satu orang punya satu shift terbuka. Semua yang mengubah uang shift (penjualan, kas kecil,
hitungan, tutup) mengunci baris shift-nya dulu, jadi tidak ada yang masuk di tengah penutupan.
"""
from datetime import date, datetime, time, timedelta, timezone
from typing import Iterable, Optional
from uuid import UUID, uuid4

from fastapi import HTTPException
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from core import clock
from core.security import require_store_access, resolve_store_scope
from domains.finance import repository as finance_repo
from domains.finance.exceptions import (
    NoteRequiredError, PettyCashIdReusedError, ShiftAlreadyOpenError, ShiftBranchError, ShiftClosedError,
    ShiftNotCountedError, ShiftNotFoundError, ShiftStillOpenError,
)
from domains.finance.models import CashSession, PettyCashTransaction
from domains.finance.schemas import (
    CashSessionClose, CashSessionCount, CashSessionCreate, CashSessionResponse, PettyCashCreate, PettyCashResponse,
)
from domains.identity.constants import ADMIN_OWNER_ROLES, ROLE_CASHIER
from domains.identity.models import User
from domains.identity.names import shown_name


def calculate_expected_balance(
    opening: float, cash_sales: float, petty_income: float, petty_expense: float, cash_refunds: float
) -> float:
    """Uang yang seharusnya ada di laci."""
    return opening + cash_sales + petty_income - petty_expense - cash_refunds


def detect_fraud_type(difference: float) -> str:
    """Tentukan tipe audit event berdasarkan selisih uang."""
    if difference < 0:
        return "FRAUD_ALERT_CASH_SHORTAGE"
    elif difference > 0:
        return "CASH_OVERAGE"
    return "CASH_SESSION_CLOSED_NORMAL"



def _day_range(day: date) -> tuple[datetime, datetime]:
    """Awal hari WIB dan awal hari berikutnya, dalam UTC."""
    start = datetime.combine(day, time.min, clock.WIB).astimezone(timezone.utc)
    return start, start + timedelta(days=1)


# --- Hak akses ---


def require_session_access(cash_session: CashSession, user: User, payload: dict) -> None:
    """Admin/owner semua shift, manajer stok shift cabangnya, kasir hanya shift miliknya (403)."""
    require_store_access(cash_session.store_nbr, payload)
    if payload.get("role") == ROLE_CASHIER and cash_session.cashier_id != user.id:
        raise HTTPException(status_code=403, detail="Akses Ditolak. Anda hanya bisa membuka shift Anda sendiri.")


def require_drawer_access(cash_session: CashSession, user: User, payload: dict) -> None:
    """Menghitung, menutup, dan mencatat kas kecil: hanya orang yang bershift, admin, dan pemilik (403)."""
    require_session_access(cash_session, user, payload)
    if payload.get("role") not in ADMIN_OWNER_ROLES and cash_session.cashier_id != user.id:
        raise HTTPException(status_code=403, detail="Akses Ditolak. Laci ini hanya dihitung oleh kasirnya.")


def split_is_hidden(db: Session, payload: dict, store_nbr: Optional[int], until: Optional[date] = None) -> bool:
    """
    Omzet per metode bayar menunggu semua laci cabang itu dihitung, karena bagian tunainya
    adalah isi laci. Admin dan pemilik selalu melihatnya. `until`: hari terakhir (WIB) yang dibaca.
    """
    if payload.get("role") in ADMIN_OWNER_ROLES:
        return False
    return finance_repo.has_uncounted_session(db, store_nbr, _day_range(until)[1] if until else None)


def revenue_is_hidden(db: Session, user: User, payload: dict) -> bool:
    """Omzet cabang bisa sama dengan isi laci, jadi kasir melihatnya setelah lacinya sendiri dihitung."""
    return payload.get("role") == ROLE_CASHIER and (
        finance_repo.get_uncounted_session_by_cashier(db, user.id) is not None
    )


def require_revenue_access(db: Session, user: User, payload: dict) -> None:
    if revenue_is_hidden(db, user, payload):
        raise HTTPException(
            status_code=403,
            detail={"code": "LACI_BELUM_DIHITUNG", "message": "Omzet tampil setelah laci kamu dihitung."},
        )


def _own_only(user: User, payload: dict) -> Optional[UUID]:
    return user.id if payload.get("role") == ROLE_CASHIER else None


# --- Isi jawaban ---


def _money_in_shift(db: Session, sessions: Iterable[CashSession]) -> dict[UUID, dict[str, float]]:
    ids = [session.id for session in sessions]
    if not ids:
        return {}
    sales = finance_repo.sum_sales_by_method(db, ids)
    petty = finance_repo.sum_petty_by_type(db, ids)
    refunds = finance_repo.sum_refunds(db, ids)
    return {
        session_id: {
            "cash_sales": sales.get((session_id, "CASH"), 0.0),
            "qris_sales": sales.get((session_id, "QRIS"), 0.0),
            "petty_income": petty.get((session_id, "income"), 0.0),
            "petty_expense": petty.get((session_id, "expense"), 0.0),
            "cash_refunds": refunds.get(session_id, 0.0),
        }
        for session_id in ids
    }


def _expected(session: CashSession, money: dict[str, float]) -> float:
    return round(
        calculate_expected_balance(
            session.opening_balance, money["cash_sales"], money["petty_income"], money["petty_expense"],
            money["cash_refunds"],
        ), 2,
    )


def _worst(session: CashSession) -> tuple[float, float]:
    """
    Kekurangan (≤ 0) dan kelebihan (≥ 0) terbesar dari semua hitungan (SPEC 4.3). Hitungan ulang bisa sekadar
    disamakan, atau dibuat meleset satu rupiah. Keduanya dicari sendiri-sendiri: angka yang sengaja diketik terlalu
    besar tidak menutupi uang yang kurang. Dua angka terakhir untuk shift dari sebelum `largest_*` ada.
    """
    found = [amount or 0.0 for amount in (
        session.difference, session.largest_shortage, session.largest_overage,
        session.last_blind_difference, session.first_difference,
    )]
    return min(0.0, *found), max(0.0, *found)


def _to_explain(session: CashSession) -> Optional[float]:
    """Selisih yang harus dijelaskan: kekurangan lebih dulu, lalu kelebihan."""
    if session.difference is None:
        return None
    shortage, overage = _worst(session)
    return shortage or overage


def _earlier_differences(session: CashSession) -> list[float]:
    """Yang harus dijelaskan juga, tetapi tidak lagi terlihat di hitungan terakhir."""
    if session.difference is None:
        return []
    return [amount for amount in _worst(session) if amount and amount != session.difference]


def describe_sessions(db: Session, sessions: list[CashSession], payload: dict) -> list[CashSessionResponse]:
    """Shift beserta nama dan rincian uangnya. Hitung buta: lihat `CashSessionResponse`."""
    sees_open_money = payload.get("role") in ADMIN_OWNER_ROLES
    shown = [
        session for session in sessions
        if sees_open_money or session.status == "closed" or session.counted_at is not None
    ]
    money = _money_in_shift(db, shown)
    described = []
    for session in sessions:
        parts = money.get(session.id)
        expected = session.expected_closing_balance
        if parts is not None and expected is None and session.status == "open":
            expected = _expected(session, parts)
        described.append(
            CashSessionResponse(
                id=session.id,
                cashier_id=session.cashier_id,
                cashier_name=shown_name(session.cashier),
                store_nbr=session.store_nbr,
                branch_name=session.branch.name if session.branch else None,
                start_time=session.start_time,
                end_time=session.end_time,
                opening_balance=session.opening_balance,
                expected_closing_balance=expected,
                actual_closing_balance=session.actual_closing_balance,
                difference=session.difference,
                counted_at=session.counted_at,
                count_attempts=session.count_attempts,
                # Selisih lama juga membocorkan saldo, jadi ikut aturan hitung buta.
                first_difference=session.first_difference if parts is not None else None,
                last_blind_difference=session.last_blind_difference if parts is not None else None,
                first_counted_balance=session.first_counted_balance if parts is not None else None,
                first_counted_difference=session.first_counted_difference if parts is not None else None,
                difference_to_explain=_to_explain(session),
                earlier_differences=_earlier_differences(session),
                difference_note=session.difference_note,
                status=session.status,
                checked_by_name=shown_name(session.checker),
                checked_at=session.checked_at,
                **(parts or {}),
            )
        )
    return described


def _describe(db: Session, session_id: UUID, payload: dict) -> CashSessionResponse:
    return describe_sessions(db, [finance_repo.get_cash_session_by_id(db, session_id)], payload)[0]


def _describe_petty(record: PettyCashTransaction) -> PettyCashResponse:
    session = record.cash_session
    return PettyCashResponse(
        id=record.id,
        cash_session_id=record.cash_session_id,
        amount=record.amount,
        description=record.description,
        type=record.type,
        created_at=record.created_at,
        recorded_by_name=shown_name(record.recorder),
        store_nbr=session.store_nbr,
        branch_name=session.branch.name if session.branch else None,
    )


# --- Membaca ---


def get_current_shift(db: Session, user: User, payload: dict) -> Optional[CashSessionResponse]:
    """Shift terbuka milik pengguna yang login, atau None."""
    session = finance_repo.get_open_session_by_cashier(db, user.id)
    return None if session is None else describe_sessions(db, [session], payload)[0]


def list_cash_sessions(
    db: Session,
    user: User,
    payload: dict,
    *,
    limit: int,
    offset: int,
    day: Optional[date] = None,
    status: Optional[str] = None,
    store_nbr: Optional[int] = None,
) -> dict:
    """Shift yang boleh dilihat pengguna ini. `day` (WIB): semua shift yang berjalan di hari itu."""
    items, total = finance_repo.list_cash_sessions(
        db,
        limit=limit,
        offset=offset,
        store_nbr=resolve_store_scope(store_nbr, payload),
        cashier_id=_own_only(user, payload),
        status=status,
        ran_between=_day_range(day) if day else None,
    )
    return {"items": describe_sessions(db, items, payload), "total": total}


def get_cash_session_detail(db: Session, session_id: UUID, user: User, payload: dict) -> CashSessionResponse:
    session = finance_repo.get_cash_session_by_id(db, session_id)
    if session is None:
        raise ShiftNotFoundError("Cash session not found.")
    require_session_access(session, user, payload)
    return describe_sessions(db, [session], payload)[0]


def list_petty_cash(
    db: Session,
    user: User,
    payload: dict,
    *,
    limit: int,
    offset: int,
    day: Optional[date] = None,
    store_nbr: Optional[int] = None,
    cash_session_id: Optional[UUID] = None,
) -> dict:
    items, total = finance_repo.list_petty_cash(
        db,
        limit=limit,
        offset=offset,
        store_nbr=resolve_store_scope(store_nbr, payload),
        cashier_id=_own_only(user, payload),
        session_id=cash_session_id,
        created_between=_day_range(day) if day else None,
    )
    return {"items": [_describe_petty(item) for item in items], "total": total}


# --- Buka shift ---


def resolve_session_store_nbr(db: Session, session_data: CashSessionCreate, cashier: User, payload: dict) -> int:
    """
    Cabang sesi kas: `store_nbr` kiriman, lalu toko kasir yang login.
    Role cabang hanya boleh tokonya sendiri (403, lihat `require_store_access`); cabang
    harus ada dan aktif (400).
    """
    store_nbr = session_data.store_nbr or cashier.store_nbr
    require_store_access(store_nbr, payload)
    if store_nbr is None:
        raise ShiftBranchError("store_nbr is required to open a cash session.")
    branch = finance_repo.get_branch(db, store_nbr)
    if branch is None or not branch.is_active:
        raise ShiftBranchError(f"Branch {store_nbr} not found or inactive.", store_nbr=store_nbr)
    return store_nbr


def open_shift(db: Session, session_data: CashSessionCreate, cashier: User, payload: dict) -> CashSessionResponse:
    """Buka shift untuk pengguna yang login (`cashier_id` kiriman diabaikan). Satu orang, satu shift terbuka."""
    require_store_access(cashier.store_nbr, payload)
    store_nbr = resolve_session_store_nbr(db, session_data, cashier, payload)
    finance_repo.lock_user(db, cashier.id)
    if finance_repo.get_open_session_by_cashier(db, cashier.id):
        db.rollback()
        raise ShiftAlreadyOpenError("This user already has an open shift.")
    try:
        session = finance_repo.create_session(db, cashier.id, store_nbr, session_data.opening_balance)
        finance_repo.create_audit_event(db, store_nbr=store_nbr, event_type="CASH_SESSION_OPENED", event_data={
            "cashier_id": str(cashier.id),
            "opening_balance": session_data.opening_balance,
        })
        db.commit()
    except Exception:
        db.rollback()
        raise
    return _describe(db, session.id, payload)


# --- Uang masuk dan keluar ---


def note_money_moved(session: CashSession) -> None:
    """Uang di laci berubah: hitungan yang sudah ada tidak berlaku lagi. Pemanggil mengunci barisnya."""
    session.expected_closing_balance = None
    session.actual_closing_balance = None
    session.difference = None
    session.counted_at = None


def _lock_open(db: Session, session_id: UUID, user: User, payload: dict) -> CashSession:
    session = finance_repo.lock_session(db, session_id)
    if session is None:
        raise ShiftNotFoundError("Cash session not found.")
    require_drawer_access(session, user, payload)
    if session.status != "open":
        raise ShiftClosedError("Cash session is already closed.")
    return session


def _same_petty_cash(stored: PettyCashTransaction, data: PettyCashCreate, user: User) -> bool:
    return (
        stored.recorded_by == user.id
        and stored.cash_session_id == data.cash_session_id
        and stored.type == data.type
        and stored.amount == data.amount
        and stored.description == data.description
    )


def _recorded_petty_cash(db: Session, data: PettyCashCreate, user: User) -> Optional[PettyCashResponse]:
    """Catatan yang sudah tersimpan dengan `client_id` ini, atau None. Isi yang berbeda ditolak (409)."""
    stored = finance_repo.get_petty_cash(db, data.client_id) if data.client_id else None
    if stored is None:
        return None
    if not _same_petty_cash(stored, data, user):
        raise PettyCashIdReusedError("client_id is already used by a different petty cash record.")
    return _describe_petty(stored)


def record_petty_cash(db: Session, data: PettyCashCreate, user: User, payload: dict) -> PettyCashResponse:
    """Catat uang masuk atau keluar laci di luar penjualan, atas nama pengguna yang login."""
    try:
        recorded = _recorded_petty_cash(db, data, user)
        if recorded is not None:
            return recorded
        session = _lock_open(db, data.cash_session_id, user, payload)
        # Kiriman kembar yang menunggu kunci tadi.
        recorded = _recorded_petty_cash(db, data, user)
        if recorded is not None:
            db.rollback()
            return recorded

        note_money_moved(session)
        record = finance_repo.create_petty_cash(
            db,
            id=data.client_id or uuid4(),
            cash_session_id=session.id,
            amount=data.amount,
            description=data.description,
            type=data.type,
            recorded_by=user.id,
        )
        event_type = "PETTY_CASH_DEDUCTION" if data.type == "expense" else "PETTY_CASH_INCOME"
        finance_repo.create_audit_event(db, store_nbr=session.store_nbr, event_type=event_type, event_data={
            "cash_session_id": str(session.id),
            "amount": data.amount,
            "desc": data.description,
            "recorded_by": str(user.id),
        })
        record_id = record.id
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise PettyCashIdReusedError("client_id is already used by a different petty cash record.") from error
    except Exception:
        db.rollback()
        raise
    return _describe_petty(finance_repo.get_petty_cash(db, record_id))


# --- Hitung, tutup, periksa ---


def count_shift(
    db: Session, session_id: UUID, data: CashSessionCount, user: User, payload: dict
) -> CashSessionResponse:
    """
    Simpan hitungan uang fisik, lalu tampilkan saldo seharusnya dan selisihnya. Shift belum
    ditutup, dan setiap hitungan tercatat di audit supaya hitung ulang tetap terlihat.
    """
    try:
        session = _lock_open(db, session_id, user, payload)
        expected = _expected(session, _money_in_shift(db, [session])[session.id])
        difference = round(data.actual_closing_balance - expected, 2)

        shortage, overage = _worst(session)
        session.largest_shortage, session.largest_overage = min(shortage, difference), max(overage, difference)
        # Hitungan buta: saldo seharusnya belum pernah ditampilkan sejak uangnya berubah. Yang
        # terakhir dan yang selisihnya paling besar disimpan: hitungan yang cocok tidak menutupi
        # selisih, dan hitungan asal yang besar tidak menutupi kekurangan yang sebenarnya.
        if session.counted_at is None:
            session.last_blind_difference = difference
            if abs(difference) >= abs(session.first_difference or 0):
                session.first_difference = difference
        if not session.count_attempts:
            session.first_counted_balance = data.actual_closing_balance
            session.first_counted_difference = difference

        session.expected_closing_balance = expected
        session.actual_closing_balance = data.actual_closing_balance
        session.difference = difference
        session.counted_at = datetime.now(timezone.utc)
        session.count_attempts = (session.count_attempts or 0) + 1
        finance_repo.create_audit_event(db, store_nbr=session.store_nbr, event_type="CASH_COUNTED", event_data={
            "session_id": str(session.id),
            "attempt": session.count_attempts,
            "expected": expected,
            "actual": data.actual_closing_balance,
            "difference": difference,
            "counted_by": str(user.id),
        })
        db.commit()
    except Exception:
        db.rollback()
        raise
    return _describe(db, session_id, payload)


def close_shift(
    db: Session, session_id: UUID, data: CashSessionClose, user: User, payload: dict
) -> CashSessionResponse:
    """
    Tutup shift dengan hitungan terakhir. Selisih selalu masuk audit dan wajib bercatatan,
    juga yang hilang setelah hitung ulang.
    """
    note = data.note or None
    try:
        session = _lock_open(db, session_id, user, payload)
        if session.counted_at is None:
            raise ShiftNotCountedError("Count the drawer before closing the shift.")
        to_explain = _to_explain(session)
        if to_explain and note is None:
            raise NoteRequiredError("A note is required when the count differs.", difference=to_explain)

        session.difference_note = note
        session.end_time = datetime.now(timezone.utc)
        session.status = "closed"
        event_type = detect_fraud_type(to_explain)
        finance_repo.create_audit_event(db, store_nbr=session.store_nbr, event_type=event_type, event_data={
            "session_id": str(session.id),
            "expected": session.expected_closing_balance,
            "actual": session.actual_closing_balance,
            "difference": session.difference,
            "last_blind_difference": session.last_blind_difference,
            "first_difference": session.first_difference,
            "largest_shortage": session.largest_shortage,
            "largest_overage": session.largest_overage,
            "first_counted_balance": session.first_counted_balance,
            "first_counted_difference": session.first_counted_difference,
            "note": note,
            "closed_by": str(user.id),
        })
        db.commit()
    except Exception:
        db.rollback()
        raise
    return _describe(db, session_id, payload)


def check_shift(db: Session, session_id: UUID, user: User, payload: dict) -> CashSessionResponse:
    """Tandai shift yang sudah ditutup sebagai sudah dicek. Pemeriksa pertama yang tercatat."""
    try:
        session = finance_repo.lock_session(db, session_id)
        if session is None:
            raise ShiftNotFoundError("Cash session not found.")
        if session.status == "open":
            raise ShiftStillOpenError("Only a closed shift can be checked.")
        if session.checked_at is None:
            session.checked_by = user.id
            session.checked_at = datetime.now(timezone.utc)
            finance_repo.create_audit_event(
                db, store_nbr=session.store_nbr, event_type="CASH_SESSION_CHECKED",
                event_data={"session_id": str(session.id), "checked_by": str(user.id)},
            )
        db.commit()
    except Exception:
        db.rollback()
        raise
    return _describe(db, session_id, payload)
