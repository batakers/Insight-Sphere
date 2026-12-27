"""GET /dashboard/beranda (R5): ringkasan untuk Beranda.

Data tetap: Jumat 18 Des 2026 pukul 14.30 WIB, empat cabang aktif dan satu cabang nonaktif,
dengan riwayat 5 minggu (14 Nov sampai 18 Des 2026). Semua angka yang diharapkan dihitung
tangan di komentar dan ditulis sebagai angka jadi, tidak memakai kode service.
Jam "sekarang" dibekukan di AS_OF, supaya batas `as_of` (paling lambat sekarang + 1 hari)
tidak bergantung pada jam mesin.
"""
from datetime import date, datetime, time, timedelta

import pytest

from core import clock
from core.clock import WIB
from domains.dashboard import repository as dashboard_repo
from domains.dashboard.service import get_dashboard_beranda
from domains.inventory.models import Product
from domains.sales.models import Transaction, TransactionItem
from tests.factories import add_branch

URL = "/dashboard/beranda"
AS_OF = datetime(2026, 12, 18, 14, 30, tzinfo=WIB)  # Jumat, 14.30 WIB
AS_OF_PARAMS = {"as_of": AS_OF.isoformat()}  # 2026-12-18T14:30:00+07:00
TODAY = date(2026, 12, 18)
SEVEN_DAYS = ["2026-12-12", "2026-12-13", "2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"]
STORE_SCOPED_ROLE_CASES = ["cashier", "inventory_manager"]


@pytest.fixture(autouse=True)
def frozen_now(monkeypatch):
    monkeypatch.setattr(clock, "now_wib", lambda: AS_OF)
    return AS_OF


