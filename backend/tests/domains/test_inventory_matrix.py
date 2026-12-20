"""Matriks stok barang × cabang untuk halaman Inventaris (R8, SPEC 7 Tahap 1R).

Data tetap dengan jawaban yang dihitung tangan. Aturan status sel (SPEC R8):
habis = stok ≤ 0, kritis = stok ≤ minimum, pesan ulang = minimum < stok ≤ batas
pesan (tidak pernah terjadi kalau batas pesan ≤ minimum). Jumlah sel habis + kritis harus sama
dengan `critical + out_of_stock` dari `GET /inventory/stock/summary`, angka
yang dipakai kartu Beranda dan angka menu Inventaris.
"""
from datetime import datetime, timezone

import pytest

from domains.inventory.models import Inventory, Product
from domains.inventory.service import get_stock_matrix
from tests.factories import add_branch

URL = "/inventory/stock/matrix"
SUMMARY_URL = "/inventory/stock/summary"


def _product(db, name, category, *, cost=0.0, base=5_000.0, default=None, supplier=None, unit="pcs", active=True):
    product = Product(
        sku=f"SKU-{name.upper().replace(' ', '-')}",
        name=name,
        family="SCHOOL AND OFFICE SUPPLIES",
        category=category,
        unit=unit,
        base_price=base,
        default_price=default,
        cost_price=cost,
        supplier=supplier,
        is_active=active,
        deleted_at=None if active else datetime(2026, 12, 1, tzinfo=timezone.utc),
    )
    db.add(product)
    db.flush()
    return product


def _stock(db, product, store_nbr, current, min_stock, reorder_point):
    db.add(
        Inventory(
            product_id=product.id,
            store_nbr=store_nbr,
            current_stock=current,
            min_stock=min_stock,
            max_stock=500,
            reorder_point=reorder_point,
        )
    )


@pytest.fixture
def matrix_data(db_session):
    """Tiga cabang aktif, satu cabang nonaktif, enam barang aktif, satu barang nonaktif.

    Sel dalam cakupan (cabang 1-3, barang aktif):
      Buku Gambar A4  b1 0 habis · b2 15 pesan ulang (≤ 20) · b3 30 aman
      Map Plastik     b1 3 kritis · b2 24 kritis (= min) · b3 25 pesan ulang (≤ 30)
      Pulpen          b1 84 aman · b2 40 pesan ulang (= batas) · b3 41 aman
      Spidol          b1 5 kritis · b2 10 kritis (= min) · b3 11 aman (batas 10 ≤ min, tidak ada pesan ulang)
      Lem Kertas      b1 12 aman, tanpa baris di b2 dan b3
      Gunting         tanpa baris stok sama sekali
    Habis 1, kritis 4, pesan ulang 3.

    Di luar cakupan: cabang 4 nonaktif (Buku 0, Pulpen 50) dan Kalkulator nonaktif (b1 0).
    """
    for nbr in (1, 2, 3):
        add_branch(db_session, nbr, name=f"Cabang {nbr}")
    add_branch(db_session, 4, name="Cabang Tutup", is_active=False)

    buku = _product(db_session, "Buku Gambar A4", "Kertas", cost=3_500, supplier="PT Kertas Jaya")
    map_ = _product(db_session, "Map Plastik", "Map", cost=0.0, base=3_000, default=2_500)
    pulpen = _product(db_session, "Pulpen", "Alat tulis", cost=1_500)
    spidol = _product(db_session, "Spidol", "Alat tulis", cost=4_000)
    lem = _product(db_session, "Lem Kertas", "Perekat", cost=2_000, unit="botol")
    _product(db_session, "Gunting", "Alat tulis", cost=6_000)
    kalkulator = _product(db_session, "Kalkulator", "Elektronik", cost=50_000, active=False)

    _stock(db_session, buku, 1, 0, 10, 20)
    _stock(db_session, buku, 2, 15, 10, 20)
    _stock(db_session, buku, 3, 30, 10, 20)
    _stock(db_session, buku, 4, 0, 10, 20)  # cabang nonaktif
    _stock(db_session, map_, 1, 3, 24, 30)
    _stock(db_session, map_, 2, 24, 24, 30)
    _stock(db_session, map_, 3, 25, 24, 30)
    _stock(db_session, pulpen, 1, 84, 24, 40)
    _stock(db_session, pulpen, 2, 40, 24, 40)
    _stock(db_session, pulpen, 3, 41, 24, 40)
    _stock(db_session, pulpen, 4, 50, 24, 40)  # cabang nonaktif
    _stock(db_session, spidol, 1, 5, 10, 8)
    _stock(db_session, spidol, 2, 10, 10, 5)
    _stock(db_session, spidol, 3, 11, 10, 10)
    _stock(db_session, lem, 1, 12, 5, 10)
    _stock(db_session, kalkulator, 1, 0, 2, 4)  # barang nonaktif
    db_session.commit()


