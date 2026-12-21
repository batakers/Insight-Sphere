"""Matriks stok barang × cabang untuk halaman Inventaris (R8, SPEC 7 Tahap 1R).

Data tetap dengan jawaban yang dihitung tangan. Aturan status sel (SPEC 4.6):
habis = stok ≤ 0, kritis = stok ≤ minimum, pesan ulang = minimum < stok ≤ batas
pesan (tidak pernah terjadi kalau batas pesan ≤ minimum). Ringkasan stok memakai
aturan yang sama: `out_of_stock` = habis, `critical` = kritis, `low` = pesan ulang.
Jumlah sel habis + kritis = `critical + out_of_stock`, angka yang dipakai kartu
Beranda dan angka menu Inventaris.
"""
from datetime import datetime, timezone

import pytest

from domains.inventory.models import Inventory, Product
from domains.inventory.service import determine_stock_status, get_stock_matrix, get_stock_summary
from tests.factories import add_branch

URL = "/inventory/stock/matrix"
SUMMARY_URL = "/inventory/stock/summary"
DELETED_AT = datetime(2026, 12, 1, tzinfo=timezone.utc)


def _product(
    db, name, category, *, cost=0.0, base=5_000.0, default=None, supplier=None, unit="pcs", active=True, deleted=None
):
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
        deleted_at=DELETED_AT if (deleted if deleted is not None else not active) else None,
    )
    db.add(product)
    db.flush()
    return product


def _stock(db, product, store_nbr, current, min_stock, reorder_point, max_stock=500):
    db.add(
        Inventory(
            product_id=product.id,
            store_nbr=store_nbr,
            current_stock=current,
            min_stock=min_stock,
            max_stock=max_stock,
            reorder_point=reorder_point,
        )
    )


@pytest.fixture
def matrix_data(db_session):
    """Tiga cabang aktif, enam barang aktif, dan data di luar cakupan.

    Sel dalam cakupan (cabang 1-3, barang aktif):
      Buku Gambar A4  b1 0 habis · b2 15 pesan ulang (≤ 20) · b3 30 aman
      Map Plastik     b1 3 kritis · b2 24 kritis (= min) · b3 25 pesan ulang (≤ 30)
      Pulpen          b1 84 aman · b2 40 pesan ulang (= batas) · b3 41 aman
      Spidol          b1 5 kritis · b2 10 kritis (= min) · b3 11 aman (batas 10 ≤ min, tidak ada pesan ulang)
      Lem Kertas      b1 12 aman, tanpa baris di b2 dan b3
      Gunting         tanpa baris stok sama sekali
    Habis 1, kritis 4, pesan ulang 3, aman 5 (13 baris).

    Di luar cakupan:
      cabang 4 nonaktif (Buku 0, Pulpen 50);
      cabang 5 aktif tetapi dihapus (Buku 0, Pulpen 30);
      Kalkulator nonaktif dan dihapus (b1 0);
      Penghapus Lama aktif tetapi dihapus (b1 0, b2 7 dengan min 10).
    """
    for nbr in (1, 2, 3):
        add_branch(db_session, nbr, name=f"Cabang {nbr}")
    add_branch(db_session, 4, name="Cabang Tutup", is_active=False)
    add_branch(db_session, 5, name="Cabang Dihapus", is_active=True, deleted_at=DELETED_AT)

    buku = _product(db_session, "Buku Gambar A4", "Kertas", cost=3_500, supplier="PT Kertas Jaya")
    map_ = _product(db_session, "Map Plastik", "Map", cost=0.0, base=3_000, default=2_500)
    pulpen = _product(db_session, "Pulpen", "Alat tulis", cost=1_500)
    spidol = _product(db_session, "Spidol", "Alat tulis", cost=4_000)
    lem = _product(db_session, "Lem Kertas", "Perekat", cost=2_000, unit="botol")
    _product(db_session, "Gunting", "Alat tulis", cost=6_000)
    kalkulator = _product(db_session, "Kalkulator", "Elektronik", cost=50_000, active=False)
    penghapus = _product(db_session, "Penghapus Lama", "Alat tulis", cost=1_000, active=True, deleted=True)

    _stock(db_session, buku, 1, 0, 10, 20)
    _stock(db_session, buku, 2, 15, 10, 20)
    _stock(db_session, buku, 3, 30, 10, 20)
    _stock(db_session, buku, 4, 0, 10, 20)  # cabang nonaktif
    _stock(db_session, buku, 5, 0, 10, 20)  # cabang dihapus
    _stock(db_session, map_, 1, 3, 24, 30)
    _stock(db_session, map_, 2, 24, 24, 30)
    _stock(db_session, map_, 3, 25, 24, 30)
    _stock(db_session, pulpen, 1, 84, 24, 40)
    _stock(db_session, pulpen, 2, 40, 24, 40)
    _stock(db_session, pulpen, 3, 41, 24, 40)
    _stock(db_session, pulpen, 4, 50, 24, 40)  # cabang nonaktif
    _stock(db_session, pulpen, 5, 30, 24, 40)  # cabang dihapus
    _stock(db_session, spidol, 1, 5, 10, 8)
    _stock(db_session, spidol, 2, 10, 10, 5)
    _stock(db_session, spidol, 3, 11, 10, 10)
    _stock(db_session, lem, 1, 12, 5, 10)
    _stock(db_session, kalkulator, 1, 0, 2, 4)  # barang nonaktif
    _stock(db_session, penghapus, 1, 0, 10, 20)  # barang dihapus
    _stock(db_session, penghapus, 2, 7, 10, 20)  # barang dihapus
    db_session.commit()


