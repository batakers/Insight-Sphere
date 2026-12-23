"""
Intelligence Service — Business Logic Layer.
Perkiraan AI demo dan catatan batchnya (SPEC 4.7).
"""
from datetime import timedelta
from typing import Optional

from sqlalchemy.orm import Session

from core import clock
from domains.intelligence import repository as intel_repo
from domains.intelligence.schemas import BatchList, Forecast, ForecastList
from domains.inventory.product_import import book_bytes, new_book, write_text
from domains.settings import repository as settings_repo

# Sekitar tiga bulan batch malam.
BATCH_LIMIT = 100

_FILE_HEADERS = [
    "Kelompok barang (data Favorita)", "Cabang", "Toko Favorita", "Terjual sebelumnya", "Perkiraan", "Perubahan %",
]


def _forecast(row, horizon_days: int) -> Forecast:
    total = row.predicted_value * horizon_days
    history = row.details["history"]
    previous = history[-1] if history else None
    # Kelompok yang hampir tidak terjual membuat persennya melonjak tanpa arti.
    comparable = previous is not None and previous >= horizon_days
    return Forecast(
        store_nbr=row.store_nbr, branch_name=row.branch_name, family=row.family, total=round(total, 1),
        previous=previous, change=round(total / previous - 1, 4) if comparable else None, **row.details,
    )


def list_forecasts(db: Session, horizon_days: int, store_nbr: Optional[int] = None) -> ForecastList:
    """Perubahan terbesar di atas."""
    rows = intel_repo.list_forecasts(db, horizon_days, store_nbr)
    items = [_forecast(row, horizon_days) for row in rows]
    items.sort(key=lambda item: (item.change is None, -abs(item.change or 0), item.family, item.store_nbr))
    last = max((row.predicted_for_date for row in rows), default=None)
    accuracy = next((row for row in intel_repo.latest_accuracy(db) if row["horizon_days"] == horizon_days), None)
    return ForecastList(
        horizon_days=horizon_days, items=items, date_to=last, accuracy=accuracy,
        date_from=last - timedelta(days=horizon_days - 1) if last else None,
    )


def forecast_file(db: Session, horizon_days: int, store_nbr: Optional[int] = None) -> bytes:
    """Perkiraan yang sama sebagai Excel."""
    book = new_book(_FILE_HEADERS)
    sheet = book.active
    sheet.title = f"Model demo {horizon_days} hari"
    for number, item in enumerate(list_forecasts(db, horizon_days, store_nbr).items, start=2):
        change = round(item.change * 100, 1) if item.change is not None else None
        values = [item.family, item.branch_name, item.favorita_store, item.previous, item.total, change]
        for column, value in enumerate(values, start=1):
            cell = sheet.cell(row=number, column=column)
            if isinstance(value, str):
                write_text(cell, value)
            else:
                cell.value = value
    return book_bytes(book)


def list_batches(db: Session) -> BatchList:
    """Riwayat batch malam, akurasi terakhir, dan berapa lama penjualan toko sudah tercatat."""
    first = None if settings_repo.is_demo(db) else intel_repo.first_sale_day(db)
    months = (clock.today_wib() - first).days // 30 if first else 0
    return BatchList(
        runs=intel_repo.list_batches(db, BATCH_LIMIT), accuracy=intel_repo.latest_accuracy(db),
        shop_months=None if settings_repo.is_demo(db) else months,
    )
