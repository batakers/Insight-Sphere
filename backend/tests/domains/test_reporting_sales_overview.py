"""GET /reporting/sales-overview (R7): omzet per cabang dan terlaris untuk halaman Laporan.

Data tetap. Jam "sekarang" dibekukan di Jumat 18 Des 2026 14.30 WIB. Semua angka yang
diharapkan dihitung tangan di komentar fixture dan ditulis sebagai angka jadi, tidak
memakai kode service.

Aturan pembanding: periode sebelumnya yang sejenis, sepanjang waktu yang sudah berjalan.
1-18 Des sampai 14.30 dibandingkan dengan 1-18 Nov sampai 14.30. Kalau periode sebelumnya
lebih pendek (31 Mar -> Februari), pembandingnya seluruh periode sebelumnya.
"""
from datetime import date, datetime, time

import pytest

from core import clock
from core.clock import WIB
from domains.inventory.models import Product
from domains.reporting.service import get_sales_overview
from domains.sales.models import Transaction, TransactionItem
from tests.factories import add_branch

URL = "/reporting/sales-overview"
AS_OF = datetime(2026, 12, 18, 14, 30, tzinfo=WIB)  # Jumat, 14.30 WIB
AS_OF_PARAMS = {"as_of": AS_OF.isoformat()}
STORE_SCOPED_ROLE_CASES = ["cashier", "inventory_manager"]


@pytest.fixture(autouse=True)
def frozen_now(monkeypatch):
    monkeypatch.setattr(clock, "now_wib", lambda: AS_OF)
    return AS_OF


def _sale(db, store_nbr: int, day: date, hhmm: str, amount: float, items=()):
    """Satu transaksi dengan tanggal dan jam WIB yang ditulis langsung."""
    transaction = Transaction(
        store_nbr=store_nbr,
        date=day,
        time=time.fromisoformat(hhmm),
        total_amount=float(amount),
        payment_method="CASH",
    )
    db.add(transaction)
    db.flush()
    for product, quantity, price in items:
        db.add(
            TransactionItem(
                transaction_id=transaction.id,
                product_id=product.id,
                quantity=quantity,
                unit_price_at_time=float(price),
                subtotal=float(quantity * price),
            )
        )
    return transaction


def _products(db, names):
    products = {
        name: Product(
            sku=f"LAP-{index}",
            name=name,
            family="SCHOOL AND OFFICE SUPPLIES",
            category="ATK",
            unit="pcs",
            base_price=1000.0,
            cost_price=500.0,
        )
        for index, name in enumerate(names)
    }
    db.add_all(products.values())
    db.flush()
    return products


