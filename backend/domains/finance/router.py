"""
Finance Router — HTTP Endpoint Layer.
Kurus: hanya menerima request, delegasi ke service, kembalikan response.
"""
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from uuid import UUID

from core.database import get_db
from core.security import get_current_user, get_current_user_payload
from domains.identity.models import User
from domains.finance.schemas import (
    CashSessionCreate, CashSessionResponse, 
    CashSessionClose, PettyCashCreate, PettyCashResponse,
    CashSessionListResponse,
)
from domains.finance import service as finance_service

router = APIRouter(
    prefix="/finance",
    tags=["Cash Management (Finance)"]
)


@router.post("/cash-sessions/open", response_model=CashSessionResponse, status_code=201)
def open_cash_session(
    session_data: CashSessionCreate,
    db: Session = Depends(get_db),
    payload: dict = Depends(get_current_user_payload),
    current_user: User = Depends(get_current_user),
):
    """
    AM-Shift Buka Kasir: Kasir declare saldo awal hari ini.
    Wajib login; `cashier_id` selalu user yang login (nilai kiriman client diabaikan).
    Role cabang tanpa toko ditolak (403).
    """
    try:
        return finance_service.open_shift(db, session_data, cashier=current_user, payload=payload)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/cash-sessions/petty-cash", response_model=PettyCashResponse, status_code=201)
def record_petty_cash(
    expense_data: PettyCashCreate,
    db: Session = Depends(get_db),
    payload: dict = Depends(get_current_user_payload),
):
    """
    Petty Cash: Kasir ambil uang dari laci untuk kebutuhan mendesak.
    Wajib login; sesi milik toko lain ditolak (403, lihat `require_session_store_access`).
    """
    try:
        return finance_service.record_petty_cash(db, expense_data, payload)
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))


@router.get("/cash-sessions", response_model=CashSessionListResponse)
def list_cash_sessions(
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    payload: dict = Depends(get_current_user_payload),
):
    """
    Histori sesi kas. Wajib login. Admin/owner semua toko; role cabang hanya sesi kasir
    tokonya sendiri (`users.store_nbr`), tanpa toko 403.
    """
    return finance_service.list_cash_sessions(db, payload, limit=limit, offset=offset)


@router.get("/cash-sessions/{session_id}", response_model=CashSessionResponse)
def get_cash_session(
    session_id: UUID,
    db: Session = Depends(get_db),
    payload: dict = Depends(get_current_user_payload),
):
    """
    Detail sesi kas. Wajib login; 404 bila tidak ada, sesi milik toko lain ditolak
    (403, lihat `require_session_store_access`).
    """
    return finance_service.get_cash_session_detail(db, session_id, payload)


@router.put("/cash-sessions/{session_id}/close", response_model=CashSessionResponse)
def close_cash_session(
    session_id: str,
    close_data: CashSessionClose,
    db: Session = Depends(get_db),
    payload: dict = Depends(get_current_user_payload),
):
    """
    PM-Shift Tutup Kasir: Menghitung kaku kekurangan/kelebihan uang.
    Wajib login; sesi milik toko lain ditolak (403, lihat `require_session_store_access`).
    """
    try:
        return finance_service.close_shift(db, session_id, close_data, payload)
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
