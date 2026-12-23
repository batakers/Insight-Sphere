"""
File model Favorita. Pohonnya memakai format asli XGBoost dan sisanya JSON, supaya tetap terbaca
walaupun versi scikit-learn atau category_encoders berubah.
"""
import json
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import pandas as pd
import xgboost as xgb

MODEL_DIR = Path(__file__).parent / "artifacts_aggressive"
HORIZONS = (7, 14, 21, 28)
TREES = ("huber", "tweedie", "quantile_p85")


@dataclass
class HorizonModel:
    """Model untuk satu jangka waktu. Semua jawabannya jumlah terjual per hari."""

    trees: dict[str, xgb.Booster]
    # Angka pengganti untuk kolom kategori: {"family": {"BEVERAGES": 1024.5, …}, …}.
    categories: dict[str, dict[str, float]]
    unknown: float
    # Kurva kalibrasi: titik x dan y yang dihubungkan garis lurus.
    curve: tuple[list[float], list[float]]

    def encode(self, features: pd.DataFrame) -> xgb.DMatrix:
        encoded = features.copy()
        for column, values in self.categories.items():
            encoded[column] = [values.get(str(value), self.unknown) for value in features[column]]
        return xgb.DMatrix(encoded.astype("float32"))

    def predict(self, features: pd.DataFrame) -> tuple[np.ndarray, np.ndarray]:
        """(perkiraan, batas atas 85%) untuk setiap baris."""
        matrix = self.encode(features)
        huber, tweedie, upper = (np.clip(self.trees[name].predict(matrix), 0, None) for name in TREES)
        expected = np.clip(np.interp((huber + tweedie) / 2, *self.curve), 0, None)
        return expected, np.maximum(expected, upper)

    def save(self, horizon: int, folder: Path = MODEL_DIR) -> None:
        for name, tree in self.trees.items():
            tree.save_model(folder / f"{name}_{horizon}d.ubj")
        tables = {"categories": self.categories, "unknown": self.unknown, "curve": self.curve}
        (folder / f"tables_{horizon}d.json").write_text(json.dumps(tables), encoding="utf-8")


def load(horizon: int, folder: Path = MODEL_DIR) -> HorizonModel:
    tables = json.loads((folder / f"tables_{horizon}d.json").read_text(encoding="utf-8"))
    return HorizonModel(
        trees={name: xgb.Booster(model_file=folder / f"{name}_{horizon}d.ubj") for name in TREES},
        categories=tables["categories"], unknown=tables["unknown"], curve=tuple(tables["curve"]),
    )


def version(folder: Path = MODEL_DIR) -> str:
    """Tanggal model dilatih."""
    trained = json.loads((folder / "metrics_aggressive.json").read_text(encoding="utf-8"))["created_at"]
    return f"favorita-{trained[:10]}"
