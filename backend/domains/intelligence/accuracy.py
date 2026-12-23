"""
Akurasi model demo (SPEC 4.7), diukur di seluruh masa yang diputar batch. Masa itu tidak ikut melatih
model. Pembandingnya cara paling sederhana: rata-rata 28 hari terakhir.
"""
import numpy as np
import pandas as pd

from domains.intelligence import model_files
from domains.intelligence.feature_engineering import FEATURES, SERIES
from domains.intelligence.schemas import HORIZONS

USUAL_DAYS = 28


def _scores(forecast: np.ndarray, sold: np.ndarray) -> dict[str, float]:
    miss = np.abs(forecast - sold)
    return {
        "wape": round(float(miss.sum() / sold.sum()), 4),
        "mae": round(float(miss.mean()), 2),
        "bias": round(float((forecast.sum() - sold.sum()) / sold.sum()), 4),
        "r2": round(float(1 - ((forecast - sold) ** 2).sum() / ((sold - sold.mean()) ** 2).sum()), 4),
    }


def measure(features: pd.DataFrame, first_day: pd.Timestamp, days: int) -> list[dict]:
    """Satu hasil per jangka waktu untuk perkiraan yang dibuat di `days` hari mulai `first_day`."""
    if features.empty:
        return []
    calendar = pd.date_range(features["date"].min(), features["date"].max())
    daily = features.pivot(index=SERIES, columns="date", values="sales").reindex(columns=calendar).fillna(0)
    # total[deret, n] = terjual selama n hari pertama; hari tutup dihitung 0.
    total = np.pad(daily.to_numpy(dtype="float64").cumsum(axis=1), ((0, 0), (1, 0)))
    made = features["date"].between(first_day, first_day + pd.Timedelta(days=days - 1))
    rows = features[made & (features["date"] >= calendar[0] + pd.Timedelta(days=USUAL_DAYS))]
    results = []
    for horizon in HORIZONS:
        known = rows[rows["date"] + pd.Timedelta(days=horizon) <= calendar[-1]]
        if known.empty:
            continue
        line = daily.index.get_indexer(pd.MultiIndex.from_frame(known[SERIES]))
        day = (known["date"] - calendar[0]).dt.days.to_numpy()
        sold = (total[line, day + 1 + horizon] - total[line, day + 1]) / horizon
        usual = (total[line, day] - total[line, day - USUAL_DAYS]) / USUAL_DAYS
        results.append({
            "horizon_days": horizon,
            **_scores(model_files.load(horizon).predict(known[FEATURES]), sold),
            "usual_wape": _scores(usual, sold)["wape"],
            "forecasts": len(known),
        })
    return results
