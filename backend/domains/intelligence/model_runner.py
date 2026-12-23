"""
Batch AI demo (SPEC 4.7). Model yang dilatih dari data supermarket Favorita memperkirakan penjualan
per kelompok barang. Hasilnya contoh, bukan perkiraan untuk toko yang memakai aplikasi ini.

Data Favorita berhenti di Agustus 2017. Karena itu setiap hari batch memutar satu hari berikutnya dari
masa yang tidak ikut melatih model, lalu tanggal hasilnya digeser ke hari ini.
"""
import logging
from datetime import date, timedelta
from typing import Optional

import numpy as np
import pandas as pd
from sqlalchemy.orm import Session

from core import clock
from domains.dataset.models import HolidayEvent, OilPrice, SalesTransaction, Store
from domains.intelligence import model_files
from domains.intelligence.accuracy import USUAL_DAYS, measure
from domains.intelligence.branch_mapping import map_predictions_to_branches
from domains.intelligence.explanations import OTHER, SHOWN, explain
from domains.intelligence.feature_engineering import FEATURES, SERIES, build_features
from domains.intelligence.models import AIBatchRun, AIPredictionLog
from domains.intelligence.schemas import HORIZONS

# Dua-duanya hari Senin, supaya hari dalam seminggu tetap cocok.
REPLAY_FROM = date(2016, 12, 12)
REPLAY_STARTED = date(2026, 12, 14)
# 31 minggu, lalu berulang. Setelah hari terakhirnya masih ada 28 hari data untuk menilai perkiraan.
REPLAY_DAYS = 217
# Jumlah batang di grafik riwayat.
HISTORY_WINDOWS = 4

logger = logging.getLogger(__name__)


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


def _daily_sales(past: pd.DataFrame, rows: pd.DataFrame, day: pd.Timestamp) -> np.ndarray:
    """Terjual per hari sampai kemarin, satu baris per baris `rows`. Hari tutup dihitung 0."""
    first = max(past["date"].min(), day - timedelta(days=max(HORIZONS) * HISTORY_WINDOWS))
    days = pd.date_range(first, day - timedelta(days=1))
    table = past.pivot(index=SERIES, columns="date", values="sales").reindex(columns=days).fillna(0)
    return table.loc[pd.MultiIndex.from_frame(rows[SERIES])].to_numpy(dtype="float64")


def _number(value: float) -> float | None:
    return None if pd.isna(value) else round(float(value), 2)


def _drivers(effects: pd.Series, now: pd.Series, usual: pd.Series) -> list[dict]:
    """Faktor dengan pengaruh terbesar di atas; gabungan faktor lain selalu paling bawah."""
    drivers = [
        {
            "factor": factor,
            "effect": round(float(effect), 3),
            "now": _number(now[SHOWN[factor]]) if factor in SHOWN else None,
            "usual": _number(usual[SHOWN[factor]]) if factor in SHOWN else None,
        }
        for factor, effect in effects.items()
    ]
    return sorted(drivers, key=lambda driver: (driver["factor"] == OTHER, -abs(driver["effect"])))


def predict_day(features: pd.DataFrame, today: date) -> list[dict]:
    """Perkiraan 7, 14, 21, dan 28 hari ke depan untuk setiap toko Favorita dan kelompok barang."""
    past = features[features["date"] <= pd.Timestamp(replay_day(today))]
    # Favorita tutup di hari Natal dan Tahun Baru; pakai hari buka terakhir.
    day = past["date"].max()
    rows = past[past["date"] == day].reset_index(drop=True)
    if rows.empty:
        return []
    before = past[(past["date"] < day) & (past["date"] >= day - timedelta(days=USUAL_DAYS))].reset_index(drop=True)
    sold = _daily_sales(past, rows, day)
    shown = rows[list(SHOWN.values())]
    usual_shown = before.groupby(SERIES)[list(shown)].mean().reindex(pd.MultiIndex.from_frame(rows[SERIES]))
    version = model_files.version()
    predictions = []
    for horizon in HORIZONS:
        model = model_files.load(horizon)
        expected = model.predict(rows[FEATURES])
        usual, effects = explain(model, rows, before)
        windows = min(HISTORY_WINDOWS, sold.shape[1] // horizon)
        history = sold[:, sold.shape[1] - windows * horizon:].reshape(len(rows), windows, horizon).sum(axis=2)
        for index, (store_nbr, family) in enumerate(zip(rows["store_nbr"], rows["family"], strict=True)):
            sums = [round(float(total), 1) for total in history[index]]
            predictions.append({
                "store_nbr": int(store_nbr),
                "family": family,
                "predicted_for_date": today + timedelta(days=horizon),
                "prediction_type": "stock_demand",
                "predicted_value": float(expected[index]),
                "reasoning_text": (
                    f"Perkiraan terjual {expected[index] * horizon:.0f} dalam {horizon} hari, "
                    f"dibanding {sum(sums[-1:]):.0f} dalam {horizon} hari terakhir."
                ),
                "model_version": version,
                "horizon_days": horizon,
                "prediction_level": "family",
                "details": {
                    "favorita_store": int(store_nbr),
                    "history": sums,
                    "usual": round(float(usual[index]), 3),
                    "drivers": _drivers(effects.iloc[index], shown.iloc[index], usual_shown.iloc[index]),
                },
            })
    return predictions


def run_batch(db: Session, today: date) -> Optional[AIBatchRun]:
    """
    Ganti semua perkiraan dengan yang baru dan ukur akurasinya. Jawabannya catatan batch yang belum
    disimpan, tanpa jam dan pemicu; None kalau data Favorita belum dimuat.
    """
    features = favorita_features(db)
    if features.empty:
        return None
    rows = map_predictions_to_branches(db, predict_day(features, today))
    db.query(AIPredictionLog).delete()
    db.add_all(AIPredictionLog(**row) for row in rows)
    db.flush()
    return AIBatchRun(
        model_version=model_files.version(), replayed_day=replay_day(today), forecasts=len(rows),
        branches=len({row["store_nbr"] for row in rows}),
        accuracy=measure(features, pd.Timestamp(REPLAY_FROM), REPLAY_DAYS),
    )


def record_batch(db: Session, trigger: str, log_url: Optional[str] = None) -> Optional[AIBatchRun]:
    """Jalankan batch dan catat hasilnya, juga kalau gagal. None kalau tidak ada yang dihitung."""
    started = clock.now_wib()
    try:
        run = run_batch(db, started.date())
        if run is None:
            return None
    except Exception as error:
        db.rollback()
        logger.exception("Batch AI gagal")
        run = AIBatchRun(error=f"{type(error).__name__}: {error}".splitlines()[0][:300])
    run.started_at, run.finished_at, run.trigger, run.log_url = started, clock.now_wib(), trigger, log_url
    db.add(run)
    db.commit()
    return run
