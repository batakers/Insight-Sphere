"""Domain Reporting — Pydantic schemas."""
from __future__ import annotations

from datetime import date, datetime, time
from typing import List, Literal, Optional
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

from domains.dashboard.schemas import BerandaAsOf
from domains.reporting.models import ExportType, ExportFormat, ExportPeriod

# Batas `as_of` sama dengan /dashboard/beranda: tahun 2000-2100, paling lambat sekarang + 1 hari.
ReportAsOf = BerandaAsOf


# ============================================================
# REQUEST
# ============================================================

class ExportRequest(BaseModel):
    """Body untuk POST /reporting/export."""
    export_type: ExportType = Field(..., description="Jenis data yang diekspor")
    period: ExportPeriod = Field(default=ExportPeriod.MONTH, description="Window waktu")
    export_format: ExportFormat = Field(default=ExportFormat.CSV, description="Format file output")
    store_nbr: Optional[int] = Field(
        default=None,
        description="Filter cabang. Owner/admin boleh None (semua cabang). "
                    "Cashier/inventory_manager: kosong = tokonya sendiri, toko lain 403.",
    )

    @field_validator("export_type")
    @classmethod
    def _forecasts_have_their_own_file(cls, value: ExportType) -> ExportType:
        if value == ExportType.PREDICTION:
            raise ValueError("Forecasts are downloaded from /api/analytics/forecasts/file.")
        return value


# ============================================================
# RESPONSE
# ============================================================

class TemplateInfo(BaseModel):
    """Metadata 1 export template (untuk dropdown UI)."""
    export_type: ExportType
    label: str
    description: str
    columns: List[str]


class ReportingDashboardStatsResponse(BaseModel):
    revenue: float = 0
    transactions: int = 0
    average_order_value: float = 0
    gross_margin: float = 0
    inventory_value: float = 0
    low_stock_count: int = 0


# ============================================================
# Laporan penjualan (R7): angka mentah, format diserahkan ke frontend.
# ============================================================

class SalesWindow(BaseModel):
    """Rentang tanggal WIB (inklusif). `until` = jam terakhir yang dihitung pada `date_to`; null = sehari penuh."""
    date_from: date
    date_to: date
    until: Optional[time] = None


class SalesWindows(BaseModel):
    # Periode berjalan sampai `as_of`.
    current: SalesWindow
    # Periode sebelumnya yang sejenis, sepanjang waktu yang sudah berjalan. Kalau periode
    # sebelumnya lebih pendek, seluruh periode sebelumnya.
    compare: SalesWindow
    # Seluruh periode sebelumnya, untuk rata-rata per hari atau per bulan.
    previous: SalesWindow


class SalesFigures(BaseModel):
    revenue: float = 0
    transactions: int = 0
    # revenue / transactions; null kalau belum ada transaksi.
    average_ticket: Optional[float] = None


class SalesTotals(BaseModel):
    current: SalesFigures
    compare: SalesFigures
    previous: SalesFigures


class SalesBranchRow(BaseModel):
    store_nbr: int
    name: str
    # False untuk cabang nonaktif atau terhapus yang masih punya penjualan di jendela ini.
    is_active: bool
    current: SalesFigures
    compare: SalesFigures


class SalesTopProduct(BaseModel):
    product_id: str
    name: str
    revenue: float = 0
    quantity: int = 0
    # revenue / omzet barang nomor 1 (barang nomor 1 = 1.0).
    share_of_top: float = 0


class SalesSeriesPoint(BaseModel):
    """Satu batang grafik: satu hari (week, month, quarter) atau satu bulan (year)."""
    # "2026-12-18" untuk hari, "2026-12" untuk bulan.
    key: str
    date_from: date
    revenue: float = 0
    transactions: int = 0
    # Hari ini atau bulan ini: dihitung sampai `as_of`, belum selesai.
    is_partial: bool = False


class SalesPaymentMethod(BaseModel):
    # Teks metode bayar apa adanya dari transaksi (CASH, QRIS, ...).
    method: str
    revenue: float = 0
    transactions: int = 0


class SalesOverviewResponse(BaseModel):
    # Waktu acuan (WIB). Semua angka periode berjalan dihitung sampai detik ini.
    as_of: datetime
    period: ExportPeriod
    windows: SalesWindows
    totals: SalesTotals
    # Cabang aktif dalam cakupan, ditambah cabang lain yang punya penjualan di periode
    # berjalan atau pembanding. Urut nomor cabang.
    branches: List[SalesBranchRow]
    # Bagian layanan dari totals.current.revenue; sisanya barang.
    services_revenue: float = 0
    # 5 barang dengan omzet terbesar di periode berjalan.
    top_products: List[SalesTopProduct]
    # "day" untuk week, month, quarter; "month" untuk year.
    series_unit: Literal["day", "month"]
    # Setiap hari (atau bulan) periode berjalan, termasuk yang kosong; yang terakhir is_partial.
    series: List[SalesSeriesPoint]
    # Omzet per metode bayar di periode berjalan, urut omzet terbesar.
    payment_methods: List[SalesPaymentMethod]
    # Menunggu semua laci cabang ini dihitung (SPEC 4.3).
    payment_methods_hidden: bool = False


class ExportHistoryItem(BaseModel):
    """1 baris audit log generation."""
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    requested_by: Optional[UUID] = None
    export_type: ExportType
    export_format: ExportFormat
    period: ExportPeriod
    store_nbr: Optional[int] = None
    row_count: int
    filename: str
    created_at: datetime
