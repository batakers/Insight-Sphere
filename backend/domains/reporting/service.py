"""
Domain Reporting — Service layer (CSV/Excel generators).

Setiap generator return tuple `(BytesIO buffer, row_count)`.
Buffer di-stream langsung ke client via StreamingResponse di router.

Catatan arsitektur:
- Tidak persist file ke disk. Untuk MVP cukup streaming inline.
- Bila volume besar (>100k row), pertimbangkan switch ke chunked iterator
  + Celery background job + S3 storage.
"""
from __future__ import annotations

import calendar
import csv
import io
import logging
import threading
from collections import defaultdict
from datetime import date, datetime, time, timedelta
from typing import List, Optional, Tuple
from uuid import UUID as UUIDType

import pandas as pd
from fastapi import HTTPException, status
from openpyxl import Workbook
from openpyxl.cell import WriteOnlyCell
from openpyxl.cell.cell import ILLEGAL_CHARACTERS_RE
from sqlalchemy import Date, and_, case, func, literal
from sqlalchemy.orm import Session

from core import clock
from domains.finance.models import PettyCashTransaction, CashSession
from domains.finance.repository import UNCOUNTED
from domains.inventory.models import Inventory, Product, StockMovement
from domains.inventory.service import get_stock_summary
from domains.reporting import repository as reporting_repo
from domains.reporting.models import (
    ExportFormat, ExportPeriod, ExportType, ReportExport,
)
from domains.reporting.schemas import (
    ReportingDashboardStatsResponse,
    SalesBranchRow,
    SalesFigures,
    SalesOverviewResponse,
    SalesPaymentMethod,
    SalesSeriesPoint,
    SalesTopProduct,
    SalesTotals,
    SalesWindow,
    SalesWindows,
)
from domains.sales.ledger import item_revenue, revenue
from domains.sales.models import Refund, RefundItem, Transaction, TransactionItem
from domains.sales.service import get_transaction_summary

logger = logging.getLogger(__name__)


# ============================================================
# Helpers
# ============================================================

EXPORT_PERIOD_DAYS = {
    ExportPeriod.WEEK: 7,
    ExportPeriod.MONTH: 30,
    ExportPeriod.QUARTER: 90,
    ExportPeriod.YEAR: 365,
}


def _resolve_period(period: ExportPeriod) -> Tuple[date, date]:
    """(start_date, end_date) inklusif sampai hari ini (WIB): N hari termasuk hari ini.

    week = 7 tanggal (hari ini - 6 sampai hari ini), month = 30, quarter = 90, year = 365.
    """
    today = clock.today_wib()
    days = EXPORT_PERIOD_DAYS.get(period, 30)
    return today - timedelta(days=days - 1), today


# Satu berkas dibuat dalam satu waktu, dan panjangnya dibatasi: server demo hanya punya 512 MB.
MAX_EXPORT_ROWS = {ExportFormat.CSV: 100_000, ExportFormat.XLSX: 50_000}
EXPORT_WAIT_SECONDS = 10
EXPORTING = threading.Lock()
# Awalan yang dibaca Excel sebagai rumus saat membuka CSV.
FORMULA_STARTS = ("=", "+", "-", "@", "\t", "\r")


def _clean(value):
    """Teks yang aman ditulis; angka, tanggal, dan jam dibiarkan. Id ditulis sebagai teks."""
    if isinstance(value, UUIDType):
        return str(value)
    if isinstance(value, str):
        return ILLEGAL_CHARACTERS_RE.sub("", value)
    return None if value is None or value is pd.NaT or value != value else value