@pytest.fixture
def report_data(db_session):
    """Lima cabang. Jawaban yang dipakai test:

    Cabang 1 "Cempaka Putih" (aktif):
      - 1 Jul 00.00 7.000; 17 Sep 14.30 10.000; 17 Sep 14.31 20.000; 30 Sep 23.59 5.000.
      - 31 Okt 23.59 999.000.
      - 1 Nov 09.00 100.000 (Kertas HVS 2 x 50.000); 18 Nov 14.30 50.000; 18 Nov 14.31 70.000;
        25 Nov 10.00 200.000.
      - 1 Des 00.00 120.000 (Kertas HVS 2 x 50.000 + Pulpen 4 x 5.000); 10 Des 12.00 60.000
        (Fotokopi 300 x 200); 18 Des 14.30 30.000 (Pulpen 6 x 5.000); 18 Des 14.31 40.000
        (Map 1 x 40.000, sesudah as_of, tidak dihitung di mana pun).
    Cabang 2 "Rawamangun" (aktif):
      - 15 Jun 2025 12.00 17.000; 18 Des 2025 14.30 11.000; 18 Des 2025 14.31 13.000.
      - 5 Nov 11.00 80.000; 30 Nov 20.00 40.000.
      - 2 Des 11.00 90.000 (Fotokopi 450 x 200); 17 Des 23.59 45.000 (Map 1 x 45.000).
    Cabang 3 "Bekasi Timur" (aktif): 5 Des 10.00 15.000 (Jilid 3 x 5.000).
    Cabang 4 "Matraman" (aktif): tanpa transaksi.
    Cabang 5 "Kisaran" (nonaktif): 3 Des 10.00 500.000 (Tinta 5 x 100.000). Omzetnya tetap
      dihitung, karena penjualannya sungguh terjadi.

    Bulan ini (1-18 Des 14.30) vs 1-18 Nov 14.30, bulan lalu penuh 1-30 Nov:
      cabang 1: 120.000 + 60.000 + 30.000 = 210.000 (3) | 100.000 + 50.000 = 150.000 (2)
                | 100.000 + 50.000 + 70.000 + 200.000 = 420.000 (4)
      cabang 2: 90.000 + 45.000 = 135.000 (2) | 80.000 (1) | 80.000 + 40.000 = 120.000 (2)
      cabang 3: 15.000 (1) | 0 | 0
      cabang 4: 0 | 0 | 0
      cabang 5: 500.000 (1) | 0 | 0
      total:    860.000 (7) | 230.000 (3) | 540.000 (6)
    """
    db = db_session
    p = _products(db, ["Kertas HVS", "Pulpen", "Fotokopi", "Map", "Jilid", "Tinta"])
    add_branch(db, 1, name="Cempaka Putih")
    add_branch(db, 2, name="Rawamangun")
    add_branch(db, 3, name="Bekasi Timur")
    add_branch(db, 4, name="Matraman")
    add_branch(db, 5, name="Kisaran", is_active=False)

    # Cabang 1
    _sale(db, 1, date(2026, 7, 1), "00:00", 7_000)
    _sale(db, 1, date(2026, 9, 17), "14:30", 10_000)
    _sale(db, 1, date(2026, 9, 17), "14:31", 20_000)
    _sale(db, 1, date(2026, 9, 30), "23:59", 5_000)
    _sale(db, 1, date(2026, 10, 31), "23:59", 999_000)
    _sale(db, 1, date(2026, 11, 1), "09:00", 100_000, [(p["Kertas HVS"], 2, 50_000)])
    _sale(db, 1, date(2026, 11, 18), "14:30", 50_000)
    _sale(db, 1, date(2026, 11, 18), "14:31", 70_000)
    _sale(db, 1, date(2026, 11, 25), "10:00", 200_000)
    _sale(db, 1, date(2026, 12, 1), "00:00", 120_000, [(p["Kertas HVS"], 2, 50_000), (p["Pulpen"], 4, 5_000)])
    _sale(db, 1, date(2026, 12, 10), "12:00", 60_000, [(p["Fotokopi"], 300, 200)])
    _sale(db, 1, date(2026, 12, 18), "14:30", 30_000, [(p["Pulpen"], 6, 5_000)])
    _sale(db, 1, date(2026, 12, 18), "14:31", 40_000, [(p["Map"], 1, 40_000)])

    # Cabang 2
    _sale(db, 2, date(2025, 6, 15), "12:00", 17_000)
    _sale(db, 2, date(2025, 12, 18), "14:30", 11_000)
    _sale(db, 2, date(2025, 12, 18), "14:31", 13_000)
    _sale(db, 2, date(2026, 11, 5), "11:00", 80_000)
    _sale(db, 2, date(2026, 11, 30), "20:00", 40_000)
    _sale(db, 2, date(2026, 12, 2), "11:00", 90_000, [(p["Fotokopi"], 450, 200)])
    _sale(db, 2, date(2026, 12, 17), "23:59", 45_000, [(p["Map"], 1, 45_000)])

    # Cabang 3 dan 5
    _sale(db, 3, date(2026, 12, 5), "10:00", 15_000, [(p["Jilid"], 3, 5_000)])
    _sale(db, 5, date(2026, 12, 3), "10:00", 500_000, [(p["Tinta"], 5, 100_000)])

    db.commit()