def _days(first: date, last: date):
    day = first
    while day <= last:
        yield day
        day += timedelta(days=1)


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
            sku=f"BRD-{index}",
            name=name,
            family="GROCERY I",
            category="Sembako",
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
def beranda_data(db_session):
    """Lima cabang. Angka di komentar adalah jawaban yang dipakai test.

    Cabang 1 "Medan Kota" (buka 08.00):
      - Hari biasa 14 Nov-15 Des (selain Rabu dan Jumat): 100.000 pukul 16.00.
      - Rabu 18 Nov 70.000, 25 Nov 130.000, 2 Des 100.000, 9 Des 90.000 (16.00) -> median 95.000.
        Rabu 16 Des 57.000 -> rasio 57.000 / 95.000 = 0,6.
      - Jumat (pembanding hari ini), sampai 14.30 / setelahnya:
        20 Nov 80.000 (10.00) / 500.000 (15.00); 27 Nov 120.000 (11.00) / 500.000 (16.00);
        4 Des 100.000 (12.00) / 500.000 (17.00); 11 Des 200.000 (14.30) / 500.000 (14.31).
        Median sampai 14.30 = (100.000 + 120.000) / 2 = 110.000.
      - Kamis 17 Des (kemarin): 08.30 10.000, 09.15 20.000, 13.59 30.000 (Beras), 14.20 5.000,
        14.40 7.000, 23.59 8.000 -> sehari 80.000, sampai 14.30 65.000. Kamis sebelumnya 100.000.
      - Jumat 18 Des (hari ini): 08.15 20.000 (Kopi 2), 09.40 25.000 (Teh 5),
        13.05 28.000 (Gula 1 + Kopi 1), 14.10 15.000 (Roti 3) -> 88.000; rasio 88.000 / 110.000 = 0,8.
        14.45 50.000 (Susu) sesudah as_of, tidak dihitung.
    Cabang 2 "Binjai" (buka 09.00), baru ada data mulai Sabtu 21 Nov:
      - 21 Nov-16 Des: 50.000 pukul 11.00. Kamis 17 Des: 50.000 pukul 07.45 (sebelum jam buka).
      - Hari ini: 09.05 12.000 (Mie 4), 14.29 3.000 (Air 1) -> 15.000.
      - Setiap hari di 7 hari terakhir hanya punya 3 hari pembanding -> biasa dan rasio null.
    Cabang 3 "Stabat" (buka 10.00):
      - Jumat 20 Nov, 27 Nov, 4 Des, 11 Des: 40.000 pukul 16.00 -> sampai 14.30 semuanya 0.
      - Hari ini: 11.00 14.000 (Teh 2 + Sabun 1). Biasa hari ini 0 -> rasio null.
    Cabang 4 "Tebing": aktif, tanpa jam buka, tanpa transaksi.
    Cabang 5 "Kisaran": nonaktif. Kemarin 12.00 500.000; hari ini 10.00 999.000 (Susu 10). Tidak dihitung.
    """
    db = db_session
    p = _products(db, ["Kopi", "Teh", "Gula", "Roti", "Mie", "Air", "Sabun", "Susu", "Beras"])
    add_branch(db, 1, name="Medan Kota", opening_time=time(8), closing_time=time(21))
    add_branch(db, 2, name="Binjai", opening_time=time(9), closing_time=time(21))
    add_branch(db, 3, name="Stabat", opening_time=time(10), closing_time=time(21))
    add_branch(db, 4, name="Tebing")
    add_branch(db, 5, name="Kisaran", is_active=False)

    # Cabang 1
    wednesdays = {
        date(2026, 11, 18): 70_000,
        date(2026, 11, 25): 130_000,
        date(2026, 12, 2): 100_000,
        date(2026, 12, 9): 90_000,
        date(2026, 12, 16): 57_000,
    }
    for day in _days(date(2026, 11, 14), date(2026, 12, 16)):
        if day in wednesdays:
            _sale(db, 1, day, "16:00", wednesdays[day])
        elif day.weekday() != 4:  # Jumat diisi terpisah
            _sale(db, 1, day, "16:00", 100_000)
    for day, before, before_at, after_at in (
        (date(2026, 11, 20), 80_000, "10:00", "15:00"),
        (date(2026, 11, 27), 120_000, "11:00", "16:00"),
        (date(2026, 12, 4), 100_000, "12:00", "17:00"),
        (date(2026, 12, 11), 200_000, "14:30", "14:31"),
    ):
        _sale(db, 1, day, before_at, before)
        _sale(db, 1, day, after_at, 500_000)
    yesterday = date(2026, 12, 17)
    _sale(db, 1, yesterday, "08:30", 10_000)
    _sale(db, 1, yesterday, "09:15", 20_000)
    _sale(db, 1, yesterday, "13:59", 30_000, [(p["Beras"], 1, 30_000)])
    _sale(db, 1, yesterday, "14:20", 5_000)
    _sale(db, 1, yesterday, "14:40", 7_000)
    _sale(db, 1, yesterday, "23:59", 8_000)
    today = date(2026, 12, 18)
    _sale(db, 1, today, "08:15", 20_000, [(p["Kopi"], 2, 10_000)])
    _sale(db, 1, today, "09:40", 25_000, [(p["Teh"], 5, 5_000)])
    _sale(db, 1, today, "13:05", 28_000, [(p["Gula"], 1, 18_000), (p["Kopi"], 1, 10_000)])
    _sale(db, 1, today, "14:10", 15_000, [(p["Roti"], 3, 5_000)])
    _sale(db, 1, today, "14:45", 50_000, [(p["Susu"], 1, 50_000)])

    # Cabang 2
    for day in _days(date(2026, 11, 21), date(2026, 12, 16)):
        _sale(db, 2, day, "11:00", 50_000)
    _sale(db, 2, yesterday, "07:45", 50_000)
    _sale(db, 2, today, "09:05", 12_000, [(p["Mie"], 4, 3_000)])
    _sale(db, 2, today, "14:29", 3_000, [(p["Air"], 1, 3_000)])

    # Cabang 3
    for day in (date(2026, 11, 20), date(2026, 11, 27), date(2026, 12, 4), date(2026, 12, 11)):
        _sale(db, 3, day, "16:00", 40_000)
    _sale(db, 3, today, "11:00", 14_000, [(p["Teh"], 2, 5_000), (p["Sabun"], 1, 4_000)])

    # Cabang 5 (nonaktif)
    _sale(db, 5, yesterday, "12:00", 500_000)
    _sale(db, 5, today, "10:00", 999_000, [(p["Susu"], 10, 99_900)])

    db.commit()


