from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from core.database import DB_SESSION
from core.security import get_current_user, get_current_user_payload, resolve_store_scope
from domains.dashboard.schemas import BerandaAsOf, DashboardBerandaResponse, DashboardOverviewResponse
from domains.dashboard.service import get_dashboard_beranda, get_dashboard_overview
from domains.finance.service import require_revenue_access, revenue_is_hidden
from domains.identity.constants import STOCK_ROLES
from domains.identity.models import User

router = APIRouter(prefix="/dashboard", tags=["Dashboard"])


@router.get("/overview", response_model=DashboardOverviewResponse)
def dashboard_overview(
    store_nbr: int | None = Query(None),
    db: Session = DB_SESSION,
    payload: dict = Depends(get_current_user_payload),
    user: User = Depends(get_current_user),
):
    """
    Ringkasan dashboard hari ini. Admin/owner: semua toko atau `store_nbr` mana pun;
    role cabang hanya tokonya sendiri (lihat `resolve_store_scope`), toko lain 403.
    Kasir dengan laci yang belum dihitung ditolak (403 `LACI_BELUM_DIHITUNG`).
    """
    store_nbr = resolve_store_scope(store_nbr, payload)
    require_revenue_access(db, user, payload)
    overview = get_dashboard_overview(db, store_nbr=store_nbr)
    if payload.get("role") not in STOCK_ROLES:
        overview.inventory.total_inventory_value = None
    return overview


@router.get("/beranda", response_model=DashboardBerandaResponse)
def dashboard_beranda(
    store_nbr: int | None = Query(None),
    as_of: Annotated[
        BerandaAsOf,
        Query(
            description=(
                "Waktu acuan (ISO 8601). Kosong = sekarang. Tanpa zona waktu dianggap WIB. "
                "Tahun 2000-2100, paling lambat sekarang + 1 hari; di luar itu 422."
            ),
        ),
    ] = None,
    db: Session = DB_SESSION,
    payload: dict = Depends(get_current_user_payload),
    user: User = Depends(get_current_user),
):
    """
    Ringkasan Beranda: omzet per jam (hari ini dan kemarin sampai jam yang sama), omzet
    cabang 7 hari dengan "biasa" (median 4 hari sejenis sampai jam yang sama), barang
    terlaris hari ini, dan jam transaksi terakhir per cabang. Akses cabang sama dengan
    `/dashboard/overview`. Kasir hanya mendapat keadaan sekarang: `as_of` darinya ditolak (403),
    dan sampai lacinya dihitung jawabannya tanpa angka penjualan (`revenue_hidden`, SPEC 4.3).
    """
    if as_of is not None and payload.get("role") not in STOCK_ROLES:
        raise HTTPException(status_code=403, detail="Reports of another moment are not open to cashiers.")
    store_nbr = resolve_store_scope(store_nbr, payload)
    hidden = revenue_is_hidden(db, user, payload)
    return get_dashboard_beranda(db, store_nbr=store_nbr, as_of=as_of, revenue_hidden=hidden)
