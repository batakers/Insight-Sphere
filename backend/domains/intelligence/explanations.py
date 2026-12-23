"""
Alasan di balik satu perkiraan (SPEC 4.7): seberapa besar setiap faktor menaikkan atau menurunkan
perkiraan hari ini dibanding perkiraan biasanya, yaitu rata-rata 28 hari sebelumnya.

Pengaruhnya dihitung dengan SHAP, dan jumlahnya selalu sama dengan selisih itu.
"""
import numpy as np
import pandas as pd

from domains.intelligence.feature_engineering import (
    SALES_FEATURES, SERIES, WEEKDAY_FEATURES, holiday_features, model_features, payday_features,
)
from domains.intelligence.model_files import HorizonModel


def factors(horizon: int) -> dict[str, list[str]]:
    """Kolom fitur yang dibaca sebagai satu alasan. `usual_sales` ikut penjualan."""
    return {
        "sales": ["usual_sales", *SALES_FEATURES], "holiday": holiday_features(horizon),
        "payday": payday_features(horizon), "weekday": WEEKDAY_FEATURES,
    }


def shown(horizon: int) -> dict[str, str]:
    """Angka yang disebut di kalimat alasannya."""
    return {
        "sales": "recent_sales", "holiday": f"holidays_next_{horizon}d", "payday": "days_since_payday",
        "weekday": "day_of_week",
    }


def _log_parts(model: HorizonModel, features: pd.DataFrame) -> pd.DataFrame:
    """Logaritma perkiraan, diurai per kolom. Kosong kalau 28 hari terakhir tidak terjual."""
    parts = model.tree.predict(model.matrix(features), pred_contribs=True).astype("float64")
    table = pd.DataFrame(parts, columns=[*model_features(model.horizon), "start"], index=features.index)
    usual = features["usual_sales"].where(features["usual_sales"] > 0)
    table.insert(0, "usual_sales", np.log(usual.astype("float64")))
    return table.where(usual.notna(), np.nan)


def explain(model: HorizonModel, rows: pd.DataFrame, before: pd.DataFrame) -> tuple[np.ndarray, pd.DataFrame]:
    """
    (perkiraan biasanya per hari, pengaruh setiap faktor per hari) untuk setiap baris `rows`.
    `before` berisi hari-hari sebelumnya dari deret yang sama.
    """
    now = _log_parts(model, rows)
    usual = _log_parts(model, before).groupby([before[key] for key in SERIES]).mean()
    usual = usual.reindex(pd.MultiIndex.from_frame(rows[SERIES])).set_axis(rows.index)
    usual = usual.fillna(now)  # deret baru: belum ada yang biasa

    log_now, log_usual = now.sum(axis=1).to_numpy(), usual.sum(axis=1).to_numpy()
    expected, change = np.exp(log_usual), log_now - log_usual
    # Berapa jumlah terjual untuk satu satuan log; 0 kalau tidak ada selisih.
    slope = np.divide(np.exp(log_now) - expected, change, out=np.zeros_like(change), where=np.abs(change) > 1e-9)
    slope[now["usual_sales"].isna()] = 0
    by_column = (now - usual).fillna(0).mul(slope, axis=0)
    effects = pd.DataFrame({name: by_column[columns].sum(axis=1) for name, columns in factors(model.horizon).items()})
    return np.where(usual["usual_sales"].isna(), 0, expected), effects
