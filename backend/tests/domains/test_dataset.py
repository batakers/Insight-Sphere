"""Tests for ``GET /stores/`` (dataset store list).

The endpoint is not needed before login: no frontend page calls it, and the
Next.js proxy (``/api/backend/*``) refuses requests without a session cookie.
It therefore requires a JWT and scopes non-admin users to their own store.
"""

import pytest

from core.security import get_current_user_payload
from domains.dataset.models import Store
from main import app


@pytest.fixture
def seeded_stores(db_session):
    db_session.add_all(
        [
            Store(store_nbr=1, city="Quito", state="Pichincha", type="D", cluster=13),
            Store(store_nbr=2, city="Quito", state="Pichincha", type="D", cluster=13),
            Store(store_nbr=3, city="Guayaquil", state="Guayas", type="B", cluster=6),
        ]
    )
    db_session.commit()


@pytest.fixture
def payload_client(client):
    """Yield a function that authenticates ``client`` as an arbitrary JWT payload."""

    def _as(payload: dict):
        app.dependency_overrides[get_current_user_payload] = lambda: payload
        return client

    yield _as
    app.dependency_overrides.pop(get_current_user_payload, None)


def _store_nbrs(response) -> list[int]:
    return sorted(store["store_nbr"] for store in response.json())


def test_list_stores_rejects_unauthenticated_request(client, seeded_stores):
    response = client.get("/stores/")

    assert response.status_code == 401


def test_list_stores_rejects_invalid_token(client, seeded_stores):
    response = client.get("/stores/", headers={"Authorization": "Bearer not-a-jwt"})

    assert response.status_code == 401


def test_list_stores_admin_sees_all_stores(admin_client, seeded_stores):
    response = admin_client.get("/stores/")

    assert response.status_code == 200, response.text
    assert _store_nbrs(response) == [1, 2, 3]


def test_list_stores_owner_sees_all_stores(payload_client, seeded_stores):
    client = payload_client({"sub": "owner1", "role": "owner", "store_nbr": None})

    response = client.get("/stores/")

    assert response.status_code == 200, response.text
    assert _store_nbrs(response) == [1, 2, 3]


def test_list_stores_non_admin_sees_only_own_store(regular_client, seeded_stores):
    response = regular_client.get("/stores/")

    assert response.status_code == 200, response.text
    assert _store_nbrs(response) == [1]


def test_list_stores_unassigned_user_sees_nothing(payload_client, seeded_stores):
    client = payload_client({"sub": "cashier9", "role": "cashier", "store_nbr": None})

    response = client.get("/stores/")

    assert response.status_code == 200, response.text
    assert response.json() == []
