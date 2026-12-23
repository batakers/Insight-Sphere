"""Muat data latih Favorita (Kaggle) yang dibutuhkan demo AI. Cukup sekali per database.

Pemakaian, dari folder `backend/`:

    python -m scripts.load_favorita store-sales-time-series-forecasting

Datanya diunduh sendiri dari Kaggle ("Store Sales - Time Series Forecasting") dan tidak boleh masuk repo.
Hanya untuk database yang ditandai demo. Isi lama tabel data latih diganti; data toko tidak disentuh.
"""
import argparse
import sys
from datetime import date
from pathlib import Path

import pandas as pd
from sqlalchemy import insert
from sqlalchemy.orm import Session

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from core.database import SessionLocal  # noqa: E402
from domains.dataset.models import HolidayEvent, OilPrice, SalesTransaction, Store  # noqa: E402
from domains.settings import repository as settings_repo  # noqa: E402
from scripts.demo import reset  # noqa: E402,F401  (memuat semua model tabel)

# Satu toko Favorita untuk setiap cabang demo.
STORES = (1, 2, 3)
# Empat kali 28 hari sebelum hari pertama yang diputar batch, untuk grafik riwayatnya.
FIRST_DAY = date(2016, 8, 15)
FILES = ("train.csv", "stores.csv", "oil.csv", "holidays_events.csv")
BATCH = 1000


def _read(folder: Path, name: str, **options) -> pd.DataFrame:
    frame = pd.read_csv(folder / name, **options)
    if "date" in frame:
        frame["date"] = pd.to_datetime(frame["date"]).dt.date
        frame = frame[frame["date"] >= FIRST_DAY]
    return frame


def _records(frame: pd.DataFrame) -> list[dict]:
    return frame.astype(object).where(frame.notna(), None).to_dict("records")


def load(db: Session, folder: Path) -> dict[str, int]:
    """Jawabannya jumlah baris per tabel."""
    sales = _read(folder, "train.csv").rename(columns={"id": "kaggle_id"})
    stores = _read(folder, "stores.csv")
    rows = {
        # Cabang bisa merujuk ke tabel ini, jadi baris lamanya dibiarkan.
        Store: _records(stores[~stores["store_nbr"].isin([nbr for (nbr,) in db.query(Store.store_nbr)])]),
        SalesTransaction: _records(sales[sales["store_nbr"].isin(STORES)]),
        OilPrice: _records(_read(folder, "oil.csv")),
        HolidayEvent: _records(_read(folder, "holidays_events.csv")),
    }
    try:
        for table in (SalesTransaction, OilPrice, HolidayEvent):
            db.query(table).delete()
        for table, records in rows.items():
            for start in range(0, len(records), BATCH):
                db.execute(insert(table), records[start:start + BATCH])
        db.commit()
    except Exception:
        db.rollback()
        raise
    return {table.__tablename__: len(records) for table, records in rows.items()}


def main(arguments: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m scripts.load_favorita", description="Data Favorita untuk demo AI.")
    parser.add_argument("folder", type=Path, help="folder berisi " + ", ".join(FILES))
    folder = parser.parse_args(arguments).folder
    with SessionLocal() as db:
        if not settings_repo.is_demo(db):
            print("Database ini tidak ditandai sebagai demo, jadi tidak ada yang dimuat.", file=sys.stderr)
            return 1
        missing = [name for name in FILES if not (folder / name).is_file()]
        if missing:
            print(f"File ini tidak ada di {folder}: {', '.join(missing)}", file=sys.stderr)
            return 1
        for name, count in load(db, folder).items():
            print(f"  {name}: {count}")
    print("Data Favorita siap. Jalankan scripts.demo_data, lalu scripts.ai_batch.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
