"""Query matriks Inventaris (R8) jalan di Postgres: outer join stok, cabang kosong, dan ringkasan yang sama."""

from __future__ import annotations

import random
import uuid

from sqlalchemy.orm import Session

from domains.branches.models import Branch
from domains.inventory.models import Inventory, Product
from domains.inventory.service import get_stock_matrix, get_stock_summary


def _product(session: Session, name: str, cost: float) -> Product:
    product = Product(
        sku=f"PG-INV-{uuid.uuid4().hex[:8]}",
        name=name,
        family="SCHOOL AND OFFICE SUPPLIES",
        category="Kertas",
        base_price=10_000.0,
        cost_price=cost,
    )
    session.add(product)
    session.flush()
    return product


def test_stock_matrix_on_postgres(pg_session: Session):
    first = random.randint(100_000, 899_999)
    second = first + 1
    for nbr in (first, second):
        pg_session.add(Branch(store_nbr=nbr, branch_code=f"PG-INV-{nbr}", name=f"Cabang {nbr}", address="-"))
    pg_session.flush()

    kertas = _product(pg_session, "Kertas PG", 40_000.0)
    _product(pg_session, "Gunting PG", 6_000.0)  # tanpa baris stok
    limits = {"min_stock": 10, "max_stock": 100, "reorder_point": 20}
    pg_session.add_all(
        [
            Inventory(product_id=kertas.id, store_nbr=first, current_stock=0, **limits),
            Inventory(product_id=kertas.id, store_nbr=second, current_stock=7, **limits),
        ]
    )
    pg_session.flush()

    data = get_stock_matrix(pg_session, store_nbr=second)
    assert data["branches"] == [{"store_nbr": second, "name": f"Cabang {second}"}]
    by_name = {p["name"]: p for p in data["products"]}
    assert [(c["store_nbr"], c["current_stock"]) for c in by_name["Kertas PG"]["stocks"]] == [(second, 7)]
    assert by_name["Gunting PG"]["stocks"] == []
    assert by_name["Kertas PG"]["cost_price"] == 40_000.0

    summary = get_stock_summary(pg_session, store_nbr=second)
    assert summary.critical + summary.out_of_stock == 1  # 7 ≤ min 10
    assert summary.low == 0
    assert summary.total_inventory_value == 280_000.0  # SUM di Postgres: numeric → float
    assert isinstance(summary.total_inventory_value, float)

    first_summary = get_stock_summary(pg_session, store_nbr=first)
    assert (first_summary.out_of_stock, first_summary.critical, first_summary.total_products) == (1, 0, 1)

    # Cabang di luar data: daftar cabang kosong, barang tetap ada tanpa stok (IN kosong di Postgres).
    empty = get_stock_matrix(pg_session, store_nbr=first + 500_000)
    assert empty["branches"] == []
    stocks = {p["name"]: p["stocks"] for p in empty["products"] if p["name"].endswith(" PG")}
    assert stocks == {"Gunting PG": [], "Kertas PG": []}
    zero = get_stock_summary(pg_session, store_nbr=first + 500_000)
    assert (zero.total_products, zero.total_inventory_value) == (0, 0.0)
