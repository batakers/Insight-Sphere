"""
Model Favorita dan file-nya: satu file XGBoost (`.ubj`) per jangka waktu, dan `info.json` tentang latihannya.
Dibuat oleh `scripts/train_favorita.py`.
"""
import json
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import pandas as pd
import xgboost as xgb

from domains.intelligence.feature_engineering import model_features

MODEL_DIR = Path(__file__).parent / "favorita_model"


@dataclass
class HorizonModel:
    """Menebak logaritma dari (rata-rata terjual per hari nanti ÷ biasanya)."""

    horizon: int
    tree: xgb.Booster

    def matrix(self, features: pd.DataFrame) -> xgb.DMatrix:
        return xgb.DMatrix(features[model_features(self.horizon)].astype("float32"))

    def predict(self, features: pd.DataFrame) -> np.ndarray:
        """Terjual per hari. 0 kalau 28 hari terakhir tidak terjual sama sekali."""
        return np.exp(self.tree.predict(self.matrix(features))) * features["usual_sales"].fillna(0).to_numpy()

    def save(self, folder: Path = MODEL_DIR) -> None:
        self.tree.save_model(folder / f"{self.horizon}d.ubj")


def load(horizon: int, folder: Path = MODEL_DIR) -> HorizonModel:
    return HorizonModel(horizon, xgb.Booster(model_file=folder / f"{horizon}d.ubj"))


def version(folder: Path = MODEL_DIR) -> str:
    """Tanggal model dilatih."""
    return f"favorita-{json.loads((folder / 'info.json').read_text(encoding='utf-8'))['trained_at']}"
