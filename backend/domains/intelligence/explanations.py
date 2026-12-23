"""
Alasan di balik satu perkiraan (SPEC 4.7): seberapa besar setiap faktor menaikkan atau menurunkan
perkiraan hari ini dibanding perkiraan biasanya, yaitu rata-rata 28 hari sebelumnya.

Pengaruhnya dihitung dengan SHAP, dan jumlahnya selalu sama dengan selisih itu.
"""
import numpy as np
import pandas as pd

from domains.intelligence.feature_engineering import FEATURES, SERIES
from domains.intelligence.model_files import HorizonModel

# Kolom fitur yang dibaca sebagai satu alasan. Kolom lain (toko, kota, kelompok barang) masuk "other".
FACTORS = {
    "sales": [name for name in FEATURES if name.startswith(("rolling_", "lag_"))],
    "holiday": ["is_holiday_or_event", "days_to_next_holiday"],
    "payday": ["days_since_payday", "is_month_end"],
    "weekday": ["day_of_week", "is_weekend"],
    "promo": ["onpromotion"],
    "oil": ["oil_price"],
}
OTHER = "other"
# Angka yang disebut di kalimat alasannya.
SHOWN = {
    "sales": "rolling_7d_sales", "holiday": "days_to_next_holiday", "payday": "days_since_payday",
    "weekday": "day_of_week", "promo": "onpromotion", "oil": "oil_price",
}


def explain(model: HorizonModel, rows: pd.DataFrame, before: pd.DataFrame) -> tuple[np.ndarray, pd.DataFrame]:
    """
    (perkiraan biasanya per hari, pengaruh setiap faktor per hari) untuk setiap baris `rows`.
    `before` berisi hari-hari sebelumnya dari deret yang sama.
    """
    # Model ini bekerja dalam logaritma: jumlah pengaruh semua fitur adalah log perkiraannya.
    parts = model.tree.predict(model.encode(rows[FEATURES]), pred_contribs=True).astype("float64")
    parts_before = model.tree.predict(model.encode(before[FEATURES]), pred_contribs=True).astype("float64")
    usual_parts = pd.DataFrame(parts_before).groupby([before[key].to_numpy() for key in SERIES]).mean()
    usual_parts = usual_parts.reindex(pd.MultiIndex.from_frame(rows[SERIES])).to_numpy()
    usual_parts = np.where(np.isnan(usual_parts), parts, usual_parts)  # deret baru: belum ada yang biasa

    log_now, log_usual = parts.sum(axis=1), usual_parts.sum(axis=1)
    usual, change = np.exp(log_usual), log_now - log_usual
    # Berapa jumlah terjual untuk satu satuan log; 0 kalau tidak ada selisih.
    slope = np.divide(np.exp(log_now) - usual, change, out=np.zeros_like(change), where=np.abs(change) > 1e-9)
    by_feature = pd.DataFrame((parts - usual_parts)[:, :-1] * slope[:, None], columns=FEATURES)
    by_factor = pd.DataFrame({factor: by_feature[columns].sum(axis=1) for factor, columns in FACTORS.items()})
    by_factor[OTHER] = by_feature.sum(axis=1) - by_factor.sum(axis=1)
    return usual, by_factor