def _get(client, **params):
    response = client.get(URL, params={**AS_OF_PARAMS, **params})
    assert response.status_code == 200, response.text
    return response.json()


def _branches(data):
    return {row["store_nbr"]: row for row in data["branches_7d"]["branches"]}


def test_beranda_fixture_dates_follow_2026_calendar():
    assert date(2026, 12, 18).weekday() == 4  # Jumat
    assert date(2026, 11, 18).weekday() == 2  # Rabu


def test_beranda_requires_login(client):
    assert client.get(URL).status_code == 401


def test_beranda_returns_expected_shape(admin_client, beranda_data):
    data = _get(admin_client)

    assert set(data) == {"as_of", "date", "hourly", "branches_7d", "top_products_today", "revenue_hidden"}
    assert data["as_of"] == "2026-12-18T14:30:00+07:00"
    assert data["date"] == "2026-12-18"
    assert set(data["hourly"]) == {
        "current_hour",
        "buckets",
        "today_total",
        "today_transactions",
        "yesterday_same_time_total",
        "yesterday_same_time_transactions",
        "change_vs_yesterday",
    }
    assert set(data["branches_7d"]) == {"dates", "branches", "today_total"}
    assert data["branches_7d"]["dates"] == SEVEN_DAYS


# ---------------------------------------------------------------------------
# Per jam: hari ini dan kemarin sampai jam yang sama.
# ---------------------------------------------------------------------------


def test_beranda_hourly_buckets_with_partial_current_hour(admin_client, beranda_data):
    hourly = _get(admin_client)["hourly"]

    assert hourly["current_hour"] == 14
    assert [
        (b["hour"], b["revenue"], b["transactions"], b["yesterday_revenue"], b["is_partial"])
        for b in hourly["buckets"]
    ] == [
        (7, 0.0, 0, 50_000.0, False),  # kemarin 07.45 di Binjai, sebelum jam buka cabang mana pun
        (8, 20_000.0, 1, 10_000.0, False),
        (9, 37_000.0, 2, 20_000.0, False),  # 25.000 + 12.000
        (10, 0.0, 0, 0.0, False),  # Kisaran 999.000 nonaktif
        (11, 14_000.0, 1, 0.0, False),
        (12, 0.0, 0, 0.0, False),  # Kisaran kemarin 500.000 nonaktif
        (13, 28_000.0, 1, 30_000.0, False),
        (14, 18_000.0, 2, 5_000.0, True),  # 15.000 + 3.000; kemarin 14.40 sudah lewat 14.30
    ]
    assert hourly["today_total"] == 117_000.0
    assert hourly["today_transactions"] == 7


def test_beranda_yesterday_same_time_excludes_later_sales(admin_client, beranda_data):
    hourly = _get(admin_client)["hourly"]

    # 50.000 + 10.000 + 20.000 + 30.000 + 5.000; 14.40 (7.000) dan 23.59 (8.000) sesudah 14.30.
    assert hourly["yesterday_same_time_total"] == 115_000.0
    assert hourly["change_vs_yesterday"] == pytest.approx(2_000 / 115_000)


def test_beranda_yesterday_same_time_transactions(admin_client, beranda_data):
    """R6: pembanding kartu Transaksi, dari query per jam yang sama dengan angka hari ini."""
    hourly = _get(admin_client)["hourly"]

    # Kemarin sampai 14.30 di cabang aktif: Binjai 07.45, Medan Kota 08.30, 09.15, 13.59, 14.20.
    # Medan Kota 14.40 dan 23.59 sesudah 14.30; Kisaran 12.00 nonaktif.
    assert hourly["yesterday_same_time_transactions"] == 5
    assert hourly["today_transactions"] == 7


def test_beranda_yesterday_transactions_zero_when_no_sale_yesterday(admin_client, beranda_data):
    hourly = _get(admin_client, store_nbr=3)["hourly"]  # Stabat tidak berjualan kemarin

    assert hourly["yesterday_same_time_transactions"] == 0
    assert hourly["today_transactions"] == 1


