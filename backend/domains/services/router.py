from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from core.database import DB_SESSION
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
def list_services(db: Session = DB_SESSION, payload: dict = Depends(get_current_user_payload)):
    """Semua layanan dengan tingkat harganya, urut kategori dan nama. Kasir tidak menerima harga modal."""
    return service.list_services(
        db, store_nbr=resolve_store_scope(None, payload), with_cost=payload.get("role") in STOCK_ROLES
    )


@router.post("", response_model=ServiceResponse, status_code=201, dependencies=[Depends(require_owner_or_admin)])
def create_service(data: ServiceCreate, db: Session = DB_SESSION):
    """Tambah layanan. Hanya admin dan pemilik; berlaku di semua cabang."""
    try:
        return service.create_service(db, data)
    except InventoryError as error:
        raise _fail(error)


@router.put("/{service_id}", response_model=ServiceResponse, dependencies=[Depends(require_owner_or_admin)])
def update_service(
    service_id: UUID, data: ServiceUpdate, db: Session = DB_SESSION, user: User = Depends(get_current_user)
):
    """Ganti semua isian layanan, termasuk tingkat harganya. Penjualan lama tidak berubah."""
    try:
        return service.update_service(db, service_id, data, actor_id=user.id)
    except InventoryError as error:
        raise _fail(error)


@router.put("/{service_id}/branches/{store_nbr}", response_model=ServiceResponse)
def switch_branch(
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
