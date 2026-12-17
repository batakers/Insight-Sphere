from datetime import date

import pytest

from domains.intelligence.models import AIModelMetric, AIPredictionLog

STORE_SCOPED_ROLE_CASES = ["cashier", "inventory_manager"]
ANALYTICS_ENDPOINTS = ["/api/analytics/predictions", "/api/analytics/metrics"]


@pytest.fixture
def two_stores_with_analytics(db_session):
    """Satu prediksi dan satu metrik model untuk toko 1 dan toko 2."""
    for store_nbr in (1, 2):
        db_session.add(
            AIPredictionLog(
                store_nbr=store_nbr,
                family="GROCERY I",
                predicted_for_date=date(2026, 12, 18),
                prediction_type="DEMAND",
                predicted_value=10.0 * store_nbr,
                reasoning_text=f"Prediksi toko {store_nbr}",
            )
        )
        db_session.add(
            AIModelMetric(
                store_nbr=store_nbr,
                model_name="demand_forecast",
                metric_name="wape",
                metric_value=0.1 * store_nbr,
            )
        )
    db_session.commit()


@pytest.mark.parametrize("path", ANALYTICS_ENDPOINTS)
def test_analytics_requires_login(client, path):
    response = client.get(path)

    assert response.status_code == 401


@pytest.mark.parametrize("path", ANALYTICS_ENDPOINTS)
def test_analytics_admin_sees_all_stores(admin_client, two_stores_with_analytics, path):
    response = admin_client.get(path)

    assert response.status_code == 200
    assert sorted(row["store_nbr"] for row in response.json()) == [1, 2]


@pytest.mark.parametrize("path", ANALYTICS_ENDPOINTS)
@pytest.mark.parametrize("role", STORE_SCOPED_ROLE_CASES)
def test_analytics_defaults_to_own_store(login_as, two_stores_with_analytics, role, path):
    client = login_as(role, store_nbr=1)

    response = client.get(path)

    assert response.status_code == 200
    assert [row["store_nbr"] for row in response.json()] == [1]


@pytest.mark.parametrize("path", ANALYTICS_ENDPOINTS)
@pytest.mark.parametrize("role", STORE_SCOPED_ROLE_CASES)
def test_analytics_rejects_other_store(login_as, two_stores_with_analytics, role, path):
    client = login_as(role, store_nbr=1)

    response = client.get(path, params={"store_nbr": 2})

    assert response.status_code == 403



def test_predictions_leave_out_branch_anomaly_rows(admin_client, two_stores_with_analytics, db_session):
    db_session.add(
        AIPredictionLog(
            store_nbr=1,
            predicted_for_date=date(2026, 12, 18),
            prediction_type="branch_anomaly",
            predicted_value=-1.0,
            reasoning_text="ANOMALI",
        )
    )
    db_session.commit()

    response = admin_client.get("/api/analytics/predictions?store_nbr=1")

    assert response.status_code == 200, response.text
    assert [row["prediction_type"] for row in response.json()] == ["DEMAND"]