# ---------------------------------------------------------------------------
# Cabang x 7 hari dengan "biasa" = median 4 hari sejenis sampai jam yang sama.
# ---------------------------------------------------------------------------


def test_beranda_branch_days_compare_with_same_cutoff_median(admin_client, beranda_data):
    data = _get(admin_client)
    branches = _branches(data)

    assert list(branches) == [1, 2, 3, 4]  # cabang nonaktif tidak ikut
    assert [b["name"] for b in branches.values()] == ["Medan Kota", "Binjai", "Stabat", "Tebing"]
    days = branches[1]["days"]
    assert [(d["date"], d["revenue"], d["usual"], d["reference_days"], d["is_today"]) for d in days] == [
        ("2026-12-12", 100_000.0, 100_000.0, 4, False),
        ("2026-12-13", 100_000.0, 100_000.0, 4, False),
        ("2026-12-14", 100_000.0, 100_000.0, 4, False),
        ("2026-12-15", 100_000.0, 100_000.0, 4, False),
        ("2026-12-16", 57_000.0, 95_000.0, 4, False),  # Rabu 70k, 90k, 100k, 130k -> (90k + 100k) / 2
        ("2026-12-17", 80_000.0, 100_000.0, 4, False),  # hari tertutup: sehari penuh, termasuk 23.59
        ("2026-12-18", 88_000.0, 110_000.0, 4, True),  # Jumat sampai 14.30: (100k + 120k) / 2
    ]
    assert [d["ratio"] for d in days] == pytest.approx([1.0, 1.0, 1.0, 1.0, 0.6, 0.8, 0.8])


def test_beranda_ratio_is_null_below_four_reference_days_or_zero_usual(admin_client, beranda_data):
    branches = _branches(_get(admin_client))

    binjai = branches[2]["days"]
    assert [(d["revenue"], d["usual"], d["ratio"], d["reference_days"]) for d in binjai] == (
        [(50_000.0, None, None, 3)] * 6 + [(15_000.0, None, None, 3)]
    )

    stabat = branches[3]["days"]
    assert [(d["revenue"], d["usual"], d["ratio"], d["reference_days"]) for d in stabat] == (
        [(0.0, None, None, 0)] * 6 + [(14_000.0, 0.0, None, 4)]  # 4 Jumat ada data, tapi 0 sampai 14.30
    )

    tebing = branches[4]["days"]
    assert [(d["revenue"], d["usual"], d["ratio"], d["reference_days"]) for d in tebing] == (
        [(0.0, None, None, 0)] * 7
    )


def test_beranda_today_revenue_per_branch_and_total(admin_client, beranda_data):
    data = _get(admin_client)

    assert [(row["store_nbr"], row["today_revenue"]) for row in data["branches_7d"]["branches"]] == [
        (1, 88_000.0),
        (2, 15_000.0),
        (3, 14_000.0),
        (4, 0.0),
    ]
    assert data["branches_7d"]["today_total"] == 117_000.0
    assert data["branches_7d"]["today_total"] == data["hourly"]["today_total"]


def test_beranda_last_sale_time_per_branch(admin_client, beranda_data):
    branches = _branches(_get(admin_client))

    assert {store_nbr: row["last_sale_at"] for store_nbr, row in branches.items()} == {
        1: "2026-12-18T14:10:00+07:00",  # 14.45 sesudah as_of
        2: "2026-12-18T14:29:00+07:00",
        3: "2026-12-18T11:00:00+07:00",
        4: None,
    }


# ---------------------------------------------------------------------------
# Barang terlaris hari ini.
# ---------------------------------------------------------------------------


def test_beranda_top_products_today(admin_client, beranda_data):
    top = _get(admin_client)["top_products_today"]

    # Teh 25.000 + 10.000; Kopi 20.000 + 10.000. Sabun 4.000 dan Air 3.000 di luar 5 besar.
    # Susu (sesudah as_of, cabang nonaktif) dan Beras (kemarin) tidak dihitung.
    assert [(row["name"], row["revenue"], row["quantity"]) for row in top] == [
        ("Teh", 35_000.0, 7),
        ("Kopi", 30_000.0, 3),
        ("Gula", 18_000.0, 1),
        ("Roti", 15_000.0, 3),
        ("Mie", 12_000.0, 4),
    ]
    assert [row["share_of_top"] for row in top] == pytest.approx([1.0, 30 / 35, 18 / 35, 15 / 35, 12 / 35])
    assert all(isinstance(row["product_id"], str) and row["product_id"] for row in top)


