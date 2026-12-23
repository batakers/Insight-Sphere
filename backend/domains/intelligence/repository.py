"""
Intelligence Repository — Data Access Layer.
Query database untuk AI predictions dan model metrics.
"""
from typing import Optional

from sqlalchemy import desc
from sqlalchemy.orm import Session

from domains.branches.models import Branch
from domains.intelligence.models import AIModelMetric, AIPredictionLog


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


def get_metrics(db: Session, model_name: Optional[str] = None,
                store_nbr: Optional[int] = None, limit: int = 50):
    """Tarik metrik kesehatan model AI."""
    query = db.query(AIModelMetric)

    if model_name:
        query = query.filter(AIModelMetric.model_name == model_name)
    if store_nbr is not None:
        query = query.filter(AIModelMetric.store_nbr == store_nbr)

    return query.order_by(desc(AIModelMetric.evaluated_at)).limit(limit).all()
