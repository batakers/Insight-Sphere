"""
Finance Service — Business Logic Layer.
Logika hitungan keuangan kasir: selisih, deteksi fraud, validasi sesi.
Bisa di-test secara murni tanpa database.
"""
from fastapi import HTTPException
from sqlalchemy.orm import Session
from datetime import datetime, timezone
from uuid import UUID

from core.security import require_store_access, resolve_store_scope
from domains.finance import repository as finance_repo
from domains.finance.schemas import CashSessionCreate, CashSessionClose, PettyCashCreate
from domains.identity.models import User


def calculate_expected_balance(opening: float, cash_sales: float, petty_expenses: float) -> float:
    """Hitung saldo yang SEHARUSNYA ada di laci."""
    return opening + cash_sales - petty_expenses


def detect_fraud_type(difference: float) -> str:
    """Tentukan tipe audit event berdasarkan selisih uang."""
    if difference < 0:
        return "FRAUD_ALERT_CASH_SHORTAGE"
    elif difference > 0:
        return "CASH_OVERAGE"
    return "CASH_SESSION_CLOSED_NORMAL"


def require_session_store_access(db: Session, cash_session, payload: dict) -> None:
    """
    Sesi kas milik cabangnya (`cash_sessions.store_nbr`). Admin/owner semua toko,
    role lain hanya tokonya sendiri (403).
    """
    require_store_access(cash_session.store_nbr, payload)


def resolve_session_store_nbr(db: Session, session_data: CashSessionCreate, cashier: User, payload: dict) -> int:
    """
    Cabang sesi kas: `store_nbr` kiriman, lalu `store_id` lama, lalu toko kasir yang login.
    Role cabang hanya boleh tokonya sendiri (403, lihat `require_store_access`); cabang
    harus ada dan aktif (400).
    """
    store_nbr = (
        session_data.store_nbr
        or finance_repo.get_store_nbr_by_legacy_store_id(db, session_data.store_id)
        or cashier.store_nbr
    )
    require_store_access(store_nbr, payload)
    if store_nbr is None:
        raise ValueError("store_nbr is required to open a cash session.")
    branch = finance_repo.get_branch(db, store_nbr)
    if branch is None or not branch.is_active:
        raise ValueError(f"Branch {store_nbr} not found or inactive.")
    return store_nbr


def open_shift(db: Session, session_data: CashSessionCreate, cashier: User, payload: dict):
    """
    Buka shift kasir baru untuk `cashier` (user yang login) di cabang hasil
    `resolve_session_store_nbr`. `session_data.cashier_id` diabaikan. Role cabang tanpa
    toko ditolak (403). Tolak jika kasir masih punya sesi menggantung.
    """
    require_store_access(cashier.store_nbr, payload)
    store_nbr = resolve_session_store_nbr(db, session_data, cashier, payload)
    existing = finance_repo.get_open_session_by_cashier(db, cashier.id)
    if existing:
        raise ValueError("Cannot open new session. Cashier has an active open session.")

    finance_repo.create_session(db, cashier.id, store_nbr, session_data.store_id, session_data.opening_balance)
    finance_repo.create_audit_event(db, store_nbr=store_nbr, event_type="CASH_SESSION_OPENED", event_data={
        "cashier_id": str(cashier.id),
        "opening_balance": session_data.opening_balance
    })
    
    db.commit()
    # Re-query the session to return it fresh
    session = finance_repo.get_open_session_by_cashier(db, cashier.id)
    return session


def list_cash_sessions(db: Session, payload: dict, limit: int = 50, offset: int = 0):
    """
    Admin/owner melihat sesi semua toko; role cabang hanya sesi kasir tokonya sendiri,
    tanpa toko ditolak 403 (lihat `resolve_store_scope`). `total` ikut terfilter.
    """
    store_nbr = resolve_store_scope(None, payload)
    items, total = finance_repo.list_cash_sessions(db, limit=limit, offset=offset, store_nbr=store_nbr)
    return {"items": items, "total": total}


def get_cash_session_detail(db: Session, session_id: UUID, payload: dict):
    """Detail sesi kas: 404 bila tidak ada, 403 bila milik toko lain (`require_session_store_access`)."""
    session = finance_repo.get_cash_session_by_id(db, session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Cash session not found")
    require_session_store_access(db, session, payload)
    return session


def record_petty_cash(db: Session, expense_data: PettyCashCreate, payload: dict):
    """Catat pengeluaran petty cash. Pastikan sesi masih aktif dan milik toko user (403)."""
    db_session = finance_repo.get_open_session_by_id(db, expense_data.cash_session_id)
    if not db_session:
        raise ValueError("Active cash session not found.")
    require_session_store_access(db, db_session, payload)
    
    finance_repo.create_petty_cash(
        db, expense_data.cash_session_id, 
        expense_data.amount, expense_data.description, expense_data.type
    )
    finance_repo.create_audit_event(db, store_nbr=db_session.store_nbr, event_type="PETTY_CASH_DEDUCTION", event_data={
        "cash_session_id": str(expense_data.cash_session_id),
        "amount": expense_data.amount,
        "desc": expense_data.description
    })
    
    db.commit()
    # Re-query to return refreshed petty cash
    return db.query(finance_repo.PettyCashTransaction).filter(
        finance_repo.PettyCashTransaction.cash_session_id == expense_data.cash_session_id
    ).order_by(finance_repo.PettyCashTransaction.created_at.desc()).first()


def close_shift(db: Session, session_id: str, close_data: CashSessionClose, payload: dict):
    """
    Tutup shift kasir dengan hitungan audit kaku. Sesi harus milik toko user (403).
    Expected = Opening + Cash Sales - Petty Cash Expenses
    Difference = Actual - Expected → detect fraud
    """
    db_session = finance_repo.get_open_session_by_id(db, session_id)
    if not db_session:
        raise ValueError("Cash session not found or already closed.")
    require_session_store_access(db, db_session, payload)
    
    cash_sales = finance_repo.sum_cash_sales(db, db_session.id)
    petty_expenses = finance_repo.sum_petty_expenses(db, db_session.id)
    
    expected = calculate_expected_balance(db_session.opening_balance, cash_sales, petty_expenses)
    difference = close_data.actual_closing_balance - expected
    fraud_type = detect_fraud_type(difference)
    
    finance_repo.close_session(
        db, db_session, 
        end_time=datetime.now(timezone.utc),
        expected=expected,
        actual=close_data.actual_closing_balance,
        difference=difference
    )
    
    finance_repo.create_audit_event(db, store_nbr=db_session.store_nbr, event_type=fraud_type, event_data={
        "session_id": session_id,
        "expected": expected,
        "actual": close_data.actual_closing_balance,
        "difference": difference
    })
    
    db.commit()
    db.refresh(db_session)
    return db_session