# ---------------------------------------------------------------------------
# Batas hari WIB.
# ---------------------------------------------------------------------------


@pytest.fixture
def midnight_sales(db_session):
    """Cabang 1: Kamis 17 Des 23.59 10.000 dan Jumat 18 Des 00.01 20.000 (WIB)."""
    add_branch(db_session, 1, name="Medan Kota")
    _sale(db_session, 1, date(2026, 12, 17), "23:59", 10_000)
    _sale(db_session, 1, date(2026, 12, 18), "00:01", 20_000)
    db_session.commit()


@pytest.mark.parametrize(
    "as_of",
    ["2026-12-17T17:30:00Z", "2026-12-18T00:30:00+07:00", "2026-12-18T00:30:00"],  # tanpa zona = WIB
)
def test_beranda_after_midnight_wib_is_the_next_day(admin_client, midnight_sales, as_of):
    data = admin_client.get(URL, params={"as_of": as_of}).json()

    assert data["date"] == "2026-12-18"
    assert data["as_of"] == "2026-12-18T00:30:00+07:00"
    hourly = data["hourly"]
    assert hourly["current_hour"] == 0
    assert [(b["hour"], b["revenue"], b["yesterday_revenue"], b["is_partial"]) for b in hourly["buckets"]] == [
        (0, 20_000.0, 0.0, True),
    ]
    assert hourly["today_total"] == 20_000.0
    assert hourly["yesterday_same_time_total"] == 0.0  # 23.59 kemarin belum terjadi pada 00.30
    assert hourly["change_vs_yesterday"] is None
    days = _branches(data)[1]["days"]
    assert [(d["date"], d["revenue"]) for d in days][-2:] == [("2026-12-17", 10_000.0), ("2026-12-18", 20_000.0)]
    assert _branches(data)[1]["last_sale_at"] == "2026-12-18T00:01:00+07:00"


def test_beranda_one_minute_before_midnight_is_still_the_same_day(admin_client, midnight_sales):
    data = admin_client.get(URL, params={"as_of": "2026-12-17T16:59:30Z"}).json()

    assert data["date"] == "2026-12-17"
    hourly = data["hourly"]
    assert hourly["current_hour"] == 23
    assert [(b["hour"], b["revenue"], b["is_partial"]) for b in hourly["buckets"]] == [(23, 10_000.0, True)]
    assert hourly["today_total"] == 10_000.0
    branch = _branches(data)[1]
    assert [d["date"] for d in branch["days"]][-1] == "2026-12-17"
    assert sum(d["revenue"] for d in branch["days"]) == 10_000.0  # 00.01 besok tidak ikut
    assert branch["last_sale_at"] == "2026-12-17T23:59:00+07:00"


# ---------------------------------------------------------------------------
# Akses per cabang: admin/owner semua cabang, role cabang hanya cabangnya.
# ---------------------------------------------------------------------------


@pytest.mark.parametrize("role", STORE_SCOPED_ROLE_CASES)
def test_beranda_store_role_sees_only_own_branch(login_as, beranda_data, role):
    data = login_as(role, store_nbr=1).get(URL).json()  # kasir tidak boleh mengirim `as_of`; jamnya sudah AS_OF

    assert list(_branches(data)) == [1]
    hourly = data["hourly"]
    assert [b["hour"] for b in hourly["buckets"]] == [8, 9, 10, 11, 12, 13, 14]
    assert hourly["today_total"] == 88_000.0
    assert hourly["yesterday_same_time_total"] == 65_000.0  # 10.000 + 20.000 + 30.000 + 5.000
    assert data["branches_7d"]["today_total"] == 88_000.0
    top = data["top_products_today"]
    assert [(row["name"], row["revenue"]) for row in top] == [
        ("Kopi", 30_000.0),
        ("Teh", 25_000.0),
        ("Gula", 18_000.0),
        ("Roti", 15_000.0),
    ]
    assert [row["share_of_top"] for row in top] == pytest.approx([1.0, 25 / 30, 0.6, 0.5])


