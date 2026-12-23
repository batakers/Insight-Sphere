"""Query agregat untuk laporan penjualan (R7).

Setiap fungsi satu query, apa pun jumlah cabangnya. Omzetnya sudah dikurangi refund
(`domains/sales/ledger.py`), dan tanggal dan jamnya sudah dalam WIB, jadi batas hari tidak
perlu dikonversi lagi di sini.
"""
from __future__ import annotations

from datetime import date, time
from typing import NamedTuple, Optional

from sqlalchemy import and_, case, func, not_
from sqlalchemy.orm import Session

from domains.branches.models import Branch
from domains.inventory.models import Product
from domains.sales.ledger import item_revenue, revenue


class Window(NamedTuple):
    """Tanggal WIB inklusif; `until` = jam terakhir yang dihitung pada `date_to` (None = sehari penuh)."""

    date_from: date
    date_to: date
    until: Optional[time] = None


def _in_window(rows, window: Window):
    """Kondisi SQL: baris omzet jatuh di dalam `window`, termasuk potongan jam di hari terakhir."""
    in_dates = and_(rows.c.date >= window.date_from, rows.c.date <= window.date_to)
    if window.until is None:
        return in_dates
    after_cutoff = and_(rows.c.date == window.date_to, rows.c.time > window.until)
    return and_(in_dates, not_(after_cutoff))


def list_active_branches(db: Session, store_nbr: Optional[int] = None):
    """Cabang aktif (tidak dihapus) dalam cakupan, urut nomor: baris (store_nbr, name)."""
    query = db.query(Branch.store_nbr, Branch.name).filter(
        Branch.is_active.is_(True),
        Branch.deleted_at.is_(None),
    )
    if store_nbr is not None:
        query = query.filter(Branch.store_nbr == store_nbr)
    return query.order_by(Branch.store_nbr.asc()).all()


def current_sales(db: Session, window: Window, store_nbr: Optional[int] = None):
    """Periode berjalan per cabang, tanggal, dan metode bayar, dalam satu query.

    Satu-satunya sumber angka periode berjalan: total, baris cabang, seri per hari atau per
    bulan, dan metode bayar dijumlah dari baris ini, jadi tidak bisa saling beda walau ada
    checkout di antara query. Baris: store_nbr, name, is_active, deleted_at, date,
    payment_method, revenue, transactions. Barisnya sudah teragregasi (paling banyak cabang
    x hari x metode), tidak memuat transaksi satu per satu.
    """
    query = (
        db.query(
            revenue.c.store_nbr,
            Branch.name.label("name"),
            Branch.is_active.label("is_active"),
            Branch.deleted_at.label("deleted_at"),
            revenue.c.date,
            revenue.c.payment_method,
            func.sum(revenue.c.amount).label("revenue"),
            func.sum(revenue.c.sales).label("transactions"),
        )
        .join(Branch, Branch.store_nbr == revenue.c.store_nbr)
        .filter(_in_window(revenue, window))
    )
    if store_nbr is not None:
        query = query.filter(revenue.c.store_nbr == store_nbr)
    return query.group_by(
        revenue.c.store_nbr,
        Branch.name,
        Branch.is_active,
        Branch.deleted_at,
        revenue.c.date,
        revenue.c.payment_method,
    ).all()


def sales_by_branch(db: Session, windows: dict[str, Window], store_nbr: Optional[int] = None):
    """Omzet dan jumlah transaksi per cabang untuk beberapa jendela sekaligus.

    Baris: store_nbr, name, is_active, deleted_at, lalu `<nama>_revenue` dan
    `<nama>_transactions` untuk setiap jendela di `windows`. Cabang tanpa transaksi di semua
    jendela tidak punya baris. Cabang nonaktif tetap ikut, karena penjualannya sungguh terjadi.
    """
    columns = []
    for name, window in windows.items():
        condition = _in_window(revenue, window)
        columns.append(func.sum(case((condition, revenue.c.amount), else_=0.0)).label(f"{name}_revenue"))
        columns.append(func.sum(case((condition, revenue.c.sales), else_=0)).label(f"{name}_transactions"))

    first_day = min(window.date_from for window in windows.values())
    last_day = max(window.date_to for window in windows.values())
    query = (
        db.query(
            revenue.c.store_nbr,
            Branch.name.label("name"),
            Branch.is_active.label("is_active"),
            Branch.deleted_at.label("deleted_at"),
            *columns,
        )
        .join(Branch, Branch.store_nbr == revenue.c.store_nbr)
        .filter(revenue.c.date >= first_day, revenue.c.date <= last_day)
    )
    if store_nbr is not None:
        query = query.filter(revenue.c.store_nbr == store_nbr)
    return query.group_by(revenue.c.store_nbr, Branch.name, Branch.is_active, Branch.deleted_at).all()


def services_revenue(db: Session, window: Window, store_nbr: Optional[int] = None) -> float:
    """Omzet layanan (SPEC 4.8) di `window`, setelah diskon dan refund. Sisanya omzet barang."""
    query = (
        db.query(func.sum(item_revenue.c.amount))
        .select_from(Product)
        .join(item_revenue, item_revenue.c.product_id == Product.id)
        .filter(Product.is_service.is_(True), _in_window(item_revenue, window))
    )
    if store_nbr is not None:
        query = query.filter(item_revenue.c.store_nbr == store_nbr)
    return float(query.scalar() or 0)


def top_products(db: Session, window: Window, limit: int, store_nbr: Optional[int] = None):
    """Barang dengan omzet terbesar di `window`. Baris: product_id, name, revenue, quantity."""
    amount = func.sum(item_revenue.c.amount)
    query = (
        db.query(
            Product.id.label("product_id"),
            Product.name.label("name"),
            amount.label("revenue"),
            func.sum(item_revenue.c.quantity).label("quantity"),
        )
        .select_from(Product)
        .join(item_revenue, item_revenue.c.product_id == Product.id)
        .filter(_in_window(item_revenue, window))
    )
    if store_nbr is not None:
        query = query.filter(item_revenue.c.store_nbr == store_nbr)
    return (
        query.group_by(Product.id, Product.name)
        .having(amount > 0)
        .order_by(amount.desc(), Product.name.asc(), Product.id.asc())
        .limit(limit)
        .all()
    )
