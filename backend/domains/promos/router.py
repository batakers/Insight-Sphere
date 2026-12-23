from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from core.database import get_db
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
def list_active(
    store_nbr: Optional[int] = None,
    db: Session = Depends(get_db),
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
def list_promos(db: Session = Depends(get_db)):
    """Semua promo dengan pemakaiannya. Hanya admin dan pemilik."""
    return service.list_promos(db)


@router.post("", response_model=PromoResponse, status_code=201, dependencies=[Depends(require_owner_or_admin)])
def create_promo(data: PromoUpsert, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    """Promo baru. Jalan sendiri sesuai jadwalnya."""
    try:
        return service.save_promo(db, data, user.id)
    except InventoryError as error:
        raise _fail(error)


@router.put("/{promo_id}", response_model=PromoResponse, dependencies=[Depends(require_owner_or_admin)])
def update_promo(
    promo_id: UUID, data: PromoUpsert, db: Session = Depends(get_db), user: User = Depends(get_current_user)
):
    """Ganti semua isian promo yang belum selesai."""
    try:
        return service.save_promo(db, data, user.id, promo_id)
    except InventoryError as error:
        raise _fail(error)


@router.post("/{promo_id}/stop", status_code=204, dependencies=[Depends(require_owner_or_admin)])
def stop_promo(promo_id: UUID, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    """Akhiri sekarang, atau batalkan promo yang belum mulai."""
    try:
        service.stop_promo(db, promo_id, user.id)
    except InventoryError as error:
        raise _fail(error)
