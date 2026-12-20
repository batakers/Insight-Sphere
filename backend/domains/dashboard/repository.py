"""Query agregat untuk dashboard. Setiap fungsi satu query, apa pun jumlah cabang dan harinya."""
from datetime import date, time

from sqlalchemy import Integer, case, cast, extract, func
from sqlalchemy.orm import Session

from domains.branches.models import Branch
from domains.inventory.models import Product
from domains.sales.models import Transaction, TransactionItem


def list_active_branches(db: Session, store_nbr: int | None = None):
    """Cabang aktif (tidak dihapus), urut nomor cabang: baris (store_nbr, name, opening_time)."""
    query = db.query(Branch.store_nbr, Branch.name, Branch.opening_time).filter(
        Branch.is_active.is_(True),
        Branch.deleted_at.is_(None),
    )
    if store_nbr is not None:
        query = query.filter(Branch.store_nbr == store_nbr)
    return query.order_by(Branch.store_nbr.asc()).all()


def closed_day_revenue_by_branch(
    db: Session,
    store_nbrs: list[int],
    first_day: date,
    last_day: date,
    cutoff: time,
):
    """Omzet per cabang per tanggal untuk hari yang sudah tutup, `first_day` sampai `last_day`.

    Baris: store_nbr, date, revenue (sehari penuh), revenue_until_cutoff (sampai jam `cutoff`
    pada tanggal itu, untuk pembanding hari ini), transactions. Tanggal tanpa transaksi tidak
    punya baris. Angka hari ini tidak diambil dari sini, tapi dari `hourly_revenue_by_branch`.
    """
    return (
        db.query(
            Transaction.store_nbr.label("store_nbr"),
            Transaction.date.label("date"),
            func.sum(Transaction.total_amount).label("revenue"),
            func.sum(case((Transaction.time <= cutoff, Transaction.total_amount), else_=0.0)).label(
                "revenue_until_cutoff"
            ),
            func.count(Transaction.id).label("transactions"),
        )
        .filter(
            Transaction.store_nbr.in_(store_nbrs),
            Transaction.date >= first_day,
            Transaction.date <= last_day,
        )
        .group_by(Transaction.store_nbr, Transaction.date)
        .all()
    )


def hourly_revenue_by_branch(db: Session, store_nbrs: list[int], days: list[date], cutoff: time):
    """Omzet per cabang per tanggal per jam, hanya sampai jam `cutoff` di setiap tanggal.

    Satu-satunya sumber angka hari ini (per jam, per cabang, total, jam transaksi terakhir),
    supaya angka-angka itu tidak bisa saling beda walau ada checkout di antara query.
    Baris: store_nbr, date, hour, revenue, transactions, last_time.
    """
    hour = cast(extract("hour", Transaction.time), Integer)
    return (
        db.query(
            Transaction.store_nbr.label("store_nbr"),
            Transaction.date.label("date"),
            hour.label("hour"),
            func.sum(Transaction.total_amount).label("revenue"),
            func.count(Transaction.id).label("transactions"),
            func.max(Transaction.time).label("last_time"),
        )
        .filter(
            Transaction.store_nbr.in_(store_nbrs),
            Transaction.date.in_(days),
            Transaction.time <= cutoff,
        )
        .group_by(Transaction.store_nbr, Transaction.date, hour)
        .all()
    )


def top_products(db: Session, store_nbrs: list[int], day: date, cutoff: time, limit: int):
    """Barang dengan omzet terbesar pada `day` sampai `cutoff`. Baris: product_id, name, revenue, quantity."""
    revenue = func.sum(TransactionItem.subtotal)
    return (
        db.query(
            Product.id.label("product_id"),
            Product.name.label("name"),
            revenue.label("revenue"),
            func.sum(TransactionItem.quantity).label("quantity"),
        )
        .select_from(TransactionItem)
        .join(Transaction, TransactionItem.transaction_id == Transaction.id)
        .join(Product, TransactionItem.product_id == Product.id)
        .filter(
            Transaction.store_nbr.in_(store_nbrs),
            Transaction.date == day,
            Transaction.time <= cutoff,
        )
        .group_by(Product.id, Product.name)
        .order_by(revenue.desc(), Product.name.asc(), Product.id.asc())
        .limit(limit)
        .all()
    )
