import datetime as dt
from typing import Annotated

from pydantic import AfterValidator, BaseModel

from core import clock


class DashboardToday(BaseModel):
    revenue: float = 0
    transactions: int = 0
    items_sold: int = 0


class DashboardInventory(BaseModel):
    total_products: int = 0
    safe: int = 0
    low: int = 0
    critical: int = 0
    overstock: int = 0
    out_of_stock: int = 0
    total_inventory_value: float | None = 0  # null untuk kasir (SPEC 4.6)


class DashboardModel(BaseModel):
    accuracy: float | None = None
    metric_source: str | None = None


class DashboardBranchComparisonItem(BaseModel):
    store_nbr: int
    name: str
    revenue: float = 0
    transactions: int = 0
    stock_health: int = 0


class DashboardPeriodKpi(BaseModel):
    period: str
    revenue: float = 0
    transactions: int = 0


class DashboardOverviewResponse(BaseModel):
    today: DashboardToday
    inventory: DashboardInventory
    model: DashboardModel
    branch_comparison: list[DashboardBranchComparisonItem]
    period_kpis: list[DashboardPeriodKpi]


# ---------------------------------------------------------------------------
# Beranda (R5): angka mentah, format diserahkan ke frontend.
# ---------------------------------------------------------------------------

AS_OF_MIN_YEAR = 2000
AS_OF_MAX_YEAR = 2100
AS_OF_MAX_AHEAD = dt.timedelta(days=1)


def _check_as_of(value: dt.datetime | None) -> dt.datetime | None:
    """Batas `as_of`: tahun 2000-2100 dan paling lambat sekarang + 1 hari. Tanpa zona dianggap WIB."""
    if value is None:
        return None
    # Tahun dicek dulu, sebelum ada hitungan tanggal yang bisa meluap (tahun 1 atau 9999).
    if not AS_OF_MIN_YEAR <= value.year <= AS_OF_MAX_YEAR:
        raise ValueError(f"as_of harus di tahun {AS_OF_MIN_YEAR} sampai {AS_OF_MAX_YEAR}")
    moment = value if value.tzinfo is not None else value.replace(tzinfo=clock.WIB)
    if moment > clock.now_wib() + AS_OF_MAX_AHEAD:
        raise ValueError("as_of paling lambat 1 hari setelah sekarang")
    return value


BerandaAsOf = Annotated[dt.datetime | None, AfterValidator(_check_as_of)]


class BerandaHourBucket(BaseModel):
    hour: int
    revenue: float = 0
    transactions: int = 0
    # Kemarin pada jam yang sama; jam berjalan hanya sampai menit yang sama.
    yesterday_revenue: float = 0
    is_partial: bool = False


class BerandaHourly(BaseModel):
    current_hour: int
    # Dari jam buka paling awal (atau transaksi pertama kalau lebih pagi) sampai jam berjalan.
    buckets: list[BerandaHourBucket]
    today_total: float = 0
    today_transactions: int = 0
    yesterday_same_time_total: float = 0
    # Jumlah transaksi kemarin sampai jam dan menit yang sama (pembanding kartu Transaksi, R6).
    yesterday_same_time_transactions: int = 0
    # today_total / yesterday_same_time_total - 1; null kalau kemarin 0.
    change_vs_yesterday: float | None = None


class BerandaBranchDay(BaseModel):
    date: dt.date
    revenue: float = 0
    # Median omzet sampai jam yang sama pada 4 hari sejenis sebelumnya; null kalau < 4 hari berdata.
    usual: float | None = None
    # revenue / usual; null kalau usual null atau 0.
    ratio: float | None = None
    reference_days: int = 0
    is_today: bool = False


class BerandaBranchRow(BaseModel):
    store_nbr: int
    name: str
    today_revenue: float = 0
    last_sale_at: dt.datetime | None = None
    days: list[BerandaBranchDay]


class BerandaBranches7d(BaseModel):
    dates: list[dt.date]
    branches: list[BerandaBranchRow]
    today_total: float = 0


class BerandaTopProduct(BaseModel):
    product_id: str
    name: str
    revenue: float = 0
    quantity: int = 0
    # revenue / omzet barang nomor 1 (barang nomor 1 = 1.0).
    share_of_top: float = 0


class DashboardBerandaResponse(BaseModel):
    as_of: dt.datetime
    date: dt.date
    hourly: BerandaHourly
    branches_7d: BerandaBranches7d
    top_products_today: list[BerandaTopProduct]
    # Kasir yang lacinya belum dihitung: semua angka di atas kosong, bukan nol penjualan (SPEC 4.3).
    revenue_hidden: bool = False