def _rows_to_buffer(df: pd.DataFrame, fmt: ExportFormat) -> io.BytesIO:
    """Tulis tabelnya baris demi baris. Teks dari orang tidak pernah menjadi rumus."""
    buf = io.BytesIO()
    rows = (tuple(map(_clean, row)) for row in df.itertuples(index=False, name=None))
    if fmt == ExportFormat.CSV:
        text = io.StringIO()
        writer = csv.writer(text, lineterminator="\n")
        writer.writerow(df.columns)
        for row in rows:
            writer.writerow([
                "'" + value if isinstance(value, str) and value.startswith(FORMULA_STARTS) else value for value in row
            ])
        # Encode ke UTF-8 dengan BOM agar Excel di Windows tampil bener.
        buf.write(b"\xef\xbb\xbf" + text.getvalue().encode("utf-8"))
    elif fmt == ExportFormat.XLSX:
        book = Workbook(write_only=True)
        sheet = book.create_sheet("Report")
        sheet.append(list(df.columns))

        def cell(value):
            if not (isinstance(value, str) and value.startswith("=")):
                return value
            text_cell = WriteOnlyCell(sheet, value=value)
            text_cell.data_type = "s"
            return text_cell

        for row in rows:
            sheet.append([cell(value) for value in row])
        book.save(buf)
    else:
        raise ValueError(f"Unsupported format: {fmt}")
    buf.seek(0)
    return buf


def _too_big() -> HTTPException:
    return HTTPException(
        status.HTTP_413_CONTENT_TOO_LARGE,
        {"code": "LAPORAN_TERLALU_BESAR", "message": "Barisnya terlalu banyak. Pilih periode yang lebih pendek."},
    )


def media_type_for(fmt: ExportFormat) -> str:
    """Mime type untuk Content-Type header."""
    return {
        ExportFormat.CSV: "text/csv; charset=utf-8",
        ExportFormat.XLSX: (
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        ),
    }[fmt]


def file_extension_for(fmt: ExportFormat) -> str:
    return {ExportFormat.CSV: "csv", ExportFormat.XLSX: "xlsx"}[fmt]


# ============================================================
# TEMPLATES — metadata utk dropdown frontend
# ============================================================

TEMPLATES = [
    {
        "export_type": ExportType.SALES,
        "label": "Laporan Penjualan",
        "description": "Detail transaksi POS per item dalam rentang waktu tertentu, termasuk refund.",
        "columns": [
            "type", "transaction_id", "date", "time", "store_nbr", "payment_method",
            "product_sku", "product_name", "quantity", "unit_price", "promo", "discount", "subtotal",
        ],
    },
    {
        "export_type": ExportType.PROFIT_LOSS,
        "label": "Laporan Laba Rugi",
        "description": "Ringkasan pendapatan vs pengeluaran (petty cash) per hari.",
        "columns": ["date", "revenue", "expenses", "net_profit"],
    },
    {
        "export_type": ExportType.WASTAGE,
        "label": "Laporan Wastage / Stok Rusak",
        "description": "Pergerakan stok bertipe WASTE (kadaluarsa, rusak, hilang).",
        "columns": [
            "date", "store_nbr", "product_sku", "product_name",
            "quantity", "reason", "performed_by",
        ],
    },
]


# ============================================================
# Service class
# ============================================================

