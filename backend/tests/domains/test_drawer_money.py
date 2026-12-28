"""Selisih laci yang tidak bisa disembunyikan, stok dari refund, dan uang yang menunggu laci dihitung (T13-07)."""
import csv
import io
from datetime import timedelta

import pytest

from core import clock
from domains.finance.models import CashSession
from domains.inventory.models import StockMovement
from domains.observability.models import AuditEvent
from domains.sales.models import TransactionItem
from tests.domains.test_refunds import PRICE, _fresh_rate_limit, db_session, shop  # noqa: F401  (fixture)

EMPTY_PAIR = ("", "")


def _count(shop, shift, amount):  # noqa: F811
    response = shop.client.put(f"/finance/cash-sessions/{shift['id']}/count", json={"actual_closing_balance": amount})
    assert response.status_code == 200, response.text
    return response.json()


def _close(shop, shift, note=None):  # noqa: F811
    return shop.client.put(f"/finance/cash-sessions/{shift['id']}/close", json={"note": note})


def _closing_event(shop):  # noqa: F811
    return shop.db.query(AuditEvent).filter(AuditEvent.event_type.in_(
        ("FRAUD_ALERT_CASH_SHORTAGE", "CASH_OVERAGE", "CASH_SESSION_CLOSED_NORMAL")
    )).one()


# --- Hitung ulang setelah saldonya terlihat ---


def test_a_throwaway_count_does_not_hide_the_real_shortage(shop):  # noqa: F811
    shift = shop.login("kasir_a").open_shift()  # 100.000
    _count(shop, shift, 0)  # hitungan asal, tampak seperti salah ketik
    shop.sell({"PEN-1": 3})  # uangnya berubah, jadi hitungan tadi batal
    assert _count(shop, shift, 110_000)["difference"] == -20_000  # hitungan yang sebenarnya
    counted = _count(shop, shift, 130_000)  # disamakan dengan saldo yang baru saja terlihat
    assert (counted["difference"], counted["last_blind_difference"], counted["first_difference"]) == (
        0, -20_000, -100_000,
    )
    assert counted["difference_to_explain"] == -100_000, "yang terbesar, dan pemilik melihat hitungan pertamanya Rp 0"
    assert counted["earlier_differences"] == [-100_000]
    assert (counted["first_counted_balance"], counted["first_counted_difference"]) == (0, -100_000)

    refused = _close(shop, shift)
    assert (refused.status_code, refused.json()["detail"]["code"]) == (400, "CATATAN_WAJIB")
    closed = _close(shop, shift, "salah hitung").json()

    assert (closed["status"], closed["difference"], closed["last_blind_difference"]) == ("closed", 0, -20_000)
    event = _closing_event(shop)
    assert event.event_type == "FRAUD_ALERT_CASH_SHORTAGE"
    assert (event.event_data["difference"], event.event_data["last_blind_difference"]) == (0, -20_000)


def test_a_bogus_count_before_a_matching_one_still_needs_a_note(shop):  # noqa: F811
    """Saldonya sudah terlihat dari hitungan pertama, jadi hitungan "buta" berikutnya selalu cocok."""
    shift = shop.login("kasir_a").open_shift()
    _count(shop, shift, 1)
    shop.sell({"PEN-1": 1})
    counted = _count(shop, shift, 110_000)
    assert (counted["last_blind_difference"], counted["difference_to_explain"]) == (0, -99_999)

    assert _close(shop, shift).status_code == 400
    assert _close(shop, shift, "salah ketik").status_code == 200
    assert _closing_event(shop).event_type == "FRAUD_ALERT_CASH_SHORTAGE"


@pytest.mark.parametrize("last", [110_000, 109_999, 110_001, 105_000])
def test_a_recount_cannot_shrink_a_shortage(shop, last):  # noqa: F811
    """Meleset satu rupiah pun tidak boleh menutupi kekurangan yang terlihat di hitungan pertama."""
    shift = shop.login("kasir_a").open_shift()  # 100.000
    shop.sell({"PEN-1": 1})
    assert _count(shop, shift, 60_000)["difference"] == -50_000
    counted = _count(shop, shift, last)
    assert (counted["difference"], counted["difference_to_explain"]) == (last - 110_000, -50_000)
    assert _close(shop, shift).status_code == 400

    closed = _close(shop, shift, "salah hitung").json()

    assert (closed["first_counted_balance"], closed["first_counted_difference"]) == (60_000, -50_000)
    assert (closed["actual_closing_balance"], closed["count_attempts"]) == (last, 2)
    event = _closing_event(shop)
    assert event.event_type == "FRAUD_ALERT_CASH_SHORTAGE"
    recorded = event.event_data
    assert (recorded["first_counted_balance"], recorded["first_counted_difference"]) == (60_000, -50_000)