def _get(client, **params):
    response = client.get(URL, params={**AS_OF_PARAMS, **params})
    assert response.status_code == 200, response.text
    return response.json()


def _figures(figures):
    return (figures["revenue"], figures["transactions"])


def _rows(data):
    return {row["store_nbr"]: row for row in data["branches"]}


def test_sales_overview_fixture_dates_follow_2026_calendar():
    assert date(2026, 12, 18).weekday() == 4  # Jumat
    assert date(2026, 12, 14).weekday() == 0  # Senin, awal minggu ini
    assert date(2026, 12, 7).weekday() == 0


def test_sales_overview_requires_login(client):
    assert client.get(URL).status_code == 401


def test_sales_overview_returns_expected_shape(admin_client, report_data):
    data = _get(admin_client)

    assert set(data) == {"as_of", "period", "windows", "totals", "branches", "top_products"}
    assert data["as_of"] == "2026-12-18T14:30:00+07:00"
    assert data["period"] == "month"  # bawaan
    assert set(data["windows"]) == {"current", "compare", "previous"}
    assert set(data["totals"]) == {"current", "compare", "previous"}
    assert set(data["totals"]["current"]) == {"revenue", "transactions", "average_ticket"}
    assert set(data["branches"][0]) == {"store_nbr", "name", "is_active", "current", "compare"}
    assert set(data["top_products"][0]) == {"product_id", "name", "revenue", "quantity", "share_of_top"}


# ---------------------------------------------------------------------------
# Jendela waktu: periode berjalan dan pembandingnya.
# ---------------------------------------------------------------------------


def test_month_compares_same_elapsed_time_of_last_month(admin_client, report_data):
    windows = _get(admin_client, period="month")["windows"]

    assert windows["current"] == {"date_from": "2026-12-01", "date_to": "2026-12-18", "until": "14:30:00"}
    assert windows["compare"] == {"date_from": "2026-11-01", "date_to": "2026-11-18", "until": "14:30:00"}
    assert windows["previous"] == {"date_from": "2026-11-01", "date_to": "2026-11-30", "until": None}


@pytest.mark.parametrize(
    ("period", "as_of", "current", "compare", "previous"),
    [
        # Minggu mulai Senin. Jumat 18 Des 14.30 -> Senin 14 Des; pembanding Senin 7 sampai Jumat 11 Des.
        (
            "week", "2026-12-18T14:30:00+07:00",
            ("2026-12-14", "2026-12-18", "14:30:00"),
            ("2026-12-07", "2026-12-11", "14:30:00"),
            ("2026-12-07", "2026-12-13", None),
        ),
        # Kuartal 4: 1 Okt + 78 hari = 18 Des. Kuartal 3: 1 Jul + 78 hari = 17 Sep.
        (
            "quarter", "2026-12-18T14:30:00+07:00",
            ("2026-10-01", "2026-12-18", "14:30:00"),
            ("2026-07-01", "2026-09-17", "14:30:00"),
            ("2026-07-01", "2026-09-30", None),
        ),
        # 1 Jan 2026 + 351 hari = 18 Des 2026; 1 Jan 2025 + 351 hari = 18 Des 2025.
        (
            "year", "2026-12-18T14:30:00+07:00",
            ("2026-01-01", "2026-12-18", "14:30:00"),
            ("2025-01-01", "2025-12-18", "14:30:00"),
            ("2025-01-01", "2025-12-31", None),
        ),
        # 31 Mar: 1 Feb + 30 hari lewat dari 28 Feb, jadi pembandingnya seluruh Februari.
        (
            "month", "2026-03-31T14:30:00+07:00",
            ("2026-03-01", "2026-03-31", "14:30:00"),
            ("2026-02-01", "2026-02-28", None),
            ("2026-02-01", "2026-02-28", None),
        ),
        # 28 Mar: 1 Feb + 27 hari = 28 Feb, masih di dalam Februari, jadi tetap sampai 14.30.
        (
            "month", "2026-03-28T14:30:00+07:00",
            ("2026-03-01", "2026-03-28", "14:30:00"),
            ("2026-02-01", "2026-02-28", "14:30:00"),
            ("2026-02-01", "2026-02-28", None),
        ),
        # Kuartal 3 berisi 92 hari, kuartal 2 hanya 91: 30 Sep dibandingkan seluruh kuartal 2.
        (
            "quarter", "2026-09-30T10:00:00+07:00",
            ("2026-07-01", "2026-09-30", "10:00:00"),
            ("2026-04-01", "2026-06-30", None),
            ("2026-04-01", "2026-06-30", None),
        ),
        # Awal tahun: minggu ini dimulai Senin 29 Des 2025, kuartal lalu di tahun sebelumnya.
        (
            "week", "2026-01-01T08:00:00+07:00",
            ("2025-12-29", "2026-01-01", "08:00:00"),
            ("2025-12-22", "2025-12-25", "08:00:00"),
            ("2025-12-22", "2025-12-28", None),
        ),
        (
            "quarter", "2026-01-01T08:00:00+07:00",
            ("2026-01-01", "2026-01-01", "08:00:00"),
            ("2025-10-01", "2025-10-01", "08:00:00"),
            ("2025-10-01", "2025-12-31", None),
        ),
    ],
)
def test_windows_for_each_period(admin_client, period, as_of, current, compare, previous):
    windows = admin_client.get(URL, params={"period": period, "as_of": as_of}).json()["windows"]

    def as_tuple(window):
        return (window["date_from"], window["date_to"], window["until"])

    assert as_tuple(windows["current"]) == current
    assert as_tuple(windows["compare"]) == compare
    assert as_tuple(windows["previous"]) == previous


