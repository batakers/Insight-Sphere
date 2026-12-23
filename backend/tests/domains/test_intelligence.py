"""Perkiraan AI demo dan catatan batchnya lewat API (SPEC 4.7)."""
import io
from datetime import date, datetime, timedelta, timezone

import pytest
from openpyxl import load_workbook

from core import clock
from domains.intelligence import repository as intel_repo
from domains.intelligence.models import AIBatchRun, AIPredictionLog
from domains.settings import repository as settings_repo
from tests.factories import add_branch

FORECASTS = "/api/analytics/forecasts"
BATCHES = "/api/analytics/batches"
BRANCH_ROLES = ["cashier", "inventory_manager"]


def _row(store_nbr, family, per_day, previous, horizon=7, **over):
    details = {
        "favorita_store": store_nbr, "history": [90.0, previous], "usual": 9.0,
        "drivers": [{"factor": "sales", "effect": 1.5, "now": 12.0, "usual": 9.0}],
    }
    return AIPredictionLog(**{
        "store_nbr": store_nbr, "family": family, "predicted_for_date": date(2026, 12, 23) + timedelta(days=horizon),
        "prediction_type": "stock_demand", "predicted_value": per_day, "reasoning_text": "-",
        "horizon_days": horizon, "details": details, **over,
    })


@pytest.fixture
def forecasts(db_session):
    add_branch(db_session, 1, name="Cabang Melati")
    add_branch(db_session, 2, name="Cabang Kenanga")
    db_session.add_all([
        _row(1, "BEVERAGES", 11.0, 70.0), _row(2, "BEVERAGES", 6.0, 70.0), _row(1, "BOOKS", 0.9, 3.0),
        _row(1, "BEVERAGES", 20.0, 140.0, horizon=14),
        _row(1, "LAMA", 5.0, 5.0, details=None),
    ])
    db_session.commit()


def test_forecasts_put_the_largest_change_first_and_skip_tiny_groups(login_as, forecasts):
    body = login_as("owner").get(FORECASTS).json()

    assert [(row["family"], row["branch_name"], row["change"]) for row in body["items"]] == [
        ("BEVERAGES", "Cabang Kenanga", -0.4), ("BEVERAGES", "Cabang Melati", 0.1), ("BOOKS", "Cabang Melati", None),
    ]
    assert (body["items"][1]["total"], body["items"][1]["previous"]) == (77.0, 70.0)
    assert body["items"][0]["drivers"][0]["factor"] == "sales"
    assert (body["date_from"], body["date_to"]) == ("2026-12-24", "2026-12-30")


def test_forecasts_filter_by_horizon_and_branch(admin_client, forecasts):
    assert len(admin_client.get(FORECASTS, params={"horizon_days": 14}).json()["items"]) == 1
    assert len(admin_client.get(FORECASTS, params={"store_nbr": 2}).json()["items"]) == 1
    assert admin_client.get(FORECASTS, params={"horizon_days": 9}).status_code == 422


def test_forecasts_before_the_first_batch_are_empty(admin_client):
    assert admin_client.get(FORECASTS).json() == {
        "horizon_days": 7, "date_from": None, "date_to": None, "accuracy": None, "items": [],
    }


def test_forecast_file_says_where_the_numbers_come_from(admin_client, forecasts):
    response = admin_client.get(f"{FORECASTS}/file")

    assert response.status_code == 200
    sheet = load_workbook(io.BytesIO(response.content)).active
    rows = list(sheet.iter_rows(values_only=True))
    assert "Favorita" in rows[0][0] and "demo" in sheet.title
    assert rows[1] == ("BEVERAGES", "Cabang Kenanga", 2, 70, 42, -40)


@pytest.mark.parametrize("path", [FORECASTS, f"{FORECASTS}/file"])
def test_forecasts_are_for_admin_and_owner(client, login_as, path):
    assert client.get(path).status_code == 401
    for role in BRANCH_ROLES:
        assert login_as(role, store_nbr=1).get(path).status_code == 403


def test_forecasts_carry_the_accuracy_of_the_last_good_batch(admin_client, forecasts, db_session):
    old, last = [_accuracy(7, 0.2)], [_accuracy(7, 0.14)]
    db_session.add_all([_run(1, accuracy=old), _run(2, accuracy=last), _run(3, error="X")])
    db_session.commit()

    assert admin_client.get(FORECASTS).json()["accuracy"]["wape"] == 0.14
    assert admin_client.get(FORECASTS, params={"horizon_days": 14}).json()["accuracy"] is None


# ---------- MLOps ----------


def _accuracy(horizon, wape):
    return {
        "horizon_days": horizon, "wape": wape, "usual_wape": 0.18, "mae": 3.1, "bias": -0.02, "r2": 0.9,
        "forecasts": 21000,
    }


def _run(day, **over):
    started = datetime(2026, 12, day, 20, 5, tzinfo=timezone.utc)
    return AIBatchRun(**{
        "started_at": started, "finished_at": started + timedelta(seconds=40), "trigger": "schedule",
        "forecasts": 396, "branches": 3, **over,
    })


def test_batches_are_listed_newest_first_with_the_last_good_accuracy(admin_client, db_session):
    db_session.add_all([_run(1, accuracy=[_accuracy(7, 0.14)]), _run(2, error="ValueError: rusak", forecasts=0)])
    db_session.commit()

    body = admin_client.get(BATCHES).json()

    assert [(run["error"], run["forecasts"]) for run in body["runs"]] == [("ValueError: rusak", 0), (None, 396)]
    assert body["accuracy"] == [_accuracy(7, 0.14)]


def test_shop_months_count_from_the_first_sale_and_are_unknown_in_a_demo(admin_client, db_session, monkeypatch):
    monkeypatch.setattr(clock, "now_wib", lambda: datetime(2026, 12, 23, 9, 0, tzinfo=clock.WIB))
    assert admin_client.get(BATCHES).json()["shop_months"] == 0

    add_branch(db_session, 1)
    monkeypatch.setattr(intel_repo, "first_sale_day", lambda db: date(2026, 9, 20))
    assert admin_client.get(BATCHES).json()["shop_months"] == 3

    (settings_repo.find(db_session) or settings_repo.add(db_session)).is_demo = True
    db_session.flush()
    assert admin_client.get(BATCHES).json()["shop_months"] is None


def test_batches_are_for_admin_only(client, login_as):
    assert client.get(BATCHES).status_code == 401
    assert login_as("owner").get(BATCHES).status_code == 403
    for role in BRANCH_ROLES:
        assert login_as(role, store_nbr=1).get(BATCHES).status_code == 403
