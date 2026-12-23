"""Penjualan per minggu untuk saran restok. Hanya query."""
from datetime import date, timedelta
from typing import Optional

from sqlalchemy import case, func
from sqlalchemy.orm import Session

from domains.sales.models import RefundItem, Transaction, TransactionItem

WEEKS = 4


def list_weekly_sales(db: Session, first_day: date, store_nbr: Optional[int]):
    """
    Baris (product_id, store_nbr, week, sold) untuk 4 minggu mulai `first_day`; minggu 0 yang paling lama.
    Barang yang di-refund dikurangkan dari penjualan asalnya.
    """
    refunded = (
        db.query(RefundItem.transaction_item_id, func.sum(RefundItem.quantity).label("quantity"))
        .group_by(RefundItem.transaction_item_id)
        .subquery()
    )
    week = case(*(
        (Transaction.date >= first_day + timedelta(weeks=number), number) for number in reversed(range(WEEKS))
    )).label("week")
    query = (
        db.query(
            TransactionItem.product_id,
            Transaction.store_nbr,
            week,
            func.sum(TransactionItem.quantity - func.coalesce(refunded.c.quantity, 0)).label("sold"),
        )
        .join(Transaction, Transaction.id == TransactionItem.transaction_id)
        .outerjoin(refunded, refunded.c.transaction_item_id == TransactionItem.id)
        .filter(Transaction.date >= first_day, Transaction.date < first_day + timedelta(weeks=WEEKS))
        .group_by(TransactionItem.product_id, Transaction.store_nbr, week)
    )
    if store_nbr is not None:
        query = query.filter(Transaction.store_nbr == store_nbr)
    return query.all()
