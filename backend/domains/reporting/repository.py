"""Query agregat untuk laporan penjualan (R7).

Setiap fungsi satu query, apa pun jumlah cabangnya. Tanggal dan jam transaksi sudah
dalam WIB (`transactions.date` dan `transactions.time`), jadi batas hari tidak perlu
dikonversi lagi di sini.
"""
from __future__ import annotations

from datetime import date, time
from typing import NamedTuple, Optional

from sqlalchemy import and_, case, func, not_
from sqlalchemy.orm import Session

from domains.branches.models import Branch
from domains.inventory.models import Product
from domains.sales.models import Transaction, TransactionItem


class Window(NamedTuple):
    """Tanggal WIB inklusif; `until` = jam terakhir yang dihitung pada `date_to` (None = sehari penuh)."""

    date_from: date
    date_to: date
    until: Optional[time] = None


def _in_window(window: Window):
    """Kondisi SQL: transaksi jatuh di dalam `window`, termasuk potongan jam di hari terakhir."""
    in_dates = and_(Transaction.date >= window.date_from, Transaction.date <= window.date_to)
    if window.until is None:
        return in_dates
    after_cutoff = and_(Transaction.date == window.date_to, Transaction.time > window.until)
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
            Transaction.store_nbr.label("store_nbr"),
            Branch.name.label("name"),
            Branch.is_active.label("is_active"),
            Branch.deleted_at.label("deleted_at"),
            Transaction.date.label("date"),
            Transaction.payment_method.label("payment_method"),
            func.sum(Transaction.total_amount).label("revenue"),
            func.count(Transaction.id).label("transactions"),
        )
        .join(Branch, Branch.store_nbr == Transaction.store_nbr)
        .filter(_in_window(window))
    )
    if store_nbr is not None:
        query = query.filter(Transaction.store_nbr == store_nbr)
    return query.group_by(
        Transaction.store_nbr,
        Branch.name,
        Branch.is_active,
        Branch.deleted_at,
        Transaction.date,
        Transaction.payment_method,
    ).all()


def sales_by_branch(db: Session, windows: dict[str, Window], store_nbr: Optional[int] = None):
    """Omzet dan jumlah transaksi per cabang untuk beberapa jendela sekaligus.

    Baris: store_nbr, name, is_active, deleted_at, lalu `<nama>_revenue` dan
    `<nama>_transactions` untuk setiap jendela di `windows`. Cabang tanpa transaksi di semua
    jendela tidak punya baris. Cabang nonaktif tetap ikut, karena penjualannya sungguh terjadi.
    """
    columns = []
    for name, window in windows.items():
        condition = _in_window(window)
        columns.append(
            func.coalesce(func.sum(case((condition, Transaction.total_amount), else_=0.0)), 0.0).label(
                f"{name}_revenue"
            )
        )
        columns.append(func.count(case((condition, Transaction.id))).label(f"{name}_transactions"))

    first_day = min(window.date_from for window in windows.values())
    last_day = max(window.date_to for window in windows.values())
    query = (
        db.query(
            Transaction.store_nbr.label("store_nbr"),
            Branch.name.label("name"),
            Branch.is_active.label("is_active"),
            Branch.deleted_at.label("deleted_at"),
            *columns,
        )
        .join(Branch, Branch.store_nbr == Transaction.store_nbr)
        .filter(Transaction.date >= first_day, Transaction.date <= last_day)
    )
    if store_nbr is not None:
        query = query.filter(Transaction.store_nbr == store_nbr)
    return query.group_by(Transaction.store_nbr, Branch.name, Branch.is_active, Branch.deleted_at).all()


def top_products(db: Session, window: Window, limit: int, store_nbr: Optional[int] = None):
    """Barang dengan omzet terbesar di `window`. Baris: product_id, name, revenue, quantity."""
    revenue = func.sum(TransactionItem.subtotal)
    query = (
        db.query(
            Product.id.label("product_id"),
            Product.name.label("name"),
            revenue.label("revenue"),
            func.sum(TransactionItem.quantity).label("quantity"),
        )
        .select_from(TransactionItem)
        .join(Transaction, TransactionItem.transaction_id == Transaction.id)
        .join(Product, TransactionItem.product_id == Product.id)
        .filter(_in_window(window))
    )
    if store_nbr is not None:
        query = query.filter(Transaction.store_nbr == store_nbr)
    return (
        query.group_by(Product.id, Product.name)
        .order_by(revenue.desc(), Product.name.asc(), Product.id.asc())
        .limit(limit)
        .all()
    )
