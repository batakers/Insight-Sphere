"""Nilai stok (harga modal) hanya untuk admin, pemilik, dan manajer stok (SPEC 4.6, T3-09)."""
import pytest

from domains.inventory.models import Inventory, Product
from tests.factories import add_branch


@pytest.fixture
def stocked(db_session):
    add_branch(db_session, 1)
    product = Product(sku="A", name="A", family="X", category="X", base_price=2_000.0, cost_price=1_500.0)
    db_session.add(product)
    db_session.flush()
    db_session.add(Inventory(product_id=product.id, store_nbr=1, current_stock=4, min_stock=1, reorder_point=2))
    db_session.commit()


def _values(client):
    return [
        client.get("/inventory/stock/summary").json()["total_inventory_value"],
        client.get("/dashboard/overview").json()["inventory"]["total_inventory_value"],
    ]


def test_a_cashier_receives_counts_but_no_stock_value(login_as, stocked):
    client = login_as("cashier", 1)

    assert _values(client) == [None, None]
    assert client.get("/reporting/dashboard-stats").status_code == 403
    assert client.get("/inventory/stock/summary").json()["total_products"] == 1


@pytest.mark.parametrize(("role", "store_nbr"), [("admin", None), ("owner", None), ("inventory_manager", 1)])
def test_stock_roles_still_receive_it(login_as, stocked, role, store_nbr):
    client = login_as(role, store_nbr)

    assert _values(client) == [6_000.0] * 2
    assert client.get("/reporting/dashboard-stats").json()["inventory_value"] == 6_000.0