@pytest.mark.parametrize("role", STORE_SCOPED_ROLE_CASES)
def test_beranda_store_role_rejects_other_branch(login_as, beranda_data, role):
    response = login_as(role, store_nbr=1).get(URL, params={**AS_OF_PARAMS, "store_nbr": 2})
    assert response.status_code == 403


def test_beranda_store_role_without_branch_is_rejected(login_as, beranda_data):
    response = login_as("cashier", store_nbr=None).get(URL, params=AS_OF_PARAMS)
    assert response.status_code == 403


@pytest.mark.parametrize("role", ["admin", "owner"])
def test_beranda_admin_owner_see_all_branches(login_as, beranda_data, role):
    data = _get(login_as(role))
    assert list(_branches(data)) == [1, 2, 3, 4]
    assert data["hourly"]["today_total"] == 117_000.0


def test_beranda_admin_can_filter_one_branch(admin_client, beranda_data):
    data = _get(admin_client, store_nbr=2)

    assert list(_branches(data)) == [2]
    assert data["hourly"]["today_total"] == 15_000.0
    assert data["hourly"]["yesterday_same_time_total"] == 50_000.0  # 07.45
    assert [(row["name"], row["revenue"]) for row in data["top_products_today"]] == [
        ("Mie", 12_000.0),
        ("Air", 3_000.0),
    ]


def test_beranda_admin_unknown_branch_is_empty_not_global(admin_client, beranda_data):
    data = _get(admin_client, store_nbr=99)

    assert data["branches_7d"]["branches"] == []
    assert data["branches_7d"]["today_total"] == 0.0
    assert data["hourly"]["today_total"] == 0.0
    assert data["top_products_today"] == []


# ---------------------------------------------------------------------------
# Jumlah query tetap, tidak bertambah dengan jumlah cabang atau hari.
# ---------------------------------------------------------------------------


def _count_queries(db_session, **kwargs) -> int:
    from sqlalchemy import event

    statements = []

    def _record(conn, cursor, statement, parameters, context, executemany):
        statements.append(statement)

    connection = db_session.connection()
    event.listen(connection, "before_cursor_execute", _record)
    try:
        get_dashboard_beranda(db_session, as_of=AS_OF, **kwargs)
    finally:
        event.remove(connection, "before_cursor_execute", _record)
    return len(statements)


def test_beranda_query_count_does_not_grow_with_branches(db_session, beranda_data):
    one_branch = _count_queries(db_session, store_nbr=1)
    four_branches = _count_queries(db_session, store_nbr=None)

    assert one_branch == four_branches
    assert four_branches <= 4  # cabang, omzet per cabang per hari, per jam, terlaris


def test_beranda_today_numbers_agree_when_a_sale_lands_between_queries(db_session, beranda_data, monkeypatch):
    """Checkout yang masuk di antara dua query tidak boleh membuat angka hari ini saling beda."""
    daily_query = dashboard_repo.closed_day_revenue_by_branch

    def daily_query_then_checkout(*args, **kwargs):
        rows = daily_query(*args, **kwargs)
        _sale(db_session, 1, TODAY, "14:00", 1_000)  # checkout lain, sebelum query berikutnya
        return rows

    monkeypatch.setattr(dashboard_repo, "closed_day_revenue_by_branch", daily_query_then_checkout)
    data = get_dashboard_beranda(db_session, as_of=AS_OF)

    medan = next(row for row in data.branches_7d.branches if row.store_nbr == 1)
    assert medan.today_revenue == medan.days[-1].revenue
    assert data.branches_7d.today_total == sum(row.today_revenue for row in data.branches_7d.branches)
    assert data.hourly.today_total == data.branches_7d.today_total
    assert data.hourly.today_total == sum(bucket.revenue for bucket in data.hourly.buckets)