@pytest.mark.parametrize("counts, last, earlier", [
    # Angka yang sengaja diketik terlalu besar, lalu hitungan yang jujur.
    ([(10_000_000, 0), (80_000, 0)], -20_000, [9_900_000]),
    # Sama, tetapi saldonya sudah terlihat, jadi hitungan terakhirnya disamakan.
    ([(10_000_000, 1), (90_000, 0), (110_000, 0)], 0, [-20_000, 9_900_000]),
    ([(10_000_000, 1), (90_000, 1), (120_000, 0)], 0, [-20_000, 9_900_000]),
    # Kurang dan lebih sama besar.
    ([(80_000, 1), (130_000, 0), (110_000, 0)], 0, [-20_000, 20_000]),
    # Kelebihan yang lebih kecil dari kekurangannya, dan bukan hitungan terakhir.
    ([(50_000, 1), (130_000, 1), (120_000, 0)], 0, [-50_000, 20_000]),
    # Kurang setelah saldonya terlihat, lalu disamakan.
    ([(100_000, 0), (50_000, 1), (110_000, 0)], 0, [-50_000]),
    ([(10_000_000, 0), (80_000, 0), (100_000, 0)], 0, [-20_000, 9_900_000]),
    # Uang lebih yang diambil, lalu laci dibuat kurang satu rupiah.
    ([(150_000, 0), (99_999, 0)], -1, [50_000]),
])
def test_a_shortage_and_an_overage_do_not_hide_each_other(shop, counts, last, earlier):  # noqa: F811
    """`counts`: uang yang dihitung, lalu berapa pena yang dijual sesudahnya (Rp 10.000 per pena)."""
    shift = shop.login("kasir_a").open_shift()  # 100.000
    for amount, sold in counts:
        counted = _count(shop, shift, amount)
        if sold:
            shop.sell({"PEN-1": sold})

    assert (counted["difference"], counted["earlier_differences"]) == (last, earlier)
    assert counted["difference_to_explain"] == min([last, *earlier]), "kekurangannya lebih dulu"
    assert _close(shop, shift).status_code == 400
    assert _close(shop, shift, "salah hitung").status_code == 200
    assert _closing_event(shop).event_type == "FRAUD_ALERT_CASH_SHORTAGE"


def test_a_shift_that_was_counted_before_the_migration_keeps_its_shortage(shop):  # noqa: F811
    """Shift itu masih buka saat kolom barunya dipasang, jadi kolomnya kosong."""
    shift = shop.login("kasir_a").open_shift()
    _count(shop, shift, 80_000)
    shop.db.query(CashSession).update({"largest_shortage": None, "largest_overage": None})
    shop.db.commit()
    shop.sell({"PEN-1": 1})

    assert _count(shop, shift, 140_000)["earlier_differences"] == [-20_000]
    assert _count(shop, shift, 110_000)["earlier_differences"] == [-20_000, 30_000]


def test_one_rupiah_of_petty_cash_does_not_start_the_shift_over(shop):  # noqa: F811
    """Uang yang berubah membatalkan hitungan, tetapi saldonya sudah pernah terlihat."""
    shift = shop.login("kasir_a").open_shift()
    _count(shop, shift, 50_000)
    petty = {"cash_session_id": shift["id"], "amount": 1, "description": "Parkir", "type": "expense"}
    assert shop.client.post("/finance/cash-sessions/petty-cash", json=petty).status_code == 201

    counted = _count(shop, shift, 99_999)

    assert (counted["difference"], counted["difference_to_explain"]) == (0, -50_000)
    assert (counted["first_counted_balance"], counted["first_counted_difference"]) == (50_000, -50_000)


def test_a_larger_last_difference_is_the_one_to_explain(shop):  # noqa: F811
    shift = shop.login("kasir_a").open_shift()
    _count(shop, shift, 99_000)
    assert _count(shop, shift, 40_000)["difference_to_explain"] == -60_000


def test_an_honest_count_closes_without_a_note(shop):  # noqa: F811
    shift = shop.login("kasir_a").open_shift()
    _count(shop, shift, 100_000)
    shop.sell({"PEN-1": 1})
    assert _count(shop, shift, 110_000)["difference_to_explain"] == 0

    assert _close(shop, shift).status_code == 200
    assert _closing_event(shop).event_type == "CASH_SESSION_CLOSED_NORMAL"