# ---------------------------------------------------------------------------
# Omzet per cabang dan total.
# ---------------------------------------------------------------------------


def test_month_branch_rows_with_comparison(admin_client, report_data):
    rows = _rows(_get(admin_client, period="month"))

    assert list(rows) == [1, 2, 3, 4, 5]  # urut nomor cabang; urutan omzet diatur frontend
    assert [(row["name"], row["is_active"]) for row in rows.values()] == [
        ("Cempaka Putih", True),
        ("Rawamangun", True),
        ("Bekasi Timur", True),
        ("Matraman", True),
        ("Kisaran", False),
    ]
    assert {n: (_figures(r["current"]), _figures(r["compare"])) for n, r in rows.items()} == {
        1: ((210_000.0, 3), (150_000.0, 2)),  # 18 Nov 14.30 ikut, 14.31 tidak; 18 Des 14.31 tidak
        2: ((135_000.0, 2), (80_000.0, 1)),
        3: ((15_000.0, 1), (0.0, 0)),
        4: ((0.0, 0), (0.0, 0)),
        5: ((500_000.0, 1), (0.0, 0)),
    }


def test_month_average_ticket_is_null_without_transactions(admin_client, report_data):
    rows = _rows(_get(admin_client, period="month"))

    assert rows[1]["current"]["average_ticket"] == pytest.approx(70_000.0)  # 210.000 / 3
    assert rows[1]["compare"]["average_ticket"] == pytest.approx(75_000.0)  # 150.000 / 2
    assert rows[2]["current"]["average_ticket"] == pytest.approx(67_500.0)
    assert rows[3]["compare"]["average_ticket"] is None
    assert rows[4]["current"]["average_ticket"] is None


def test_month_totals_include_every_branch_with_sales(admin_client, report_data):
    totals = _get(admin_client, period="month")["totals"]

    assert _figures(totals["current"]) == (860_000.0, 7)
    assert totals["current"]["average_ticket"] == pytest.approx(860_000 / 7)
    assert _figures(totals["compare"]) == (230_000.0, 3)
    assert totals["compare"]["average_ticket"] == pytest.approx(230_000 / 3)
    # Seluruh November: dipakai untuk garis rata-rata per hari bulan lalu.
    assert _figures(totals["previous"]) == (540_000.0, 6)