def _cell_state(cell):
    """Aturan SPEC 4.6, ditulis ulang di sini supaya test tidak memakai kode yang dites."""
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

    # Cabang 4 (nonaktif) dan 5 (dihapus) tidak ikut; Kalkulator dan Penghapus Lama juga tidak.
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


def test_matrix_cells_per_branch_skip_inactive_and_deleted_branches(admin_client, matrix_data):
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


def test_summary_counts_the_same_rows_and_states_as_the_matrix(admin_client, matrix_data):
    """Barang dan cabang yang nonaktif atau dihapus tidak ikut, di ringkasan maupun di matriks."""
    summary = admin_client.get(SUMMARY_URL).json()
    data = admin_client.get(URL).json()
    states = _states(data)

    # 45 × 3.500 + 165 × 1.500 + 26 × 4.000 + 12 × 2.000 = 533.000 (Map tanpa harga modal = 0)
    assert summary == {
        "total_products": 13,
        "out_of_stock": 1,
        "critical": 4,
        "low": 3,
        "overstock": 0,
        "safe": 5,
        "total_inventory_value": 533_000.0,
    }
    assert summary["out_of_stock"] == states["habis"]
    assert summary["critical"] == states["kritis"]
    assert summary["low"] == states["pesan_ulang"]
    assert summary["total_products"] == sum(len(p["stocks"]) for p in data["products"])
    by_cost = sum(c["current_stock"] * p["cost_price"] for p in data["products"] for c in p["stocks"])
    assert by_cost == summary["total_inventory_value"]


@pytest.mark.parametrize("store_nbr", [4, 5])
def test_summary_for_an_inactive_or_deleted_branch_is_zero(admin_client, matrix_data, store_nbr):
    summary = admin_client.get(SUMMARY_URL, params={"store_nbr": store_nbr}).json()
    assert summary == {
        "total_products": 0,
        "out_of_stock": 0,
        "critical": 0,
        "low": 0,
        "overstock": 0,
        "safe": 0,
        "total_inventory_value": 0.0,
    }


def test_stock_value_counts_negative_stock_like_the_matrix(admin_client, db_session):
    """Stok minus (penjualan offline, 4.2) mengurangi nilai, sama di ringkasan dan matriks."""
    add_branch(db_session, 1, name="Cabang 1")
    minus = _product(db_session, "Kertas Minus", "Kertas", cost=1_000)
    plus = _product(db_session, "Kertas Plus", "Kertas", cost=1_000)
    _stock(db_session, minus, 1, -2, 5, 10)
    _stock(db_session, plus, 1, 5, 5, 10)
    db_session.commit()

    summary = admin_client.get(SUMMARY_URL).json()
    data = admin_client.get(URL).json()

    assert summary["out_of_stock"] == 1  # -2 ≤ 0
    assert summary["critical"] == 1  # 5 ≤ min 5
    assert summary["total_inventory_value"] == 3_000.0  # -2 × 1.000 + 5 × 1.000
    assert sum(c["current_stock"] * p["cost_price"] for p in data["products"] for c in p["stocks"]) == 3_000.0


@pytest.mark.parametrize(
    ("current", "min_stock", "max_stock", "reorder_point", "expected"),
    [
        (0, 10, 100, 20, "OUT_OF_STOCK"),
        (-3, 10, 100, 20, "OUT_OF_STOCK"),
        (10, 10, 100, 20, "CRITICAL"),
        (11, 10, 100, 20, "LOW"),
        (20, 10, 100, 20, "LOW"),
        (21, 10, 100, 20, "SAFE"),
        (14, 10, 100, 8, "SAFE"),  # batas pesan ≤ minimum: tidak pernah LOW
        (12, 10, 100, 10, "SAFE"),
        (100, 10, 100, 20, "OVERSTOCK"),
    ],
)
def test_stock_status_low_is_the_reorder_rule(current, min_stock, max_stock, reorder_point, expected):
    assert determine_stock_status(current, min_stock, max_stock, reorder_point) == expected