def test_the_blind_difference_waits_for_the_count_too(shop):  # noqa: F811
    shift = shop.login("kasir_a").open_shift()
    _count(shop, shift, 90_000)
    shop.sell({"PEN-1": 1})

    now = shop.client.get("/finance/cash-sessions/current").json()

    assert [now[key] for key in (
        "first_difference", "last_blind_difference", "first_counted_balance", "first_counted_difference",
        "difference_to_explain",
    )] == [None] * 5
    assert now["earlier_differences"] == []


# --- Stok dari refund ---


def test_a_refund_of_one_product_on_two_lines_returns_all_of_it(shop):  # noqa: F811
    """Penjualan lama masih bisa memuat satu barang di dua baris."""
    shop.login("pemilik").open_shift()
    sale = shop.sell({"PEN-1": 3, "KERTAS-1": 2})
    pen = shop.product("PEN-1").id
    shop.db.query(TransactionItem).filter_by(product_id=shop.product("KERTAS-1").id).update({"product_id": pen})
    shop.db.commit()
    before = shop.stock()
    stock, version = before.current_stock, before.version

    items = shop.db.query(TransactionItem).all()
    response = shop.client.post(f"/transactions/{sale['id']}/refunds", json={
        "items": [{"item_id": str(item.id), "quantity": item.quantity, "damaged": False} for item in items],
        "reason": "wrong_item", "total_amount": 5 * PRICE,
    })

    assert response.status_code == 201, response.text
    after = shop.stock()
    assert (after.current_stock, after.version) == (stock + 5, version + 1)
    (movement,) = shop.db.query(StockMovement).filter_by(reason="Refund").all()
    assert (movement.quantity, movement.stock_after) == (5, stock + 5)


# --- Nomor transaksi dan metode bayar ---


def _exported(shop):  # noqa: F811
    response = shop.client.post(
        "/reporting/export", json={"export_type": "SALES", "period": "week", "export_format": "CSV"}
    )
    assert response.status_code == 200, response.text
    return [
        (row["type"], row["transaction_id"], row["payment_method"])
        for row in csv.DictReader(io.StringIO(response.content.decode("utf-8-sig")))
    ]


def _numbers(shop):  # noqa: F811
    response = shop.client.get("/inventory/stock/movements", params={"source": "cashier"})
    assert response.status_code == 200, response.text
    return {row["reference_id"] for row in response.json()["items"]}


def _closed_yesterday(shop):  # noqa: F811
    """Shift yang baru saja dibuka menjadi shift kemarin yang sudah ditutup."""
    shift = shop.db.query(CashSession).one()
    yesterday = clock.now_wib() - timedelta(days=1)
    shift.status, shift.counted_at, shift.start_time, shift.end_time = "closed", yesterday, yesterday, yesterday
    shop.db.commit()


@pytest.fixture
def busy(shop):  # noqa: F811
    """Kemarin: tunai, QRIS, dan satu tunai lagi. Hari ini, laci belum dihitung: tiga refund dan dua penjualan."""
    shop.login("pemilik").open_shift()
    shop.old_cash, shop.old_qris, shop.untouched = shop.sell(), shop.sell(method="QRIS"), shop.sell()
    _closed_yesterday(shop)
    shop.shift = shop.open_shift()
    assert shop.refund(shop.old_cash).status_code == 201
    assert shop.refund(shop.old_qris).status_code == 201
    shop.sold = shop.sell({"KERTAS-1": 1}, method="QRIS")
    assert shop.refund(shop.sold, {"KERTAS-1": 1}).status_code == 201
    shop.kept = shop.sell({"KERTAS-1": 1})
    shop.all_ids = {sale["id"] for sale in (shop.old_cash, shop.old_qris, shop.untouched, shop.sold, shop.kept)}
    return shop


def test_a_stock_manager_cannot_tell_which_refunds_were_cash(busy):
    rows = _exported(busy.login("manajer_1"))

    assert len(rows) == 8
    assert {(number, method) for kind, number, method in rows if kind == "refund"} == {EMPTY_PAIR}
    sales = [(number, method) for kind, number, method in rows if kind == "sale"]
    assert sorted(sales) == sorted([EMPTY_PAIR] * 4 + [(busy.untouched["id"], "CASH")])


@pytest.mark.parametrize("sku", ["KERTAS-1", "PEN-1"])
def test_repeating_a_movement_of_the_till_gives_no_sale_number(busy, sku):
    """Id catatan penjualan terlihat di daftar. Mengirimnya lagi sebagai catatan staf tidak boleh membukanya."""
    busy.login("manajer_1")
    rows = busy.client.get("/inventory/stock/movements", params={"source": "cashier"}).json()["items"]
    assert rows
    for row in (row for row in rows if row["product_id"] == str(busy.product(sku).id)):
        again = busy.client.post("/inventory/stock/movement", json={
            "store_nbr": 1, "product_id": row["product_id"], "movement_type": row["movement_type"],
            "quantity": abs(row["quantity"]), "reason": row["reason"], "client_id": row["id"],
        })
        assert (again.status_code, again.json()["detail"]["code"]) == (409, "CATATAN_SUDAH_DIPAKAI"), row


