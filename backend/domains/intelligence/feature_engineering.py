"""
Fitur model Favorita. Skrip latihan dan batch malam memakai fungsi yang sama, supaya model membaca
angka yang dihitung dengan cara yang sama seperti saat dilatih.
"""
import pandas as pd

FEATURES = [
    "store_nbr", "family", "city", "state", "cluster", "store_type",
    "rolling_7d_sales", "rolling_14d_sales", "rolling_30d_sales", "rolling_7d_std",
    "is_weekend", "days_since_payday", "onpromotion",
    "lag_1", "lag_2", "lag_3", "lag_7", "lag_14", "lag_30",
    "day_of_week", "is_month_end", "is_holiday_or_event", "days_to_next_holiday", "oil_price",
]
SERIES = ["store_nbr", "family"]
FAR_HOLIDAY = 30


def _days_since_payday(day: pd.Timestamp) -> int:
    """Gajian di Ekuador tanggal 15 dan hari terakhir bulan."""
    if day.day == 15 or day.is_month_end:
        return 0
    return day.day if day.day < 15 else day.day - 15


def _calendar(dates: pd.Series, holidays: pd.Series) -> pd.DataFrame:
    """Satu baris per tanggal."""
    calendar = pd.DataFrame({"date": sorted(dates.unique())})
    day = calendar["date"].dt
    calendar["is_weekend"] = day.weekday >= 5
    calendar["day_of_week"] = day.weekday.astype("int8")
    calendar["is_month_end"] = day.is_month_end
    calendar["days_since_payday"] = calendar["date"].map(_days_since_payday).astype("int16")
    calendar["is_holiday_or_event"] = calendar["date"].isin(holidays)
    coming = pd.DataFrame({"date": sorted(holidays.unique())}, dtype=calendar["date"].dtype)
    coming["holiday"] = coming["date"]
    ahead = pd.merge_asof(calendar[["date"]], coming, on="date", direction="forward")
    days = (ahead["holiday"] - ahead["date"]).dt.days
    calendar["days_to_next_holiday"] = days.fillna(FAR_HOLIDAY).clip(upper=FAR_HOLIDAY).astype("int16")
    return calendar


def build_features(sales: pd.DataFrame, stores: pd.DataFrame, oil: pd.DataFrame, holidays: pd.Series) -> pd.DataFrame:
    """
    Satu baris per toko, kelompok barang, dan tanggal, urut seperti itu. Baris sebelum penjualan
    pertama dibuang. Fitur penjualan hanya memakai hari-hari sebelumnya.
    """
    first_sale = sales[sales["sales"] > 0].groupby(SERIES, observed=True)["date"].min().rename("first_sale")
    rows = sales.merge(first_sale.reset_index(), on=SERIES)
    rows = rows[rows["date"] >= rows["first_sale"]].drop(columns="first_sale")
    rows = rows.merge(stores[["store_nbr", "city", "state", "cluster", "store_type"]], on="store_nbr", how="left")

    calendar = _calendar(rows["date"], holidays).merge(oil[["date", "oil_price"]], on="date", how="left")
    calendar["oil_price"] = calendar["oil_price"].ffill().bfill().astype("float32")
    rows = rows.merge(calendar, on="date").sort_values([*SERIES, "date"], ignore_index=True)

    sold = rows.groupby(SERIES, observed=True)["sales"]
    for lag in (1, 2, 3, 7, 14, 30):
        rows[f"lag_{lag}"] = sold.shift(lag).astype("float32")
    for days, least in ((7, 1), (14, 3), (30, 7)):
        rows[f"rolling_{days}d_sales"] = sold.transform(
            lambda x, days=days, least=least: x.shift(1).rolling(days, min_periods=least).mean()
        ).astype("float32")
    rows["rolling_7d_std"] = (
        sold.transform(lambda x: x.shift(1).rolling(7, min_periods=2).std()).fillna(0).astype("float32")
    )
    return rows
