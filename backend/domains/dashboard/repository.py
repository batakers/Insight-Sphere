"""Query agregat untuk dashboard. Setiap fungsi satu query, apa pun jumlah cabang dan harinya."""
from datetime import date, time

from sqlalchemy import Integer, case, cast, extract, func
from sqlalchemy.orm import Session

from domains.branches.models import Branch
from domains.inventory.models import Product
from domains.sales.ledger import item_revenue, revenue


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
    pada tanggal itu, untuk pembanding hari ini), transactions. Omzet sudah dikurangi refund
    di tanggal itu. Tanggal tanpa penjualan dan refund tidak punya baris. Angka hari ini tidak
    diambil dari sini, tapi dari `hourly_revenue_by_branch`.
    """
    return (
        db.query(
            revenue.c.store_nbr,
            revenue.c.date,
            func.sum(revenue.c.amount).label("revenue"),
            func.sum(case((revenue.c.time <= cutoff, revenue.c.amount), else_=0.0)).label("revenue_until_cutoff"),
            func.sum(revenue.c.sales).label("transactions"),
        )
        .filter(
            revenue.c.store_nbr.in_(store_nbrs),
            revenue.c.date >= first_day,
            revenue.c.date <= last_day,
        )
        .group_by(revenue.c.store_nbr, revenue.c.date)
        .all()
    )


def hourly_revenue_by_branch(db: Session, store_nbrs: list[int], days: list[date], cutoff: time):
    """Omzet per cabang per tanggal per jam, hanya sampai jam `cutoff` di setiap tanggal.

    Satu-satunya sumber angka hari ini (per jam, per cabang, total, jam transaksi terakhir),
    supaya angka-angka itu tidak bisa saling beda walau ada checkout di antara query.
    Baris: store_nbr, date, hour, revenue, transactions, last_time (jam penjualan terakhir;
    None kalau jam itu hanya berisi refund).
    """
    hour = cast(extract("hour", revenue.c.time), Integer)
    return (
        db.query(
            revenue.c.store_nbr,
            revenue.c.date,
            hour.label("hour"),
            func.sum(revenue.c.amount).label("revenue"),
            func.sum(revenue.c.sales).label("transactions"),
            func.max(case((revenue.c.sales == 1, revenue.c.time))).label("last_time"),
        )
        .filter(
            revenue.c.store_nbr.in_(store_nbrs),
            revenue.c.date.in_(days),
            revenue.c.time <= cutoff,
        )
        .group_by(revenue.c.store_nbr, revenue.c.date, hour)
        .all()
    )


def top_products(db: Session, store_nbrs: list[int], day: date, cutoff: time, limit: int):
    """Barang dengan omzet terbesar pada `day` sampai `cutoff`. Baris: product_id, name, revenue, quantity."""
    amount = func.sum(item_revenue.c.amount)
    return (
        db.query(
            Product.id.label("product_id"),
            Product.name.label("name"),
            amount.label("revenue"),
            func.sum(item_revenue.c.quantity).label("quantity"),
        )
        .select_from(Product)
        .join(item_revenue, item_revenue.c.product_id == Product.id)
        .filter(
            item_revenue.c.store_nbr.in_(store_nbrs),
            item_revenue.c.date == day,
            item_revenue.c.time <= cutoff,
        )
        .group_by(Product.id, Product.name)
        .having(amount > 0)
        .order_by(amount.desc(), Product.name.asc(), Product.id.asc())
        .limit(limit)
        .all()
    )
