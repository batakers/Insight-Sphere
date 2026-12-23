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


@dataclass
class HorizonModel:
    """Model Tweedie untuk satu jangka waktu. Jawabannya jumlah terjual per hari."""

    tree: xgb.Booster
    # Angka pengganti untuk kolom kategori: {"family": {"BEVERAGES": 1024.5, …}, …}.
    categories: dict[str, dict[str, float]]
    unknown: float

    def encode(self, features: pd.DataFrame) -> xgb.DMatrix:
        encoded = features.copy()
        for column, values in self.categories.items():
            encoded[column] = [values.get(str(value), self.unknown) for value in features[column]]
        return xgb.DMatrix(encoded.astype("float32"))

    def predict(self, features: pd.DataFrame) -> np.ndarray:
        return self.tree.predict(self.encode(features))

    def save(self, horizon: int, folder: Path = MODEL_DIR) -> None:
        self.tree.save_model(folder / f"tweedie_{horizon}d.ubj")
        tables = {"categories": self.categories, "unknown": self.unknown}
        (folder / f"tables_{horizon}d.json").write_text(json.dumps(tables), encoding="utf-8")


def load(horizon: int, folder: Path = MODEL_DIR) -> HorizonModel:
    tables = json.loads((folder / f"tables_{horizon}d.json").read_text(encoding="utf-8"))
    return HorizonModel(tree=xgb.Booster(model_file=folder / f"tweedie_{horizon}d.ubj"), **tables)


def version(folder: Path = MODEL_DIR) -> str:
    """Tanggal model dilatih."""
    trained = json.loads((folder / "metrics_aggressive.json").read_text(encoding="utf-8"))["created_at"]
    return f"favorita-{trained[:10]}"