def _cell_state(cell):
    """Aturan SPEC R8, ditulis ulang di sini supaya test tidak memakai kode yang dites."""
    if cell["current_stock"] <= 0:
        return "habis"
    if cell["current_stock"] <= cell["min_stock"]:
        return "kritis"
    if cell["current_stock"] <= cell["reorder_point"]:
        return "pesan_ulang"
    return "aman"


def _states(data):
    counts = {"habis": 0, "kritis": 0, "pesan_ulang": 0, "aman": 0}
    for product in data["products"]:
        for cell in product["stocks"]:
            counts[_cell_state(cell)] += 1
    return counts


def _cells(data, name):
    product = next(p for p in data["products"] if p["name"] == name)
    return [(c["store_nbr"], c["current_stock"], c["min_stock"], c["reorder_point"]) for c in product["stocks"]]


def test_matrix_requires_login(client):
    assert client.get(URL).status_code == 401


def test_matrix_lists_active_branches_and_active_products(admin_client, matrix_data):
    response = admin_client.get(URL)
    assert response.status_code == 200, response.text
    data = response.json()

    assert data["branches"] == [
        {"store_nbr": 1, "name": "Cabang 1"},
        {"store_nbr": 2, "name": "Cabang 2"},
        {"store_nbr": 3, "name": "Cabang 3"},
    ]
    assert [p["name"] for p in data["products"]] == [
        "Buku Gambar A4",
        "Gunting",
        "Lem Kertas",
        "Map Plastik",
        "Pulpen",
        "Spidol",
    ]


def test_matrix_cells_per_branch_skip_inactive_branch(admin_client, matrix_data):
    data = admin_client.get(URL).json()

    assert _cells(data, "Buku Gambar A4") == [(1, 0, 10, 20), (2, 15, 10, 20), (3, 30, 10, 20)]
    assert _cells(data, "Pulpen") == [(1, 84, 24, 40), (2, 40, 24, 40), (3, 41, 24, 40)]
    assert _cells(data, "Lem Kertas") == [(1, 12, 5, 10)]
    assert _cells(data, "Gunting") == []


def test_matrix_product_fields_are_the_real_ones(admin_client, matrix_data):
    data = admin_client.get(URL).json()
    by_name = {p["name"]: p for p in data["products"]}

    buku = by_name["Buku Gambar A4"]
    assert buku["sku"] == "SKU-BUKU-GAMBAR-A4"
    assert buku["category"] == "Kertas"
    assert buku["unit"] == "pcs"
    assert buku["price"] == 5_000.0
    assert buku["cost_price"] == 3_500.0
    assert buku["supplier"] == "PT Kertas Jaya"
    assert buku["image_url"] is None
    assert isinstance(buku["product_id"], str)

    # Harga jual = harga kasir (default_price kalau diisi); harga modal 0 = belum diisi.
    assert by_name["Map Plastik"]["price"] == 2_500.0
    assert by_name["Map Plastik"]["cost_price"] == 0.0
    assert by_name["Lem Kertas"]["unit"] == "botol"


def test_matrix_states_follow_the_spec_rule(admin_client, matrix_data):
    data = admin_client.get(URL).json()
    assert _states(data) == {"habis": 1, "kritis": 4, "pesan_ulang": 3, "aman": 5}