class ReportingService:
    def __init__(self, db: Session):
        self.db = db

    # ---------- Templates ----------

    @staticmethod
    def list_templates() -> List[dict]:
        return TEMPLATES

    def get_dashboard_stats(
        self,
        period: str = "month",
        store_nbr: Optional[int] = None,
    ) -> ReportingDashboardStatsResponse:
        export_period = _coerce_period(period)
        start, end = _resolve_period(export_period)
        stock = get_stock_summary(self.db, store_nbr=store_nbr)
        sales = get_transaction_summary(
            self.db,
            date_from=start,
            date_to=end,
            group_by="day",
            store_nbr=store_nbr,
        )
        average_order_value = (
            sales.total_revenue / sales.total_transactions
            if sales.total_transactions
            else 0
        )

        return ReportingDashboardStatsResponse(
            revenue=sales.total_revenue,
            transactions=sales.total_transactions,
            average_order_value=round(average_order_value, 2),
            gross_margin=self._calculate_gross_margin(start, end, store_nbr),
            inventory_value=stock.total_inventory_value,
            low_stock_count=stock.low + stock.critical + stock.out_of_stock,
        )

    # ---------- History (audit) ----------

    def list_export_history(
        self,
        requested_by: Optional[UUIDType] = None,
        limit: int = 50,
    ) -> List[ReportExport]:
        q = self.db.query(ReportExport)
        if requested_by is not None:
            q = q.filter(ReportExport.requested_by == requested_by)
        return q.order_by(ReportExport.created_at.desc()).limit(limit).all()

    # ---------- Main entry ----------

    def generate_export(
        self,
        export_type: ExportType,
        period: ExportPeriod,
        export_format: ExportFormat,
        requested_by: UUIDType,
        store_nbr: Optional[int] = None,
        hide_split: bool = False,
    ) -> Tuple[io.BytesIO, str, int]:
        """
        Dispatch ke generator yg sesuai, hasilkan buffer + filename + row_count.
        Audit row di-insert sebelum return. `hide_split`: metode bayar kosong untuk
        penjualan di laci yang belum dihitung (SPEC 4.3).
        """
        start, end = _resolve_period(period)
        logger.info(
            "Export request type=%s period=%s (%s..%s) store=%s by=%s",
            export_type, period, start, end, store_nbr, requested_by,
        )

        self.db.commit()  # koneksinya tidak ditahan selama menunggu
        if not EXPORTING.acquire(timeout=EXPORT_WAIT_SECONDS):
            raise HTTPException(
                status.HTTP_429_TOO_MANY_REQUESTS,
                {"code": "LAPORAN_SIBUK", "message": "Laporan lain sedang dibuat. Coba lagi sebentar lagi."},
            )
        try:
            most = MAX_EXPORT_ROWS[export_format]
            if export_type == ExportType.SALES:
                df = self._build_sales_df(start, end, store_nbr, hide_split, most)
            elif export_type == ExportType.PROFIT_LOSS:
                df = self._build_profit_loss_df(start, end, store_nbr)
            elif export_type == ExportType.WASTAGE:
                df = self._build_wastage_df(start, end, store_nbr, most)
            else:
                raise ValueError(f"Unknown export type: {export_type}")
            self.db.commit()  # begitu juga selama berkasnya ditulis
            row_count = len(df)
            if row_count > most:
                raise _too_big()
            buf = _rows_to_buffer(df, export_format)
        finally:
            EXPORTING.release()

        ext = file_extension_for(export_format)
        ts = clock.now_wib().strftime("%Y%m%d-%H%M%S")
        filename = f"{export_type.value.lower()}_{period.value}_{ts}.{ext}"

        # Audit log (best-effort, jangan jatuhkan response kalau gagal)
        try:
            audit = ReportExport(
                requested_by=requested_by,
                export_type=export_type,
                export_format=export_format,
                period=period,
                store_nbr=store_nbr,
                row_count=row_count,
                filename=filename,
            )
            self.db.add(audit)
            self.db.commit()
        except Exception as exc:
            self.db.rollback()
            logger.error("Failed to write export audit row: %s", exc)

        return buf, filename, row_count

    # ============================================================
    # Generators (per export type) — pure SQL → DataFrame
    # ============================================================

    def _build_sales_df(
        self, start: date, end: date, store_nbr: Optional[int], hide_split: bool = False,
        most: int = MAX_EXPORT_ROWS[ExportFormat.CSV],
    ) -> pd.DataFrame:
        """SALES: transaksi POS per item. Refund menjadi baris minus di hari refundnya.

        Yang dibaca berhenti di `most` + 1 baris, cukup untuk tahu bahwa laporannya terlalu besar."""
        def method(column):
            return case((and_(*UNCOUNTED), ""), else_=column) if hide_split else column

        sold = (
            self.db.query(
                literal("sale").label("type"),
                Transaction.id.label("transaction_id"),
                Transaction.date.label("date"),
                Transaction.time.label("time"),
                Transaction.store_nbr.label("store_nbr"),
                method(Transaction.payment_method).label("payment_method"),
                Product.sku.label("product_sku"),
                Product.name.label("product_name"),
                TransactionItem.quantity.label("quantity"),
                TransactionItem.unit_price_at_time.label("unit_price"),
                TransactionItem.promo_amount.label("promo"),
                # Diskon barang + bagian diskon transaksi:
                # quantity x unit_price - promo - discount = subtotal.
                (TransactionItem.discount_amount + TransactionItem.transaction_discount_amount).label("discount"),
                TransactionItem.subtotal.label("subtotal"),
            )
            .join(TransactionItem, TransactionItem.transaction_id == Transaction.id)
            .join(Product, Product.id == TransactionItem.product_id)
            .outerjoin(CashSession, CashSession.id == Transaction.cash_session_id)
            .filter(Transaction.date >= start, Transaction.date <= end)
        )
        # Potongan promo sama untuk setiap satuan, jadi pembagiannya selalu bulat.
        returned_promo = TransactionItem.promo_amount * RefundItem.quantity / TransactionItem.quantity
        returned = (
            self.db.query(
                literal("refund"),
                Refund.transaction_id,
                Refund.date,
                Refund.time,
                Refund.store_nbr,
                method(Refund.payment_method),
                Product.sku,
                Product.name,
                -RefundItem.quantity,
                TransactionItem.unit_price_at_time,
                -returned_promo,
                RefundItem.amount - RefundItem.quantity * TransactionItem.unit_price_at_time + returned_promo,
                -RefundItem.amount,
            )
            .join(Transaction, Transaction.id == Refund.transaction_id)
            .join(RefundItem, RefundItem.refund_id == Refund.id)
            .join(TransactionItem, TransactionItem.id == RefundItem.transaction_item_id)
            .join(Product, Product.id == TransactionItem.product_id)
            .outerjoin(CashSession, CashSession.id == Refund.cash_session_id)
            .filter(Refund.date >= start, Refund.date <= end)
        )
        if store_nbr is not None:
            sold = sold.filter(Transaction.store_nbr == store_nbr)
            returned = returned.filter(Refund.store_nbr == store_nbr)
        return pd.DataFrame([*sold.limit(most + 1).all(), *returned.limit(most + 1).all()], columns=[
            "type", "transaction_id", "date", "time", "store_nbr", "payment_method",
            "product_sku", "product_name", "quantity", "unit_price", "promo", "discount", "subtotal",
        ])

    def _build_profit_loss_df(
        self, start: date, end: date, store_nbr: Optional[int]
    ) -> pd.DataFrame:
        """
        PROFIT_LOSS: omzet setelah refund - expenses (petty_cash type=expense), di-aggregate
        per tanggal. Petty cash disaring lewat cabang sesi kas (`cash_sessions.store_nbr`,
        sama dengan aturan finance).
        """
        # Revenue per hari
        rev_q = (
            self.db.query(revenue.c.date, func.sum(revenue.c.amount).label("revenue"))
            .filter(revenue.c.date >= start, revenue.c.date <= end)
            .group_by(revenue.c.date)
        )
        if store_nbr is not None:
            rev_q = rev_q.filter(revenue.c.store_nbr == store_nbr)
        rev_df = pd.DataFrame(rev_q.all(), columns=["date", "revenue"])

        # Expenses per hari (dari petty_cash JOIN cash_session utk dapet tanggal).
        # type_=Date: hasilnya `date` di semua dialect (SQLite mengembalikan string),
        # supaya bisa di-merge dengan tanggal omzet.
        session_date = func.date(CashSession.start_time, type_=Date)
        exp_q = (
            self.db.query(
                session_date.label("date"),
                func.sum(PettyCashTransaction.amount).label("expenses"),
            )
            .join(CashSession, CashSession.id == PettyCashTransaction.cash_session_id)
            .filter(
                session_date >= start,
                session_date <= end,
                PettyCashTransaction.type == "expense",
            )
            .group_by(session_date)
        )
        if store_nbr is not None:
            exp_q = exp_q.filter(CashSession.store_nbr == store_nbr)
        exp_df = pd.DataFrame(exp_q.all(), columns=["date", "expenses"])

        # Merge & hitung net_profit
        if rev_df.empty and exp_df.empty:
            return pd.DataFrame(columns=["date", "revenue", "expenses", "net_profit"])

        merged = pd.merge(rev_df, exp_df, on="date", how="outer").fillna(0.0)
        merged["net_profit"] = merged["revenue"] - merged["expenses"]
        merged = merged.sort_values("date").reset_index(drop=True)
        return merged[["date", "revenue", "expenses", "net_profit"]]

    def _build_wastage_df(
        self, start: date, end: date, store_nbr: Optional[int], most: int
    ) -> pd.DataFrame:
        """WASTAGE: stock movements bertipe WASTE."""
        q = (
            self.db.query(
                func.date(StockMovement.created_at).label("date"),
                Inventory.store_nbr.label("store_nbr"),
                Product.sku.label("product_sku"),
                Product.name.label("product_name"),
                StockMovement.quantity.label("quantity"),
                StockMovement.reason.label("reason"),
                StockMovement.performed_by.label("performed_by"),
            )
            .join(Inventory, Inventory.id == StockMovement.inventory_id)
            .join(Product, Product.id == Inventory.product_id)
            .filter(
                StockMovement.movement_type == "WASTE",
                func.date(StockMovement.created_at) >= start,
                func.date(StockMovement.created_at) <= end,
            )
        )
        if store_nbr is not None:
            q = q.filter(Inventory.store_nbr == store_nbr)
        rows = q.limit(most + 1).all()
        return pd.DataFrame(rows, columns=[
            "date", "store_nbr", "product_sku", "product_name",
            "quantity", "reason", "performed_by",
        ])

    def _calculate_gross_margin(
        self,
        start: date,
        end: date,
        store_nbr: Optional[int],
    ) -> float:
        query = (
            self.db.query(
                func.sum(item_revenue.c.amount).label("revenue"),
                func.sum(item_revenue.c.quantity * Product.cost_price).label("cost"),
            )
            .select_from(Product)
            .join(item_revenue, item_revenue.c.product_id == Product.id)
            .filter(item_revenue.c.date >= start, item_revenue.c.date <= end)
        )
        if store_nbr is not None:
            query = query.filter(item_revenue.c.store_nbr == store_nbr)

        row = query.one()
        earned = float(row.revenue or 0)
        if earned <= 0:
            return 0.0
        return round((earned - float(row.cost or 0)) / earned * 100, 2)