def test_stock_list_status_uses_the_reorder_rule(admin_client, matrix_data):
    rows = admin_client.get("/inventory/stock", params={"store_nbr": 2}).json()
    by_sku = {row["product_sku"]: row["status"] for row in rows}
    assert by_sku["SKU-BUKU-GAMBAR-A4"] == "LOW"  # 15: min 10 < 15 ≤ 20
    assert by_sku["SKU-PULPEN"] == "LOW"  # 40 = batas pesan
    assert by_sku["SKU-MAP-PLASTIK"] == "CRITICAL"


def test_matrix_inventory_manager_sees_only_own_branch(login_as, matrix_data):
    client = login_as("inventory_manager", store_nbr=2)
    data = client.get(URL).json()

    assert data["branches"] == [{"store_nbr": 2, "name": "Cabang 2"}]
    assert _cells(data, "Buku Gambar A4") == [(2, 15, 10, 20)]
    assert _cells(data, "Map Plastik") == [(2, 24, 24, 30)]
    assert _cells(data, "Lem Kertas") == []
    assert _states(data) == {"habis": 0, "kritis": 2, "pesan_ulang": 2, "aman": 0}

    summary = client.get(SUMMARY_URL).json()
    assert summary["critical"] + summary["out_of_stock"] == 2
    assert summary["low"] == 2


def test_matrix_inventory_manager_rejects_other_branch(login_as, matrix_data):
    response = login_as("inventory_manager", store_nbr=2).get(URL, params={"store_nbr": 1})
    assert response.status_code == 403


def test_matrix_store_role_without_branch_is_rejected(login_as, matrix_data):
    assert login_as("inventory_manager", store_nbr=None).get(URL).status_code == 403


def test_matrix_is_closed_to_cashiers(login_as, matrix_data):
    """Matriks membawa harga modal dan supplier: hanya admin, pemilik, dan manajer stok."""
    assert login_as("cashier", store_nbr=2).get(URL).status_code == 403


def test_matrix_is_closed_to_unknown_roles(regular_client, matrix_data):
    assert regular_client.get(URL).status_code == 403


@pytest.mark.parametrize("role", ["admin", "owner"])
def test_matrix_admin_owner_can_pick_one_branch(login_as, matrix_data, role):
    data = login_as(role).get(URL, params={"store_nbr": 3}).json()

    assert data["branches"] == [{"store_nbr": 3, "name": "Cabang 3"}]
    assert _cells(data, "Pulpen") == [(3, 41, 24, 40)]
    assert _states(data) == {"habis": 0, "kritis": 0, "pesan_ulang": 1, "aman": 3}


@pytest.mark.parametrize("store_nbr", [4, 5])
def test_matrix_inactive_or_deleted_branch_is_empty_not_global(admin_client, matrix_data, store_nbr):
    data = admin_client.get(URL, params={"store_nbr": store_nbr}).json()

    assert data["branches"] == []
    assert all(p["stocks"] == [] for p in data["products"])


def test_matrix_empty_store(admin_client, db_session):
    add_branch(db_session, 1, name="Cabang 1")
    db_session.commit()

    data = admin_client.get(URL).json()
    assert data == {"branches": [{"store_nbr": 1, "name": "Cabang 1"}], "products": []}


def _count_queries(db_session, fn, **kwargs) -> int:
    from sqlalchemy import event

    statements = []

    def _record(conn, cursor, statement, parameters, context, executemany):
        statements.append(statement)

    connection = db_session.connection()
    event.listen(connection, "before_cursor_execute", _record)
    try:
        fn(db_session, **kwargs)
    finally:
        event.remove(connection, "before_cursor_execute", _record)
    return len(statements)


def test_matrix_uses_two_queries_whatever_the_branch_count(db_session, matrix_data):
    assert _count_queries(db_session, get_stock_matrix, store_nbr=1) == 2  # cabang, lalu barang beserta stoknya
    assert _count_queries(db_session, get_stock_matrix, store_nbr=None) == 2


def test_summary_is_one_aggregate_query(db_session, matrix_data):
    assert _count_queries(db_session, get_stock_summary, store_nbr=None) == 1
    assert _count_queries(db_session, get_stock_summary, store_nbr=2) == 1
