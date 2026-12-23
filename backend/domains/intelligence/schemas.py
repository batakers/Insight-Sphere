"""
Intelligence Domain Schemas — Response contracts untuk prediksi AI & metrik model.
"""
from datetime import date, datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict

# Jangka waktu model, dalam hari.
HORIZONS = (7, 14, 21, 28)


class ForecastDriver(BaseModel):
    """Pengaruh satu faktor pada perkiraan per hari, dibanding perkiraan biasanya."""

    factor: Literal["sales", "holiday", "payday", "weekday", "promo", "oil", "other"]
    effect: float
    # Nilai faktor itu sekarang dan rata-rata 28 hari sebelumnya, misalnya hari menuju libur.
    now: float | None
    usual: float | None


class ForecastDetails(BaseModel):
    """Isi `ai_prediction_logs.details`."""

    favorita_store: int
    # Jumlah terjual per `horizon_days`, yang terakhir berakhir kemarin.
    history: list[float]
    usual: float
    drivers: list[ForecastDriver]


class Forecast(ForecastDetails):
    store_nbr: int
    branch_name: str
    family: str
    # Jumlah selama `horizon_days` ke depan, dan `history` yang terakhir.
    total: float
    previous: float | None
    # Selisih terhadap `previous`; None kalau yang terjual kurang dari satu per hari.
    change: float | None


class ForecastList(BaseModel):
    horizon_days: int
    # None selama batch belum pernah jalan.
    date_from: date | None
    date_to: date | None
    items: list[Forecast]


class AIModelMetricResponse(BaseModel):
    id: UUID
    store_nbr: int | None
    model_name: str
    metric_name: str
    metric_value: float
    evaluated_at: datetime

    model_config = ConfigDict(from_attributes=True)