@pytest.mark.parametrize(
    ("period", "current", "compare", "previous"),
    [
        # 14-18 Des: 18 Des 14.30 30.000 + 17 Des 45.000; 7-11 Des: 10 Des 60.000; 7-13 Des sama.
        ("week", (75_000.0, 2), (60_000.0, 1), (60_000.0, 1)),
        # Kuartal 4: cabang 1 999.000 + 420.000 + 210.000 (8), cabang 2 120.000 + 135.000 (4),
        # cabang 3 15.000 (1), cabang 5 500.000 (1). 1 Jul-17 Sep 14.30: 7.000 + 10.000.
        ("quarter", (2_399_000.0, 14), (17_000.0, 2), (42_000.0, 4)),
        # 2026: kuartal 3 (42.000, 4) + kuartal 4. 2025 sampai 18 Des 14.30: 17.000 + 11.000.
        ("year", (2_441_000.0, 18), (28_000.0, 2), (41_000.0, 3)),
    ],
)
def test_totals_for_other_periods(admin_client, report_data, period, current, compare, previous):
    totals = _get(admin_client, period=period)["totals"]

    assert _figures(totals["current"]) == current
    assert _figures(totals["compare"]) == compare
    assert _figures(totals["previous"]) == previous


def test_compare_covers_whole_shorter_previous_period(admin_client, db_session):
    """31 Mar 14.30 dibandingkan dengan seluruh Februari, termasuk 28 Feb 23.59."""
    add_branch(db_session, 1, name="Cempaka Putih")
    _sale(db_session, 1, date(2026, 2, 28), "23:59", 9_000)
    _sale(db_session, 1, date(2026, 3, 1), "08:00", 4_000)
    _sale(db_session, 1, date(2026, 3, 31), "14:31", 6_000)  # sesudah as_of
    db_session.commit()

    data = admin_client.get(URL, params={"period": "month", "as_of": "2026-03-31T14:30:00+07:00"}).json()

    assert _figures(data["totals"]["current"]) == (4_000.0, 1)
    assert _figures(data["totals"]["compare"]) == (9_000.0, 1)
    assert _figures(data["totals"]["previous"]) == (9_000.0, 1)


# ---------------------------------------------------------------------------
# Barang terlaris pada periode berjalan.
# ---------------------------------------------------------------------------


def test_month_top_products(admin_client, report_data):
    top = _get(admin_client, period="month")["top_products"]

    # Tinta 500.000; Fotokopi 60.000 + 90.000; Kertas HVS 100.000 (1 Nov tidak dihitung);
    # Pulpen 20.000 + 30.000; Map 45.000 (18 Des 14.31 tidak dihitung). Jilid 15.000 di luar 5 besar.
    assert [(row["name"], row["revenue"], row["quantity"]) for row in top] == [
        ("Tinta", 500_000.0, 5),
        ("Fotokopi", 150_000.0, 750),
        ("Kertas HVS", 100_000.0, 2),
        ("Pulpen", 50_000.0, 10),
        ("Map", 45_000.0, 1),
    ]
    assert [row["share_of_top"] for row in top] == pytest.approx([1.0, 0.3, 0.2, 0.1, 0.09])
    assert all(isinstance(row["product_id"], str) and row["product_id"] for row in top)


def test_week_top_products(admin_client, report_data):
    top = _get(admin_client, period="week")["top_products"]

    # 14-18 Des 14.30: Map 45.000 (17 Des), Pulpen 30.000 (18 Des 14.30).
    assert [(row["name"], row["revenue"]) for row in top] == [("Map", 45_000.0), ("Pulpen", 30_000.0)]
    assert [row["share_of_top"] for row in top] == pytest.approx([1.0, 30 / 45])


# ---------------------------------------------------------------------------
# Batas hari WIB.
# ---------------------------------------------------------------------------


