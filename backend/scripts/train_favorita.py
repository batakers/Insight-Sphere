"""Latih model demo dari data Favorita (Kaggle), lalu ukur di masa yang tidak ikut dilatih.

Pemakaian, dari folder `backend/`:

    python -m scripts.train_favorita store-sales-time-series-forecasting [--device cuda]

Desain dan jumlah pohonnya dipilih dari masa validasi (1 Juli sampai 13 November 2016), bukan dari masa uji.
"""
import argparse
import json
import sys
import time
from datetime import date
from pathlib import Path

import numpy as np
import pandas as pd
import xgboost as xgb

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from domains.intelligence.accuracy import measure  # noqa: E402
from domains.intelligence.feature_engineering import SERIES, build_features, model_features  # noqa: E402
from domains.intelligence.model_files import MODEL_DIR, HorizonModel  # noqa: E402
from domains.intelligence.model_runner import REPLAY_DAYS, REPLAY_FROM  # noqa: E402
from domains.intelligence.schemas import HORIZONS  # noqa: E402

FIRST_DAY = "2014-01-01"
ROUNDS = 200
PARAMS = {
    # Selisih mutlak dari logaritma: yang dikejar perkiraan tengah, sama seperti ukuran WAPE.
    "objective": "reg:absoluteerror", "max_depth": 6, "learning_rate": 0.04, "subsample": 0.85,
    "colsample_bytree": 0.85, "tree_method": "hist", "seed": 42,
}
# Kelipatan di luar batas ini (barang habis, borongan) tidak dikejar model.
RATIO_LIMITS = (0.05, 5)


def next_average(sales: pd.Series, days: int) -> pd.Series:
    """Rata-rata `days` hari SESUDAH setiap baris, tanpa hari itu sendiri. Kosong kalau harinya belum lengkap."""
    return sales[::-1].shift(1).rolling(days).mean()[::-1]


def read(folder: Path) -> pd.DataFrame:
    sales = pd.read_csv(folder / "train.csv", usecols=["date", *SERIES, "sales"], dtype={"sales": "float32"})
    sales = sales[sales["date"] >= FIRST_DAY]
    holidays = pd.read_csv(folder / "holidays_events.csv")
    national = holidays[(holidays["locale"] == "National") & ~holidays["transferred"]]
    sales["date"] = pd.to_datetime(sales["date"])
    return build_features(sales, pd.Series(pd.to_datetime(national["date"].unique())))


def fit(features: pd.DataFrame, horizon: int, device: str) -> HorizonModel:
    """Hanya hari yang seluruh `horizon` hari sesudahnya masih sebelum masa uji."""
    ahead = features.groupby(SERIES)["sales"].transform(lambda x: next_average(x, horizon))
    known = (features["date"] < pd.Timestamp(REPLAY_FROM) - pd.Timedelta(days=horizon)) & ahead.notna()
    rows = features[known & (features["usual_sales"] > 0) & features["ratio_lag_30"].notna()]
    target = np.log((ahead[rows.index] / rows["usual_sales"]).clip(*RATIO_LIMITS))
    data = xgb.QuantileDMatrix(
        rows[model_features(horizon)].astype("float32"), target, weight=rows["usual_sales"].to_numpy()
    )
    return HorizonModel(horizon, xgb.train({**PARAMS, "device": device}, data, ROUNDS))


def main(arguments: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m scripts.train_favorita", description="Latih model demo AI.")
    parser.add_argument("folder", type=Path, help="folder data Kaggle")
    parser.add_argument("--device", default="cpu", choices=("cpu", "cuda"))
    options = parser.parse_args(arguments)
    started = time.monotonic()
    features = read(options.folder)
    print(f"{len(features)} baris fitur dalam {time.monotonic() - started:.0f} detik.")
    MODEL_DIR.mkdir(exist_ok=True)
    for horizon in HORIZONS:
        fit(features, horizon, options.device).save()
        print(f"  {horizon} hari: {time.monotonic() - started:.0f} detik")
    # Uji di semua toko; batch malam mengukur ulang untuk toko demo saja.
    recent = features[features["date"] >= pd.Timestamp(REPLAY_FROM) - pd.Timedelta(days=60)]
    accuracy = measure(recent, pd.Timestamp(REPLAY_FROM), REPLAY_DAYS)
    info = {
        "trained_at": date.today().isoformat(), "trained_before": REPLAY_FROM.isoformat(),
        "stores": int(features["store_nbr"].nunique()), "accuracy_all_stores": accuracy,
    }
    (MODEL_DIR / "info.json").write_text(json.dumps(info, indent=2) + "\n", encoding="utf-8")
    for row in accuracy:
        print(f"  {row['horizon_days']:>2} hari: meleset {row['wape']:.1%}, rata-rata 4 minggu {row['usual_wape']:.1%}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
