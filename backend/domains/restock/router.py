from typing import Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from core.database import get_db
from core.security import require_roles, resolve_store_scope
from domains.identity.constants import STOCK_ROLES
from domains.restock import service
from domains.restock.schemas import RestockResponse

router = APIRouter(prefix="/restock", tags=["Restock"])


@router.get("", response_model=RestockResponse)
def list_restock_advice(
    store_nbr: Optional[int] = Query(None, description="Satu cabang (admin/owner); manajer stok selalu cabangnya"),
    db: Session = Depends(get_db),
    payload: dict = Depends(require_roles(STOCK_ROLES)),
):
    """Barang yang perlu dibeli untuk 2 minggu ke depan, dari penjualan 4 minggu terakhir."""
    return service.list_advice(db, resolve_store_scope(store_nbr, payload))
