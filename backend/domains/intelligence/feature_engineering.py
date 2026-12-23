"""
Fitur model Favorita. Skrip latihan dan batch malam memakai fungsi yang sama, supaya model membaca
angka yang dihitung dengan cara yang sama seperti saat dilatih.

Model menebak berapa kali lipat penjualan nanti dibanding biasanya (rata-rata 28 hari terakhir).
Karena itu semua fitur penjualan juga ditulis sebagai kelipatan dari angka itu.
"""
import numpy as np
import pandas as pd

from domains.intelligence.schemas import HORIZONS

SERIES = ["store_nbr", "family"]
USUAL_DAYS = 28
NO_HOLIDAY = 30
# Penjualan yang melonjak lebih dari ini dianggap sama saja.
MAX_RATIO = 20

LAGS = (1, 2, 3, 7, 14, 30)
AVERAGES = ((7, 1), (14, 3), (30, 7))  # (hari, paling sedikit hari yang ada)
SALES_FEATURES = [
    *(f"ratio_average_{days}d" for days, _ in AVERAGES), "ratio_spread_7d", *(f"ratio_lag_{lag}" for lag in LAGS),
]
WEEKDAY_FEATURES = ["day_of_week", "is_weekend"]


def holiday_features(horizon: int) -> list[str]:
    return ["is_holiday", "days_to_next_holiday", "holidays_past_28d", f"holidays_next_{horizon}d"]


def payday_features(horizon: int) -> list[str]:
    return ["days_since_payday", "is_month_end", "paydays_past_28d", f"paydays_next_{horizon}d"]


def model_features(horizon: int) -> list[str]:
    """Kolom untuk model satu jangka waktu. Libur dan gajian yang akan datang sudah diketahui dari kalender."""
    return [*SALES_FEATURES, *WEEKDAY_FEATURES, *holiday_features(horizon), *payday_features(horizon)]


def _calendar(first: pd.Timestamp, last: pd.Timestamp, holidays: pd.Series) -> pd.DataFrame:
    """Satu baris per tanggal. Gajian di Ekuador tanggal 15 dan hari terakhir bulan."""
    ends = max(HORIZONS)
    days = pd.DataFrame({"date": pd.date_range(first - pd.Timedelta(days=USUAL_DAYS), last + pd.Timedelta(days=ends))})
    date = days["date"].dt
    days["day_of_week"] = date.weekday
    days["is_weekend"] = date.weekday >= 5
    days["is_month_end"] = date.is_month_end
    days["is_holiday"] = days["date"].isin(holidays)
    payday = (date.day == 15) | date.is_month_end
    days["days_since_payday"] = date.day.where(date.day < 15, date.day - 15).mask(payday, 0)

    coming = pd.DataFrame({"date": np.sort(holidays.unique())}, dtype=days["date"].dtype)
    ahead = pd.merge_asof(days[["date"]], coming.assign(holiday=coming["date"]), on="date", direction="forward")
    days["days_to_next_holiday"] = (
        (ahead["holiday"] - ahead["date"]).dt.days.fillna(NO_HOLIDAY).clip(upper=NO_HOLIDAY)
    )
    for name, marked in (("holidays", days["is_holiday"]), ("paydays", payday)):
        # counted[n] = jumlahnya di n hari pertama
        counted = np.concatenate([[0], marked.to_numpy(dtype="int64").cumsum()])
        row = np.arange(len(days))
        days[f"{name}_past_28d"] = counted[row] - counted[np.maximum(row - USUAL_DAYS, 0)]
        for horizon in HORIZONS:
            days[f"{name}_next_{horizon}d"] = counted[np.minimum(row + 1 + horizon, len(days))] - counted[row + 1]
    return days


def build_features(sales: pd.DataFrame, holidays: pd.Series) -> pd.DataFrame:
    """
    Satu baris per toko, kelompok barang, dan tanggal, urut seperti itu. Baris sebelum penjualan
    pertama dibuang. Fitur penjualan hanya memakai hari-hari sebelumnya. `holidays`: libur nasional.
    """
    first_sale = sales[sales["sales"] > 0].groupby(SERIES)["date"].min().rename("first_sale")
    rows = sales.merge(first_sale.reset_index(), on=SERIES)
    rows = rows.loc[rows["date"] >= rows["first_sale"], ["date", *SERIES, "sales"]]
    if rows.empty:
        return rows
    rows = rows.merge(_calendar(rows["date"].min(), rows["date"].max(), holidays), on="date")
    rows = rows.sort_values([*SERIES, "date"], ignore_index=True)

    sold = rows.groupby(SERIES)["sales"]

    def average(days: int, least: int) -> pd.Series:
        return sold.transform(lambda x: x.shift(1).rolling(days, min_periods=least).mean())

    rows["usual_sales"] = average(USUAL_DAYS, 7)
    rows["recent_sales"] = average(7, 1)
    base = rows["usual_sales"].where(rows["usual_sales"] > 0)
    for days, least in AVERAGES:
        rows[f"ratio_average_{days}d"] = average(days, least) / base
    rows["ratio_spread_7d"] = sold.transform(lambda x: x.shift(1).rolling(7, min_periods=2).std()) / base
    for lag in LAGS:
        rows[f"ratio_lag_{lag}"] = sold.shift(lag) / base
    rows[SALES_FEATURES] = rows[SALES_FEATURES].clip(0, MAX_RATIO).astype("float32")
    return rows