def test_summary_counts_the_same_rows_as_the_matrix(admin_client, matrix_data):
    """Barang nonaktif dan cabang nonaktif tidak ikut dihitung, di ringkasan maupun di matriks."""
    summary = admin_client.get(SUMMARY_URL).json()
    data = admin_client.get(URL).json()
    states = _states(data)

    assert summary["out_of_stock"] == 1
    assert summary["critical"] == 4
    assert summary["out_of_stock"] + summary["critical"] == states["habis"] + states["kritis"]
    assert summary["total_products"] == 13  # baris stok yang dihitung
    assert summary["total_products"] == sum(len(p["stocks"]) for p in data["products"])

    # 45 × 3.500 + 165 × 1.500 + 26 × 4.000 + 12 × 2.000 = 533.000 (Map tanpa harga modal = 0)
    assert summary["total_inventory_value"] == 533_000.0
    by_cost = sum(c["current_stock"] * p["cost_price"] for p in data["products"] for c in p["stocks"])
    assert by_cost == summary["total_inventory_value"]


@pytest.mark.parametrize("role", ["inventory_manager", "cashier"])
def test_matrix_store_role_sees_only_own_branch(login_as, matrix_data, role):
    client = login_as(role, store_nbr=2)
    data = client.get(URL).json()

    assert data["branches"] == [{"store_nbr": 2, "name": "Cabang 2"}]
    assert _cells(data, "Buku Gambar A4") == [(2, 15, 10, 20)]
    assert _cells(data, "Map Plastik") == [(2, 24, 24, 30)]
    assert _cells(data, "Lem Kertas") == []
    assert _states(data) == {"habis": 0, "kritis": 2, "pesan_ulang": 2, "aman": 0}

    summary = client.get(SUMMARY_URL).json()
    assert summary["critical"] + summary["out_of_stock"] == 2


@pytest.mark.parametrize("role", ["inventory_manager", "cashier"])
def test_matrix_store_role_rejects_other_branch(login_as, matrix_data, role):
    response = login_as(role, store_nbr=2).get(URL, params={"store_nbr": 1})
    assert response.status_code == 403


def test_matrix_store_role_without_branch_is_rejected(login_as, matrix_data):
    assert login_as("inventory_manager", store_nbr=None).get(URL).status_code == 403


@pytest.mark.parametrize("role", ["admin", "owner"])
def test_matrix_admin_owner_can_pick_one_branch(login_as, matrix_data, role):
    data = login_as(role).get(URL, params={"store_nbr": 3}).json()

    assert data["branches"] == [{"store_nbr": 3, "name": "Cabang 3"}]
    assert _cells(data, "Pulpen") == [(3, 41, 24, 40)]
    assert _states(data) == {"habis": 0, "kritis": 0, "pesan_ulang": 1, "aman": 3}


def test_matrix_inactive_branch_is_empty_not_global(admin_client, matrix_data):
    data = admin_client.get(URL, params={"store_nbr": 4}).json()

    assert data["branches"] == []
    assert all(p["stocks"] == [] for p in data["products"])


def test_matrix_empty_store(admin_client, db_session):
    add_branch(db_session, 1, name="Cabang 1")
    db_session.commit()

    data = admin_client.get(URL).json()
    assert data == {"branches": [{"store_nbr": 1, "name": "Cabang 1"}], "products": []}


def _count_queries(db_session, **kwargs) -> int:
    from sqlalchemy import event

    statements = []

    def _record(conn, cursor, statement, parameters, context, executemany):
        statements.append(statement)

    connection = db_session.connection()
    event.listen(connection, "before_cursor_execute", _record)
    try:
        get_stock_matrix(db_session, **kwargs)
    finally:
        event.remove(connection, "before_cursor_execute", _record)
    return len(statements)


def test_matrix_query_count_does_not_grow_with_branches_or_products(db_session, matrix_data):
    one_branch = _count_queries(db_session, store_nbr=1)
    all_branches = _count_queries(db_session, store_nbr=None)

    assert one_branch == all_branches
    assert all_branches <= 2  # cabang, lalu barang beserta stoknya
