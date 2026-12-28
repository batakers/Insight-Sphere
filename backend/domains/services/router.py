from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from core.database import DB_SESSION
from core.rate_limit import account_rate_limit_key, limiter
from core.security import (
    get_current_user,
    get_current_user_payload,
    require_owner_or_admin,
    require_roles,
    require_store_access,
    resolve_store_scope,
)
from domains.identity.constants import STOCK_ROLES
from domains.identity.models import User
from domains.inventory.exceptions import InventoryError
from domains.services import service
from domains.services.schemas import ServiceCreate, ServiceResponse, ServiceSwitch, ServiceUpdate

router = APIRouter(prefix="/services", tags=["Services"])


def _fail(error: InventoryError) -> HTTPException:
    return HTTPException(status_code=error.status_code, detail=error.to_detail())


@router.get("", response_model=list[ServiceResponse])
@limiter.limit("60/minute", key_func=account_rate_limit_key)
def list_services(request: Request, db: Session = DB_SESSION, payload: dict = Depends(get_current_user_payload)):
    """Semua layanan dengan tingkat harganya, urut kategori dan nama. Kasir tidak menerima harga modal."""
    return service.list_services(
        db, store_nbr=resolve_store_scope(None, payload), with_cost=payload.get("role") in STOCK_ROLES
    )


@router.post("", response_model=ServiceResponse, status_code=201, dependencies=[Depends(require_owner_or_admin)])
@limiter.limit("60/minute", key_func=account_rate_limit_key)
def create_service(request: Request, data: ServiceCreate, db: Session = DB_SESSION):
    """Tambah layanan. Hanya admin dan pemilik; berlaku di semua cabang."""
    try:
        return service.create_service(db, data)
    except InventoryError as error:
        raise _fail(error)


@router.put("/{service_id}", response_model=ServiceResponse, dependencies=[Depends(require_owner_or_admin)])
@limiter.limit("60/minute", key_func=account_rate_limit_key)
def update_service(
    request: Request, service_id: UUID, data: ServiceUpdate, db: Session = DB_SESSION,
    user: User = Depends(get_current_user),
):
    """Ganti semua isian layanan, termasuk tingkat harganya. Penjualan lama tidak berubah."""
    try:
        return service.update_service(db, service_id, data, actor_id=user.id)
    except InventoryError as error:
        raise _fail(error)


@router.put("/{service_id}/branches/{store_nbr}", response_model=ServiceResponse)
@limiter.limit("60/minute", key_func=account_rate_limit_key)
def switch_branch(
    request: Request,
    service_id: UUID,
    store_nbr: int,
    data: ServiceSwitch,
    db: Session = DB_SESSION,
    payload: dict = Depends(require_roles(STOCK_ROLES)),
):
    """Nyalakan atau matikan di satu cabang. Manajer stok hanya di cabangnya."""
    require_store_access(store_nbr, payload)
    try:
        return service.switch_branch(
            db, service_id, store_nbr, data.enabled, scope=resolve_store_scope(None, payload)
        )
    except InventoryError as error:
        raise _fail(error)