@pytest.mark.parametrize("as_of", ["2026-11-30T17:30:00Z", "2026-12-01T00:30:00+07:00", "2026-12-01T00:30:00"])
def test_half_past_midnight_wib_is_already_the_new_month(admin_client, report_data, as_of):
    data = admin_client.get(URL, params={"period": "month", "as_of": as_of}).json()

    assert data["as_of"] == "2026-12-01T00:30:00+07:00"
    assert data["windows"]["current"] == {"date_from": "2026-12-01", "date_to": "2026-12-01", "until": "00:30:00"}
    assert data["windows"]["compare"] == {"date_from": "2026-11-01", "date_to": "2026-11-01", "until": "00:30:00"}
    assert _figures(data["totals"]["current"]) == (120_000.0, 1)  # 1 Des 00.00
    assert _figures(data["totals"]["compare"]) == (0.0, 0)  # 1 Nov 09.00 belum terjadi pada 00.30
    assert [(row["name"], row["revenue"]) for row in data["top_products"]] == [
        ("Kertas HVS", 100_000.0),
        ("Pulpen", 20_000.0),
    ]


def test_one_second_before_midnight_wib_is_still_last_month(admin_client, report_data):
    data = admin_client.get(URL, params={"period": "month", "as_of": "2026-11-30T16:59:59Z"}).json()

    assert data["windows"]["current"] == {"date_from": "2026-11-01", "date_to": "2026-11-30", "until": "23:59:59"}
    # 1 Okt + 29 hari = 30 Okt, jadi 31 Okt 23.59 (999.000) tidak ikut pembanding.
    assert data["windows"]["compare"] == {"date_from": "2026-10-01", "date_to": "2026-10-30", "until": "23:59:59"}
    assert _figures(data["totals"]["current"]) == (540_000.0, 6)  # seluruh November
    assert _figures(data["totals"]["compare"]) == (0.0, 0)
    assert _figures(data["totals"]["previous"]) == (999_000.0, 1)  # seluruh Oktober


# ---------------------------------------------------------------------------
# Akses per cabang: admin/owner semua cabang, role cabang hanya cabangnya.
# ---------------------------------------------------------------------------


@pytest.mark.parametrize("role", STORE_SCOPED_ROLE_CASES)
def test_store_role_sees_only_own_branch(login_as, report_data, role):
    data = _get(login_as(role, store_nbr=1), period="month")

    assert list(_rows(data)) == [1]
    assert _figures(data["totals"]["current"]) == (210_000.0, 3)
    assert _figures(data["totals"]["compare"]) == (150_000.0, 2)
    assert _figures(data["totals"]["previous"]) == (420_000.0, 4)
    assert [(row["name"], row["revenue"]) for row in data["top_products"]] == [
        ("Kertas HVS", 100_000.0),
        ("Fotokopi", 60_000.0),
        ("Pulpen", 50_000.0),
    ]


@pytest.mark.parametrize("role", STORE_SCOPED_ROLE_CASES)
def test_store_role_rejects_other_branch(login_as, report_data, role):
    response = login_as(role, store_nbr=1).get(URL, params={**AS_OF_PARAMS, "store_nbr": 2})
    assert response.status_code == 403


def test_store_role_without_branch_is_rejected(login_as, report_data):
    response = login_as("cashier", store_nbr=None).get(URL, params=AS_OF_PARAMS)
    assert response.status_code == 403


@pytest.mark.parametrize("role", ["admin", "owner"])
def test_admin_owner_see_all_branches(login_as, report_data, role):
    data = _get(login_as(role), period="month")

    assert list(_rows(data)) == [1, 2, 3, 4, 5]
    assert _figures(data["totals"]["current"]) == (860_000.0, 7)


def test_admin_can_filter_one_branch(admin_client, report_data):
    data = _get(admin_client, period="month", store_nbr=2)

    assert list(_rows(data)) == [2]
    assert _figures(data["totals"]["current"]) == (135_000.0, 2)
    assert _figures(data["totals"]["compare"]) == (80_000.0, 1)
    assert [(row["name"], row["revenue"]) for row in data["top_products"]] == [
        ("Fotokopi", 90_000.0),
        ("Map", 45_000.0),
    ]


