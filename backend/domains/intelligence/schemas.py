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


class HorizonAccuracy(BaseModel):
    """Hasil uji satu jangka waktu, dari `accuracy.measure`."""

    horizon_days: int
    # Rata-rata meleset dibanding jumlah terjual (WAPE); 0.14 = 14%.
    wape: float
    # WAPE kalau hanya memakai rata-rata 28 hari terakhir.
    usual_wape: float
    mae: float
    # Di atas nol berarti perkiraannya kebanyakan.
    bias: float
    r2: float
    forecasts: int


class ForecastList(BaseModel):
    horizon_days: int
    # None selama batch belum pernah jalan.
    date_from: date | None
    date_to: date | None
    accuracy: HorizonAccuracy | None
    items: list[Forecast]


class BatchRun(BaseModel):
    id: UUID
    started_at: datetime
    finished_at: datetime
    trigger: Literal["schedule", "manual"]
    error: str | None
    log_url: str | None
    model_version: str | None
    replayed_day: date | None
    forecasts: int
    branches: int

    model_config = ConfigDict(from_attributes=True)


class BatchList(BaseModel):
    # Terbaru di atas.
    runs: list[BatchRun]
    # Dari batch terakhir yang berhasil.
    accuracy: list[HorizonAccuracy]
    # Masa penjualan toko yang sudah terkumpul, dalam bulan. None di database demo.
    shop_months: int | None