def test_a_repeated_record_is_only_answered_for_its_own_author(shop):  # noqa: F811
    record = {
        "store_nbr": 1, "product_id": str(shop.product().id), "movement_type": "IN", "quantity": 2, "reason": "Kiriman",
        "client_id": "7b0f5a51-2a3c-4d7e-9d9f-0d3a55c1f001",
    }
    send = lambda: shop.client.post("/inventory/stock/movement", json=record)  # noqa: E731
    shop.login("manajer_1")
    assert (send().status_code, send().status_code) == (201, 201), "kiriman ulang sendiri dijawab sama"

    shop.login("pemilik")
    assert send().status_code == 409


def test_a_till_record_of_the_same_account_is_not_a_staff_record(shop):  # noqa: F811
    """Pemilik yang ikut menjual juga punya catatan kasir atas namanya."""
    shop.login("pemilik").open_shift()
    shop.sell({"PEN-1": 1})
    row = shop.db.query(StockMovement).filter_by(source="cashier").one()

    again = shop.client.post("/inventory/stock/movement", json={
        "store_nbr": 1, "product_id": str(shop.product().id), "movement_type": "OUT", "quantity": 1,
        "reason": row.reason, "client_id": str(row.id),
    })

    assert again.status_code == 409


def test_stock_movements_give_no_sale_number_from_an_uncounted_drawer(busy):
    assert _numbers(busy.login("manajer_1")) == {None, busy.untouched["id"]}
    # Nota dengan nomor tercetak tetap terbuka, untuk cetak ulang dan refund.
    assert busy.find(busy.sold).status_code == 200


def test_the_numbers_return_after_the_count(busy):
    _count(busy, busy.shift, 100_000)

    manager = busy.login("manajer_1")

    assert _numbers(manager) == busy.all_ids
    assert {number for _, number, _ in _exported(manager)} == busy.all_ids
    assert "" not in {method for _, _, method in _exported(manager)}


def test_the_owner_always_sees_the_numbers(busy):
    assert _numbers(busy) == busy.all_ids
    assert {number for _, number, _ in _exported(busy)} == busy.all_ids


def test_an_uncounted_drawer_of_another_branch_hides_nothing(busy):
    shift = busy.login("manajer_2").open_shift(store_nbr=2)
    sale = busy.sell(store_nbr=2)
    assert busy.refund(sale).status_code == 201
    _count(busy, shift, 120_000)

    assert _numbers(busy) == {sale["id"]}


# --- Omzet untuk kasir ---

REVENUE_PATHS = ("/dashboard/overview", "/transactions/summary/today")


def test_a_cashier_sees_no_revenue_until_the_drawer_is_counted(shop):  # noqa: F811
    shift = shop.login("kasir_a").open_shift()
    shop.sell({"PEN-1": 3})

    home = shop.client.get("/dashboard/beranda").json()
    assert home["revenue_hidden"] is True
    assert (home["hourly"]["today_total"], home["hourly"]["today_transactions"]) == (0, 0)
    assert (home["branches_7d"]["branches"], home["branches_7d"]["today_total"]) == ([], 0)
    assert home["top_products_today"] == []
    for path in REVENUE_PATHS:
        refused = shop.client.get(path)
        assert (refused.status_code, refused.json()["detail"]["code"]) == (403, "LACI_BELUM_DIHITUNG"), path

    _count(shop, shift, 130_000)
    home = shop.client.get("/dashboard/beranda").json()
    assert (home["revenue_hidden"], home["hourly"]["today_total"]) == (False, 30_000)
    assert [shop.client.get(path).status_code for path in REVENUE_PATHS] == [200, 200]


@pytest.mark.parametrize("username", ["kasir_b", "manajer_1", "pemilik"])
def test_others_keep_the_revenue_on_the_home_page(shop, username):  # noqa: F811
    shop.login("kasir_a").open_shift()
    shop.sell({"PEN-1": 3})
    shop.login(username)
    if username != "kasir_b":  # laci sendiri tidak menahan omzet untuk manajer stok dan pemilik
        shop.open_shift()

    home = shop.client.get("/dashboard/beranda").json()

    assert (home["revenue_hidden"], home["hourly"]["today_total"]) == (False, 30_000)
    assert [shop.client.get(path).status_code for path in REVENUE_PATHS] == [200, 200]