# ---------------------------------------------------------------------------
# Jam berjalan selalu ada, dan batas detik as_of.
# ---------------------------------------------------------------------------


def test_beranda_before_opening_without_sales_shows_current_hour(admin_client, beranda_data):
    hourly = _get(admin_client, as_of="2026-12-18T06:10:00+07:00")["hourly"]

    assert hourly["current_hour"] == 6
    # Cabang paling pagi buka 08.00; transaksi kemarin paling pagi 07.45, sesudah 06.10.
    assert [
        (b["hour"], b["revenue"], b["transactions"], b["yesterday_revenue"], b["is_partial"])
        for b in hourly["buckets"]
    ] == [(6, 0.0, 0, 0.0, True)]
    assert hourly["today_total"] == 0.0
    assert hourly["yesterday_same_time_total"] == 0.0


@pytest.fixture
def cutoff_second_sales(db_session):
    """Cabang 1 hari ini: 14.30.00 Kopi 7.000 (tepat as_of) dan 14.30.01 Teh 9.000 (sedetik sesudahnya)."""
    products = _products(db_session, ["Kopi", "Teh"])
    add_branch(db_session, 1, name="Medan Kota")
    _sale(db_session, 1, TODAY, "14:30:00", 7_000, [(products["Kopi"], 1, 7_000)])
    _sale(db_session, 1, TODAY, "14:30:01", 9_000, [(products["Teh"], 1, 9_000)])
    db_session.commit()


def test_beranda_sale_at_cutoff_second_counts_and_one_second_later_does_not(admin_client, cutoff_second_sales):
    data = _get(admin_client)  # as_of 14.30.00

    hourly = data["hourly"]
    assert [(b["hour"], b["revenue"], b["transactions"]) for b in hourly["buckets"]] == [(14, 7_000.0, 1)]
    assert hourly["today_total"] == 7_000.0
    assert hourly["today_transactions"] == 1
    medan = _branches(data)[1]
    assert medan["today_revenue"] == 7_000.0
    assert medan["days"][-1]["revenue"] == 7_000.0
    assert medan["last_sale_at"] == "2026-12-18T14:30:00+07:00"
    assert data["branches_7d"]["today_total"] == 7_000.0
    assert [(row["name"], row["revenue"]) for row in data["top_products_today"]] == [("Kopi", 7_000.0)]


# ---------------------------------------------------------------------------
# as_of: default sekarang, dan batasnya.
# ---------------------------------------------------------------------------


def test_beranda_without_as_of_uses_now_wib(admin_client, beranda_data):
    response = admin_client.get(URL)  # now_wib dibekukan di AS_OF

    assert response.status_code == 200, response.text
    data = response.json()
    assert data["as_of"] == "2026-12-18T14:30:00+07:00"
    assert data["date"] == "2026-12-18"
    assert data["hourly"]["today_total"] == 117_000.0
    assert data["hourly"]["yesterday_same_time_total"] == 115_000.0
    assert data["branches_7d"]["today_total"] == 117_000.0


@pytest.mark.parametrize(
    ("as_of", "message"),
    [
        ("9999-12-31T23:00:00Z", "tahun 2000 sampai 2100"),
        ("0001-01-01T00:00:00", "tahun 2000 sampai 2100"),
        ("1999-12-31T23:59:59+07:00", "tahun 2000 sampai 2100"),
        ("2026-12-19T14:30:01+07:00", "1 hari"),  # sekarang + 1 hari + 1 detik
        ("2027-06-01T00:00:00+07:00", "1 hari"),
    ],
)
def test_beranda_rejects_as_of_out_of_range(admin_client, as_of, message):
    response = admin_client.get(URL, params={"as_of": as_of})

    assert response.status_code == 422, response.text
    error = response.json()["detail"][0]
    assert error["loc"] == ["query", "as_of"]
    assert message in error["msg"]


@pytest.mark.parametrize("as_of", ["2000-01-01T00:00:00", "2026-12-19T14:30:00+07:00"])
def test_beranda_accepts_as_of_at_the_limits(admin_client, as_of):
    response = admin_client.get(URL, params={"as_of": as_of})

    assert response.status_code == 200, response.text
