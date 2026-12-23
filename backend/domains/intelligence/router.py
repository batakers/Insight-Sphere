"""
Intelligence Router — HTTP Endpoint Layer.
Endpoint untuk perkiraan AI demo dan catatan batchnya.
"""
from enum import IntEnum
from typing import Optional

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session

from core.database import get_db
from core.security import require_roles
from domains.identity.constants import ADMIN_OWNER_ROLES, ROLE_ADMIN
from domains.intelligence import service as intel_service
from domains.intelligence.schemas import HORIZONS, BatchList, ForecastList

router = APIRouter()
Horizon = IntEnum("Horizon", {f"DAYS_{days}": days for days in HORIZONS})


@router.get("/forecasts", response_model=ForecastList)
def list_forecasts(
    horizon_days: Horizon = Query(Horizon(HORIZONS[0]), description="Jangka waktu perkiraan, dalam hari"),
    store_nbr: Optional[int] = Query(None, description="Satu cabang; kosong berarti semua"),
    db: Session = Depends(get_db),
    _payload: dict = Depends(require_roles(ADMIN_OWNER_ROLES)),
):
    """Perkiraan penjualan dari model demo (data Favorita) beserta alasannya. Admin dan pemilik saja."""
    return intel_service.list_forecasts(db, horizon_days.value, store_nbr)


@router.get("/forecasts/file", response_class=Response)
def download_forecasts(
    horizon_days: Horizon = Query(Horizon(HORIZONS[0])),
    store_nbr: Optional[int] = Query(None),
    db: Session = Depends(get_db),
    _payload: dict = Depends(require_roles(ADMIN_OWNER_ROLES)),
):
    """Perkiraan yang sama sebagai Excel."""
    return Response(
        intel_service.forecast_file(db, horizon_days.value, store_nbr),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="perkiraan-demo-{horizon_days.value}-hari.xlsx"'},
    )


@router.get("/batches", response_model=BatchList)
def list_batches(db: Session = Depends(get_db), _payload: dict = Depends(require_roles([ROLE_ADMIN]))):
    """Riwayat batch malam dan akurasi model demo. Admin saja."""
    return intel_service.list_batches(db)
