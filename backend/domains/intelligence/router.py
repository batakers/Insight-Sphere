"""
Intelligence Router — HTTP Endpoint Layer.
Endpoint untuk perkiraan AI demo dan metrik model.
"""
from enum import IntEnum
from typing import List, Optional

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session

from core.database import get_db
from core.security import get_current_user_payload, require_roles, resolve_store_scope
from domains.identity.constants import ADMIN_OWNER_ROLES
from domains.intelligence import service as intel_service
from domains.intelligence.schemas import HORIZONS, AIModelMetricResponse, ForecastList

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


@router.get("/metrics", response_model=List[AIModelMetricResponse])
def get_model_metrics(
    model_name: Optional[str] = Query(None, description="Nama model spesifik"),
    store_nbr: Optional[int] = Query(None, description="Filter cabang"),
    limit: int = Query(50, ge=1, le=200, description="Batas pengembalian"),
    db: Session = Depends(get_db),
    payload: dict = Depends(get_current_user_payload),
):
    """
    Tarik Metrik Kesehatan Akurasi AI (R-Squared, RMSE, Bias).
    Wajib login. Role cabang hanya tokonya sendiri (lihat `resolve_store_scope`).
    """
    store_nbr = resolve_store_scope(store_nbr, payload)
    return intel_service.get_model_metrics(db, model_name, store_nbr, limit)
