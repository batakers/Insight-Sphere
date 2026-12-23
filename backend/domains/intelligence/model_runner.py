"""
Batch AI demo (SPEC 4.7). Model yang dilatih dari data supermarket Favorita memperkirakan penjualan
per kelompok barang. Hasilnya contoh, bukan perkiraan untuk toko yang memakai aplikasi ini.

Data Favorita berhenti di Agustus 2017. Karena itu setiap hari batch memutar satu hari berikutnya dari
masa yang tidak ikut melatih model, lalu tanggal hasilnya digeser ke hari ini.
"""
import math
from datetime import date, timedelta

import pandas as pd
from sqlalchemy.orm import Session

from domains.dataset.models import HolidayEvent, OilPrice, SalesTransaction, Store
from domains.intelligence import model_files
from domains.intelligence.branch_mapping import map_predictions_to_branches
from domains.intelligence.feature_engineering import FEATURES, build_features
from domains.intelligence.models import AIPredictionLog

# Dua-duanya hari Senin, supaya hari dalam seminggu tetap cocok.
REPLAY_FROM = date(2016, 12, 12)
REPLAY_STARTED = date(2026, 12, 14)
# 31 minggu, lalu berulang. Setelah hari terakhirnya masih ada 28 hari data untuk menilai perkiraan.
REPLAY_DAYS = 217


def replay_day(today: date) -> date:
    """Tanggal di data Favorita yang diputar pada hari ini."""
    return REPLAY_FROM + timedelta(days=(today - REPLAY_STARTED).days % REPLAY_DAYS)


def favorita_features(db: Session) -> pd.DataFrame:
    """Fitur semua hari yang ada di database, atau tabel kosong kalau datanya belum dimuat."""
    sales = pd.DataFrame(
        db.query(
            SalesTransaction.date, SalesTransaction.store_nbr, SalesTransaction.family, SalesTransaction.sales,
            SalesTransaction.onpromotion,
        ).all(),
        columns=["date", "store_nbr", "family", "sales", "onpromotion"],
    )
    if sales.empty:
        return sales
    stores = pd.DataFrame(
        db.query(Store.store_nbr, Store.city, Store.state, Store.cluster, Store.type).all(),
        columns=["store_nbr", "city", "state", "cluster", "store_type"],
    )
    oil = pd.DataFrame(db.query(OilPrice.date, OilPrice.dcoilwtico).all(), columns=["date", "oil_price"])
    oil["oil_price"] = oil["oil_price"].astype("float64")
    holidays = [day for (day,) in db.query(HolidayEvent.date).filter(HolidayEvent.transferred.is_(False)).distinct()]
    for frame in (sales, oil):
        frame["date"] = pd.to_datetime(frame["date"])
    return build_features(sales, stores, oil, pd.Series(pd.to_datetime(holidays)))


def predict_day(features: pd.DataFrame, today: date) -> list[dict]:
    """Perkiraan 7, 14, 21, dan 28 hari ke depan untuk setiap toko Favorita dan kelompok barang."""
    past = features[features["date"] <= pd.Timestamp(replay_day(today))]
    # Favorita tutup di hari Natal dan Tahun Baru; pakai hari buka terakhir.
    rows = past[past["date"] == past["date"].max()]
    if rows.empty:
        return []
    version = model_files.version()
    predictions = []
    for horizon in model_files.HORIZONS:
        expected, upper = model_files.load(horizon).predict(rows[FEATURES])
        for store_nbr, family, mean, high in zip(rows["store_nbr"], rows["family"], expected, upper, strict=True):
            predictions.append({
                "store_nbr": int(store_nbr),
                "family": family,
                "predicted_for_date": today + timedelta(days=horizon),
                "prediction_type": "stock_demand",
                "predicted_value": float(mean),
                "recommended_stock": math.ceil(high * horizon),
                "safety_stock_buffer": float(high - mean),
                "safety_stock_source": "p85_quantile_regression",
                "reasoning_text": f"Perkiraan terjual {mean:.1f} per hari selama {horizon} hari ke depan.",
                "model_version": version,
                "horizon_days": horizon,
                "prediction_level": "family",
            })
    return predictions


def run_batch(db: Session, today: date) -> int:
    """Ganti semua perkiraan dengan yang baru. Jawabannya jumlah baris; 0 kalau data Favorita belum dimuat."""
    features = favorita_features(db)
    if features.empty:
        return 0
    rows = map_predictions_to_branches(db, predict_day(features, today))
    try:
        db.query(AIPredictionLog).delete()
        db.add_all(AIPredictionLog(**row) for row in rows)
        db.commit()
    except Exception:
        db.rollback()
        raise
    return len(rows)