def _coerce_period(period: str) -> ExportPeriod:
    try:
        return ExportPeriod(period)
    except ValueError:
        return ExportPeriod.MONTH


# ============================================================
# Laporan penjualan (R7): omzet per cabang dan terlaris per periode
# ============================================================

TOP_PRODUCTS_LIMIT = 5


def period_start(day: date, period: ExportPeriod) -> date:
    """Hari pertama periode kalender WIB yang memuat `day`. Minggu dimulai Senin."""
    if period == ExportPeriod.WEEK:
        return day - timedelta(days=day.weekday())
    if period == ExportPeriod.MONTH:
        return day.replace(day=1)
    if period == ExportPeriod.QUARTER:
        return date(day.year, 3 * ((day.month - 1) // 3) + 1, 1)
    return date(day.year, 1, 1)


def _add_months(day: date, months: int) -> Tuple[int, int]:
    """(tahun, bulan) dari bulan `day` ditambah `months` bulan."""
    index = day.year * 12 + (day.month - 1) + months
    return index // 12, index % 12 + 1


def sales_windows(as_of: datetime, period: ExportPeriod) -> Tuple[
    reporting_repo.Window, reporting_repo.Window, reporting_repo.Window
]:
    """Jendela (berjalan, pembanding, seluruh periode sebelumnya) untuk `as_of` dalam WIB.

    Pembanding = periode sebelumnya yang sejenis, pada posisi kalender yang sama:
      - week: hari yang sama dalam minggu, jam yang sama (Senin-Jumat 14.30 -> Senin-Jumat lalu);
      - month, quarter, year: bulan ke-n yang sama di dalam periode dan tanggal yang sama, jam
        yang sama. 18 Des (kuartal 4) -> 1 Jul-18 Sep; 1 Mar 2025 -> 1 Jan-1 Mar 2024.
    Kalau tanggal itu tidak ada di bulan pembanding (31 Mar -> Februari, 29 Feb 2028 -> 2027),
    dipakai hari terakhir bulan itu, dihitung sehari penuh.
    Fungsi kembarnya di frontend: `periodWindows` (src/app/lib/laporan-view.ts). Keduanya
    dicek sama lewat tests/ui/fixtures/period-windows.json.
    """
    today = as_of.date()
    cutoff = as_of.time()
    start = period_start(today, period)
    previous_end = start - timedelta(days=1)
    previous_start = period_start(previous_end, period)

    compare_until: Optional[time] = cutoff
    if period == ExportPeriod.WEEK:
        compare_end = previous_start + (today - start)
    else:
        months = (today.year - start.year) * 12 + (today.month - start.month)
        year, month = _add_months(previous_start, months)
        last_day = calendar.monthrange(year, month)[1]
        if today.day > last_day:
            compare_end, compare_until = date(year, month, last_day), None
        else:
            compare_end = date(year, month, today.day)

    return (
        reporting_repo.Window(start, today, cutoff),
        reporting_repo.Window(previous_start, compare_end, compare_until),
        reporting_repo.Window(previous_start, previous_end, None),
    )


def _as_wib(moment: datetime) -> datetime:
    """Waktu tanpa zona dianggap WIB; waktu berzona diubah ke WIB."""
    if moment.tzinfo is None:
        return moment.replace(tzinfo=clock.WIB)
    return moment.astimezone(clock.WIB)


def _figures(revenue, transactions) -> SalesFigures:
    revenue = float(revenue or 0)
    transactions = int(transactions or 0)
    return SalesFigures(
        revenue=revenue,
        transactions=transactions,
        average_ticket=revenue / transactions if transactions else None,
    )


def _window(window: reporting_repo.Window) -> SalesWindow:
    return SalesWindow(date_from=window.date_from, date_to=window.date_to, until=window.until)


def _series(window: reporting_repo.Window, unit: str, current_rows) -> List[SalesSeriesPoint]:
    """Setiap hari (atau bulan) di `window`, termasuk yang kosong. Yang terakhir belum selesai."""
    revenue: dict[date, float] = defaultdict(float)
    transactions: dict[date, int] = defaultdict(int)
    for row in current_rows:
        bucket = row.date if unit == "day" else row.date.replace(day=1)
        revenue[bucket] += float(row.revenue or 0)
        transactions[bucket] += int(row.transactions or 0)

    if unit == "day":
        firsts = [
            window.date_from + timedelta(days=offset)
            for offset in range((window.date_to - window.date_from).days + 1)
        ]
    else:
        months = (window.date_to.year - window.date_from.year) * 12 + window.date_to.month - window.date_from.month
        firsts = [date(*_add_months(window.date_from, offset), 1) for offset in range(months + 1)]

    return [
        SalesSeriesPoint(
            key=first.isoformat() if unit == "day" else first.strftime("%Y-%m"),
            date_from=first,
            revenue=revenue.get(first, 0.0),
            transactions=transactions.get(first, 0),
            is_partial=index == len(firsts) - 1,
        )
        for index, first in enumerate(firsts)
    ]


def _payment_methods(current_rows) -> List[SalesPaymentMethod]:
    revenue: dict[str, float] = defaultdict(float)
    transactions: dict[str, int] = defaultdict(int)
    for row in current_rows:
        method = row.payment_method or "UNKNOWN"
        revenue[method] += float(row.revenue or 0)
        transactions[method] += int(row.transactions or 0)
    return [
        SalesPaymentMethod(method=method, revenue=revenue[method], transactions=transactions[method])
        for method in sorted(revenue, key=lambda name: (-revenue[name], name))
    ]


def get_sales_overview(
    db: Session,
    period: ExportPeriod | str = ExportPeriod.MONTH,
    store_nbr: Optional[int] = None,
    as_of: Optional[datetime] = None,
    hide_split: bool = False,
) -> SalesOverviewResponse:
    """Laporan penjualan satu periode, sebagai satu potret sampai `as_of` (default sekarang).

    Lima query, apa pun jumlah cabangnya:
      1. cabang aktif dalam cakupan;
      2. periode berjalan per cabang, tanggal, dan metode bayar. Total, baris cabang, seri,
         dan metode bayar semuanya dijumlah dari sini, jadi selalu cocok satu sama lain;
      3. pembanding dan seluruh periode sebelumnya per cabang;
      4. terlaris periode berjalan;
      5. omzet layanan periode berjalan.
    Omzet sudah dikurangi refund. Yang terjadi sesudah `as_of` tidak dihitung di mana pun. Cabang nonaktif yang masih
    berjualan tetap ikut di total.
    """
    period = ExportPeriod(period)
    as_of = _as_wib(as_of or clock.now_wib())
    current, compare, previous = sales_windows(as_of, period)
    unit = "month" if period == ExportPeriod.YEAR else "day"

    active = reporting_repo.list_active_branches(db, store_nbr=store_nbr)
    current_rows = reporting_repo.current_sales(db, current, store_nbr=store_nbr)
    past = {
        row.store_nbr: row
        for row in reporting_repo.sales_by_branch(
            db, {"compare": compare, "previous": previous}, store_nbr=store_nbr
        )
    }
    product_rows = reporting_repo.top_products(db, current, TOP_PRODUCTS_LIMIT, store_nbr=store_nbr)

    names = {branch.store_nbr: (branch.name, True) for branch in active}
    current_by_branch: dict[int, list[float]] = defaultdict(lambda: [0.0, 0])
    for row in current_rows:
        figures = current_by_branch[row.store_nbr]
        figures[0] += float(row.revenue or 0)
        figures[1] += int(row.transactions or 0)
        names.setdefault(row.store_nbr, (row.name, bool(row.is_active) and row.deleted_at is None))
    for row in past.values():
        if row.compare_transactions:
            names.setdefault(row.store_nbr, (row.name, bool(row.is_active) and row.deleted_at is None))

    branches = []
    for number in sorted(names):
        name, is_active = names[number]
        revenue, transactions = current_by_branch.get(number, (0.0, 0))
        row = past.get(number)
        branches.append(
            SalesBranchRow(
                store_nbr=number,
                name=name,
                is_active=is_active,
                current=_figures(revenue, transactions),
                compare=_figures(row.compare_revenue, row.compare_transactions) if row else _figures(0, 0),
            )
        )

    def past_total(prefix: str) -> SalesFigures:
        return _figures(
            sum(float(getattr(row, f"{prefix}_revenue") or 0) for row in past.values()),
            sum(int(getattr(row, f"{prefix}_transactions") or 0) for row in past.values()),
        )

    top_revenue = float(product_rows[0].revenue or 0) if product_rows else 0.0
    return SalesOverviewResponse(
        as_of=as_of,
        period=period,
        windows=SalesWindows(current=_window(current), compare=_window(compare), previous=_window(previous)),
        totals=SalesTotals(
            current=_figures(
                sum(float(row.revenue or 0) for row in current_rows),
                sum(int(row.transactions or 0) for row in current_rows),
            ),
            compare=past_total("compare"),
            previous=past_total("previous"),
        ),
        branches=branches,
        services_revenue=reporting_repo.services_revenue(db, current, store_nbr=store_nbr),
        top_products=[
            SalesTopProduct(
                product_id=str(row.product_id),
                name=row.name,
                revenue=float(row.revenue or 0),
                quantity=int(row.quantity or 0),
                share_of_top=float(row.revenue or 0) / top_revenue if top_revenue > 0 else 0.0,
            )
            for row in product_rows
        ],
        series_unit=unit,
        series=_series(current, unit, current_rows),
        payment_methods=[] if hide_split else _payment_methods(current_rows),
        payment_methods_hidden=hide_split,
    )
