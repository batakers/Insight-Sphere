from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from core.database import DB_SESSION
from core.rate_limit import account_rate_limit_key, limiter
from core.security import (
    get_current_user, get_current_user_payload, require_owner_or_admin, require_store_access, resolve_store_scope,
)
from domains.identity.models import User
from domains.inventory.exceptions import InventoryError
from domains.promos import service
from domains.promos.schemas import ActivePromoResponse, PromoListResponse, PromoResponse, PromoUpsert

router = APIRouter(prefix="/promos", tags=["Promos"])


def _fail(error: InventoryError) -> HTTPException:
    return HTTPException(status_code=error.status_code, detail=error.to_detail())


@router.get("/active", response_model=list[ActivePromoResponse])
@limiter.limit("60/minute", key_func=account_rate_limit_key)
def list_active(
    request: Request,
    store_nbr: Optional[int] = None,
    db: Session = DB_SESSION,
    payload: dict = Depends(get_current_user_payload),
):
    """Promo yang berjalan sekarang di cabang ini, untuk harga di kasir."""
    if store_nbr is not None:
        require_store_access(store_nbr, payload)
    store_nbr = resolve_store_scope(store_nbr, payload)
    if store_nbr is None:
        raise HTTPException(status_code=400, detail="store_nbr is required.")
    return service.list_active(db, store_nbr)


@router.get("", response_model=PromoListResponse, dependencies=[Depends(require_owner_or_admin)])
@limiter.limit("60/minute", key_func=account_rate_limit_key)
def list_promos(request: Request, db: Session = DB_SESSION):
    """Semua promo dengan pemakaiannya. Hanya admin dan pemilik."""
    return service.list_promos(db)


@router.get("/{promo_id}", response_model=PromoResponse, dependencies=[Depends(require_owner_or_admin)])
@limiter.limit("60/minute", key_func=account_rate_limit_key)
def get_promo(request: Request, promo_id: UUID, db: Session = DB_SESSION):
    """Satu promo dengan semua barang atau kategorinya."""
    try:
        return service.get_promo(db, promo_id)
    except InventoryError as error:
        raise _fail(error)


@router.post("", response_model=PromoResponse, status_code=201, dependencies=[Depends(require_owner_or_admin)])
@limiter.limit("30/minute", key_func=account_rate_limit_key)
def create_promo(
    request: Request, data: PromoUpsert, db: Session = DB_SESSION, user: User = Depends(get_current_user)
):
    """Promo baru. Jalan sendiri sesuai jadwalnya."""
    try:
        return service.save_promo(db, data, user.id)
    except InventoryError as error:
        raise _fail(error)


@router.put("/{promo_id}", response_model=PromoResponse, dependencies=[Depends(require_owner_or_admin)])
@limiter.limit("30/minute", key_func=account_rate_limit_key)
def update_promo(
    request: Request,
    promo_id: UUID,
    data: PromoUpsert,
    db: Session = DB_SESSION,
    user: User = Depends(get_current_user),
):
    """Ganti semua isian promo yang belum selesai."""
    try:
        return service.save_promo(db, data, user.id, promo_id)
    except InventoryError as error:
        raise _fail(error)


@router.post("/{promo_id}/stop", status_code=204, dependencies=[Depends(require_owner_or_admin)])
@limiter.limit("30/minute", key_func=account_rate_limit_key)
def stop_promo(request: Request, promo_id: UUID, db: Session = DB_SESSION, user: User = Depends(get_current_user)):
    """Akhiri sekarang, atau batalkan promo yang belum mulai."""
    try:
        service.stop_promo(db, promo_id, user.id)
    except InventoryError as error:
        raise _fail(error)
