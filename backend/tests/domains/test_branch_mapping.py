from datetime import date

from domains.dataset.models import Store
from domains.intelligence import model_runner
from domains.intelligence.branch_mapping import map_predictions_to_branches
from domains.intelligence.models import AIPredictionLog
from tests.factories import add_branch


def _kaggle_stores(db_session, *store_numbers):
    for store_nbr in store_numbers:
        db_session.add(Store(store_nbr=store_nbr, city="Quito", state="Pichincha", type="A", cluster=1))
    db_session.flush()


def _prediction(store_nbr, family="GROCERY I", value=10.0):
    return {
        "store_nbr": store_nbr,
        "family": family,
        "predicted_for_date": date(2026, 12, 20),
        "prediction_type": "stock_demand",
        "predicted_value": value,
        "prediction_level": "family",
        "horizon_days": 7,
    }


def _setup_branches(db_session):
    _kaggle_stores(db_session, 1, 3, 7)
    add_branch(db_session, 1, ml_store_nbr=1)
    add_branch(db_session, 101, ml_store_nbr=1)
    add_branch(db_session, 7, ml_store_nbr=3)
    add_branch(db_session, 9, ml_store_nbr=None)
    add_branch(db_session, 8, ml_store_nbr=3, is_active=False)


def test_predictions_are_copied_to_every_active_branch_mapped_to_the_kaggle_store(db_session):
    _setup_branches(db_session)
    kaggle = [_prediction(1, value=10.0), _prediction(3, value=30.0), _prediction(7, value=70.0)]

    mapped = map_predictions_to_branches(db_session, kaggle)

    assert sorted((row["store_nbr"], row["predicted_value"]) for row in mapped) == [
        (1, 10.0),
        (7, 30.0),
        (101, 10.0),
    ]
    assert all(row["family"] == "GROCERY I" for row in mapped)
    assert kaggle[0]["store_nbr"] == 1  # input tidak diubah


def test_daily_batch_saves_predictions_under_branch_store_nbr(db_session, monkeypatch):
    _setup_branches(db_session)

    class FakePredictor:
        def __init__(self, db):
            pass

        def predict_latest(self):
            return [_prediction(1), _prediction(3), _prediction(7)]

    class FakeDisaggregator:
        def __init__(self, db):
            pass

        def disaggregate(self, family_results):
            return [{**row, "prediction_level": "product"} for row in family_results]

    class FakeDetector:
        def __init__(self, db):
            pass

        def detect_anomalies(self):
            return []

    monkeypatch.setattr(model_runner, "StockAggressivePredictor", FakePredictor)
    monkeypatch.setattr(model_runner, "DemandDisaggregator", FakeDisaggregator)
    monkeypatch.setattr(model_runner, "AnomalyDetector", FakeDetector)

    result = model_runner.run_daily_ml_batch(db_session)

    assert result["status"] == "success"
    saved = {(row.store_nbr, row.prediction_level) for row in db_session.query(AIPredictionLog).all()}
    assert saved == {(nbr, level) for nbr in (1, 7, 101) for level in ("family", "product")}