def test_admin_filter_on_branch_without_sales_shows_zero_row(admin_client, report_data):
    data = _get(admin_client, period="month", store_nbr=4)

    assert [(row["store_nbr"], _figures(row["current"]), _figures(row["compare"])) for row in data["branches"]] == [
        (4, (0.0, 0), (0.0, 0)),
    ]
    assert data["totals"]["current"] == {"revenue": 0.0, "transactions": 0, "average_ticket": None}
    assert data["top_products"] == []


def test_admin_filter_on_inactive_branch_keeps_its_sales(admin_client, report_data):
    data = _get(admin_client, period="month", store_nbr=5)

    assert [(row["name"], row["is_active"], _figures(row["current"])) for row in data["branches"]] == [
        ("Kisaran", False, (500_000.0, 1)),
    ]


def test_admin_unknown_branch_is_empty_not_global(admin_client, report_data):
    data = _get(admin_client, period="month", store_nbr=99)

    assert data["branches"] == []
    assert _figures(data["totals"]["current"]) == (0.0, 0)
    assert _figures(data["totals"]["previous"]) == (0.0, 0)
    assert data["top_products"] == []


# ---------------------------------------------------------------------------
# Jumlah query tetap, tidak bertambah dengan jumlah cabang.
# ---------------------------------------------------------------------------


def _count_queries(db_session, **kwargs) -> int:
    from sqlalchemy import event

    statements = []

    def _record(conn, cursor, statement, parameters, context, executemany):
        statements.append(statement)

    connection = db_session.connection()
    event.listen(connection, "before_cursor_execute", _record)
    try:
        get_sales_overview(db_session, period="month", as_of=AS_OF, **kwargs)
    finally:
        event.remove(connection, "before_cursor_execute", _record)
    return len(statements)


def test_query_count_does_not_grow_with_branches(db_session, report_data):
    one_branch = _count_queries(db_session, store_nbr=1)
    all_branches = _count_queries(db_session, store_nbr=None)

    assert one_branch == all_branches
    assert all_branches <= 3  # cabang aktif, omzet per cabang untuk tiga jendela, terlaris


# ---------------------------------------------------------------------------
# Validasi parameter: di luar batas 422, bukan 500.
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("as_of", "message"),
    [
        ("9999-12-31T23:00:00Z", "tahun 2000 sampai 2100"),
        ("0001-01-01T00:00:00", "tahun 2000 sampai 2100"),
        ("1999-12-31T23:59:59+07:00", "tahun 2000 sampai 2100"),
        ("2026-12-19T14:30:01+07:00", "1 hari"),
    ],
)
def test_rejects_as_of_out_of_range(admin_client, as_of, message):
    response = admin_client.get(URL, params={"as_of": as_of})

    assert response.status_code == 422, response.text
    error = response.json()["detail"][0]
    assert error["loc"] == ["query", "as_of"]
    assert message in error["msg"]


@pytest.mark.parametrize("period", ["day", "MONTH", "", "semester"])
def test_rejects_unknown_period(admin_client, period):
    response = admin_client.get(URL, params={**AS_OF_PARAMS, "period": period})

    assert response.status_code == 422, response.text


@pytest.mark.parametrize("as_of", ["2000-01-01T00:00:00", "2026-12-19T14:30:00+07:00"])
def test_accepts_as_of_at_the_limits(admin_client, as_of):
    response = admin_client.get(URL, params={"period": "year", "as_of": as_of})

    assert response.status_code == 200, response.text


def test_without_as_of_uses_now_wib(admin_client, report_data):
    data = admin_client.get(URL, params={"period": "month"}).json()

    assert data["as_of"] == "2026-12-18T14:30:00+07:00"
    assert _figures(data["totals"]["current"]) == (860_000.0, 7)
