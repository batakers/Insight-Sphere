"""Perkiraan AI demo dan metrik model lewat API (SPEC 4.7)."""
import io
from datetime import date, timedelta

import pytest
from openpyxl import load_workbook

from domains.intelligence.models import AIModelMetric, AIPredictionLog
from tests.factories import add_branch

FORECASTS = "/api/analytics/forecasts"
METRICS = "/api/analytics/metrics"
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
    assert admin_client.get(FORECASTS).json() == {"horizon_days": 7, "date_from": None, "date_to": None, "items": []}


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


# ---------- Metrik model ----------


@pytest.fixture
def two_stores_with_metrics(db_session):
    for store_nbr in (1, 2):
        db_session.add(AIModelMetric(
            store_nbr=store_nbr, model_name="demand_forecast", metric_name="wape", metric_value=0.1 * store_nbr,
        ))
    db_session.commit()


def test_metrics_require_login(client):
    assert client.get(METRICS).status_code == 401


def test_metrics_follow_the_store_scope(admin_client, login_as, two_stores_with_metrics):
    assert sorted(row["store_nbr"] for row in admin_client.get(METRICS).json()) == [1, 2]
    for role in BRANCH_ROLES:
        client = login_as(role, store_nbr=1)
        assert [row["store_nbr"] for row in client.get(METRICS).json()] == [1]
        assert client.get(METRICS, params={"store_nbr": 2}).status_code == 403
