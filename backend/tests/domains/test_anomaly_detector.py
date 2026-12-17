from datetime import date, time, timedelta

from domains.intelligence.anomaly_detector import AnomalyDetector
from domains.sales.models import Transaction
from tests.factories import add_branch


def test_anomaly_detector_groups_transactions_by_store_nbr(db_session):
    add_branch(db_session, 150, name="Cabang Baru")
    add_branch(db_session, 151, name="Cabang Lain")
    start = date(2026, 12, 1)
    for day in range(6):
        for store_nbr, amount in ((150, 10_000.0), (151, 20_000.0)):
            db_session.add(
                Transaction(
                    branch_id=None,
                    store_nbr=store_nbr,
                    date=start + timedelta(days=day),
                    time=time(10, 0),
                    total_amount=amount,
                    payment_method="CASH",
                )
            )
    db_session.flush()

    results = AnomalyDetector(db_session).detect_anomalies()

    assert {row["store_nbr"] for row in results} == {150, 151}
    assert all(row.get("branch_id") is None for row in results)
