from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from sqlalchemy.orm import Session

from core.database import DB_SESSION
from core.heavy_work import HEAVY_WORK
from core.rate_limit import account_rate_limit_key, limiter
from core.security import require_roles, require_store_access, resolve_store_scope
from domains.identity.constants import ADMIN_OWNER_ROLES, STOCK_ROLES
from domains.restock import service
from domains.restock.schemas import RestockResponse, ShoppingListRequest

router = APIRouter(prefix="/restock", tags=["Restock"])


@router.get("", response_model=RestockResponse, dependencies=[HEAVY_WORK])
@limiter.limit("60/minute", key_func=account_rate_limit_key)
def list_restock_advice(
    request: Request,
    store_nbr: Optional[int] = Query(None, description="Satu cabang (admin/owner); manajer stok selalu cabangnya"),
    db: Session = DB_SESSION,
    payload: dict = Depends(require_roles(STOCK_ROLES)),
):
    """Barang yang perlu dibeli untuk 2 minggu ke depan, dari penjualan 4 minggu terakhir."""
    return service.list_advice(
        db, resolve_store_scope(store_nbr, payload), compare_branches=payload.get("role") in ADMIN_OWNER_ROLES
    )


@router.post("/shopping-list", response_class=Response)
def download_shopping_list(
    request: ShoppingListRequest, db: Session = DB_SESSION, payload: dict = Depends(require_roles(STOCK_ROLES))
):
    """Barang dan jumlah yang dipilih, sebagai Excel per supplier. Tidak ada yang dicatat."""
    for line in request.items:
        require_store_access(line.store_nbr, payload)
    try:
        content = service.shopping_list(db, request.items)
    except service.UnknownItemError as error:
        raise HTTPException(status_code=404, detail=str(error)) from error
    return Response(
        content,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="daftar-belanja.xlsx"'},
    )
