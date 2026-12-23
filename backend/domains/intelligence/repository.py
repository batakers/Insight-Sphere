"""
Intelligence Repository — Data Access Layer.
Query database untuk perkiraan AI dan catatan batchnya.
"""
from datetime import date
from typing import Optional

from sqlalchemy import func
from sqlalchemy.orm import Session

from domains.branches.models import Branch
from domains.intelligence.models import AIBatchRun, AIPredictionLog
from domains.sales.models import Transaction


def list_forecasts(db: Session, horizon_days: int, store_nbr: Optional[int] = None):
    """Perkiraan per kelompok barang dengan nama cabangnya. Baris dari batch lama tidak punya `details`."""
    query = (
        db.query(
            AIPredictionLog.store_nbr, Branch.name.label("branch_name"), AIPredictionLog.family,
            AIPredictionLog.predicted_for_date, AIPredictionLog.predicted_value, AIPredictionLog.details,
        )
        .join(Branch, Branch.store_nbr == AIPredictionLog.store_nbr)
        .filter(AIPredictionLog.horizon_days == horizon_days, AIPredictionLog.details.isnot(None))
    )
    if store_nbr is not None:
        query = query.filter(AIPredictionLog.store_nbr == store_nbr)
    return query.all()


def list_batches(db: Session, limit: int) -> list[AIBatchRun]:
    return db.query(AIBatchRun).order_by(AIBatchRun.started_at.desc()).limit(limit).all()


def latest_accuracy(db: Session) -> list[dict]:
    """Akurasi dari batch terakhir yang berhasil."""
    query = db.query(AIBatchRun.accuracy).filter(AIBatchRun.error.is_(None), AIBatchRun.accuracy.isnot(None))
    return query.order_by(AIBatchRun.started_at.desc()).limit(1).scalar() or []


def first_sale_day(db: Session) -> Optional[date]:
    return db.query(func.min(Transaction.date)).scalar()
