"""
Finance Router — HTTP Endpoint Layer.
Kurus: hanya menerima request, delegasi ke service, kembalikan response.
"""
from datetime import date
from typing import Literal, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from core.database import get_db
from core.security import get_current_user, get_current_user_payload, require_owner_or_admin
from domains.finance import service as finance_service
from domains.finance.exceptions import ShiftError
from domains.finance.schemas import (
    CashSessionClose, CashSessionCount, CashSessionCreate, CashSessionListResponse, CashSessionResponse,
    PettyCashCreate, PettyCashListResponse, PettyCashResponse,
)
from domains.identity.models import User

router = APIRouter(
    prefix="/finance",
    tags=["Cash Management (Finance)"]
)


def _http_error(error: ShiftError) -> HTTPException:
    return HTTPException(status_code=error.status_code, detail=error.to_detail())


@router.post("/cash-sessions/open", response_model=CashSessionResponse, status_code=201)
def open_cash_session(
    session_data: CashSessionCreate,
    db: Session = Depends(get_db),
    payload: dict = Depends(get_current_user_payload),
    current_user: User = Depends(get_current_user),
):
    """
    Buka shift dengan saldo awal laci. Wajib login; kasirnya selalu user yang login (nilai
    kiriman client diabaikan). Role cabang tanpa toko ditolak (403).
    409 `SHIFT_SUDAH_BUKA` kalau orang ini masih punya shift terbuka.
    """
    try:
        return finance_service.open_shift(db, session_data, cashier=current_user, payload=payload)
    except ShiftError as e:
        raise _http_error(e)


@router.get("/cash-sessions", response_model=CashSessionListResponse)
def list_cash_sessions(
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    day: Optional[date] = Query(None, description="Hari WIB: semua shift yang berjalan di hari itu."),
    status: Optional[Literal["open", "closed"]] = Query(None),
    store_nbr: Optional[int] = Query(None),
    db: Session = Depends(get_db),
    payload: dict = Depends(get_current_user_payload),
    current_user: User = Depends(get_current_user),
):
    """
    Daftar shift, terbaru dulu, dengan rincian uangnya. Admin/owner semua cabang, manajer stok
    cabangnya, kasir hanya shift miliknya.
    """
    return finance_service.list_cash_sessions(
        db, current_user, payload, limit=limit, offset=offset, day=day, status=status, store_nbr=store_nbr
    )


# Harus di atas "/cash-sessions/{session_id}", supaya kata ini tidak dibaca sebagai id.
@router.get("/cash-sessions/current", response_model=Optional[CashSessionResponse])
def get_current_cash_session(
    db: Session = Depends(get_db),
    payload: dict = Depends(get_current_user_payload),
    current_user: User = Depends(get_current_user),
):
    """Shift terbuka milik user yang login, atau null."""
    return finance_service.get_current_shift(db, current_user, payload)


@router.get("/cash-sessions/petty-cash", response_model=PettyCashListResponse)
def list_petty_cash(
    limit: int = Query(200, ge=1, le=500),
    offset: int = Query(0, ge=0),
    day: Optional[date] = Query(None, description="Hari WIB saat dicatat."),
    store_nbr: Optional[int] = Query(None),
    cash_session_id: Optional[UUID] = Query(None),
    db: Session = Depends(get_db),
    payload: dict = Depends(get_current_user_payload),
    current_user: User = Depends(get_current_user),
):
    """Catatan kas kecil, terbaru dulu. Hak aksesnya sama dengan daftar shift."""
    return finance_service.list_petty_cash(
        db, current_user, payload,
        limit=limit, offset=offset, day=day, store_nbr=store_nbr, cash_session_id=cash_session_id,
    )


@router.post("/cash-sessions/petty-cash", response_model=PettyCashResponse, status_code=201)
def record_petty_cash(
    data: PettyCashCreate,
    db: Session = Depends(get_db),
    payload: dict = Depends(get_current_user_payload),
    current_user: User = Depends(get_current_user),
):
    """Uang keluar (`expense`) atau masuk (`income`) laci di luar penjualan, pada shift yang masih buka."""
    try:
        return finance_service.record_petty_cash(db, data, current_user, payload)
    except ShiftError as e:
        raise _http_error(e)


@router.get("/cash-sessions/{session_id}", response_model=CashSessionResponse)
def get_cash_session(
    session_id: UUID,
    db: Session = Depends(get_db),
    payload: dict = Depends(get_current_user_payload),
    current_user: User = Depends(get_current_user),
):
    """Detail shift; 404 bila tidak ada, 403 bila bukan haknya (lihat daftar shift)."""
    try:
        return finance_service.get_cash_session_detail(db, session_id, current_user, payload)
    except ShiftError as e:
        raise _http_error(e)


@router.put("/cash-sessions/{session_id}/count", response_model=CashSessionResponse)
def count_cash_session(
    session_id: UUID,
    data: CashSessionCount,
    db: Session = Depends(get_db),
    payload: dict = Depends(get_current_user_payload),
    current_user: User = Depends(get_current_user),
):
    """
    Langkah 1 tutup shift: simpan uang yang dihitung. Saldo seharusnya dan selisihnya baru ada
    di jawaban ini. Shift belum ditutup, dan setiap hitungan tercatat di audit.
    """
    try:
        return finance_service.count_shift(db, session_id, data, current_user, payload)
    except ShiftError as e:
        raise _http_error(e)


@router.put("/cash-sessions/{session_id}/close", response_model=CashSessionResponse)
def close_cash_session(
    session_id: UUID,
    data: CashSessionClose,
    db: Session = Depends(get_db),
    payload: dict = Depends(get_current_user_payload),
    current_user: User = Depends(get_current_user),
):
    """
    Langkah 2: tutup shift dengan hitungan terakhir. 409 `UANG_BELUM_DIHITUNG` kalau belum
    dihitung atau uangnya berubah sejak dihitung, 400 `CATATAN_WAJIB` kalau selisih tanpa catatan.
    """
    try:
        return finance_service.close_shift(db, session_id, data, current_user, payload)
    except ShiftError as e:
        raise _http_error(e)


@router.put("/cash-sessions/{session_id}/check", response_model=CashSessionResponse)
def check_cash_session(
    session_id: UUID,
    db: Session = Depends(get_db),
    payload: dict = Depends(require_owner_or_admin),
    current_user: User = Depends(get_current_user),
):
    """Tandai shift yang sudah ditutup sebagai sudah dicek. Hanya admin dan pemilik."""
    try:
        return finance_service.check_shift(db, session_id, current_user, payload)
    except ShiftError as e:
        raise _http_error(e)
