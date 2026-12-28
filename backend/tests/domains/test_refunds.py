"""Refund (SPEC 4.4): persetujuan atasan, stok, laci shift, batas 7 hari, dan riwayatnya."""
import uuid
from datetime import timedelta

import bcrypt
import pytest
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from core import clock
from core.database import Base
from core.security import get_current_user_payload
from domains.finance.models import CashSession
from domains.identity import service as identity_service
from domains.identity.models import User
from domains.inventory.models import Inventory, Product, StockMovement
from domains.notification.models import Notification
from domains.observability.models import AuditEvent
from domains.reporting import service as reporting_service
from domains.reporting.models import ExportFormat
from domains.reporting.service import ReportingService
from domains.sales import refunds
from domains.sales.models import Refund, Transaction, TransactionItem
from domains.sales.pricing import refund_amount
from main import app
from tests.factories import add_branch

PRICE = 10_000.0
COST = 4_000.0
PIN = "482615"
PEOPLE = {
    # username: (peran, cabang)
    "kasir_a": ("cashier", 1),
    "kasir_b": ("cashier", 1),
    "kasir_lain": ("cashier", 2),
    "manajer_1": ("inventory_manager", 1),
    "manajer_2": ("inventory_manager", 2),
    "pemilik": ("owner", None),
}


@pytest.fixture
def db_session():
    """Commit dan rollback sungguhan (menggantikan fixture conftest yang dibungkus satu transaksi luar)."""
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(bind=engine)
    with sessionmaker(autocommit=False, autoflush=False, bind=engine)() as session:
        yield session
    engine.dispose()


@pytest.fixture(autouse=True)
def _fresh_rate_limit(monkeypatch):
    from core.rate_limit import limiter

    dummy = bcrypt.hashpw(b"dummy-pin", bcrypt.gensalt(rounds=4)).decode("utf-8")
    monkeypatch.setattr(identity_service, "_dummy_pin_hash", lambda: dummy)
    limiter.reset()
    yield
    limiter.reset()


@pytest.fixture
def shop(client, db_session):
    """Dua cabang dengan pegawai dan dua barang. `shop.login(username)` berganti pengguna."""
    pin_hash = bcrypt.hashpw(PIN.encode(), bcrypt.gensalt(rounds=4)).decode()
    for store_nbr in (1, 2):
        add_branch(db_session, store_nbr)
    for username, (role, store_nbr) in PEOPLE.items():
        db_session.add(User(username=username, role=role, store_nbr=store_nbr, full_name=username.title(),
                            pin_hash=pin_hash, approval_pin_hash=pin_hash))
    for sku, cost in (("PEN-1", COST), ("KERTAS-1", 0.0)):
        product = Product(sku=sku, name=sku.title(), category="ATK", family="ATK", base_price=PRICE, cost_price=cost)
        db_session.add(product)
        db_session.flush()
        for store_nbr in (1, 2):
            db_session.add(Inventory(product_id=product.id, store_nbr=store_nbr, current_stock=100))
    db_session.commit()
    yield Shop(client, db_session)
    app.dependency_overrides.pop(get_current_user_payload, None)


class Shop:
    def __init__(self, client, db):
        self.client = client
        self.db = db

    def login(self, username):
        role, store_nbr = PEOPLE[username]
        app.dependency_overrides[get_current_user_payload] = lambda: {
            "sub": username, "username": username, "role": role, "store_nbr": store_nbr,
        }
        return self

    def product(self, sku="PEN-1"):
        return self.db.query(Product).filter_by(sku=sku).one()

    def stock(self, sku="PEN-1", store_nbr=1):
        self.db.expire_all()
        return self.db.query(Inventory).filter_by(product_id=self.product(sku).id, store_nbr=store_nbr).one()

    def open_shift(self, store_nbr=1, balance=100_000):
        response = self.client.post(
            "/finance/cash-sessions/open", json={"opening_balance": balance, "store_nbr": store_nbr}
        )
        assert response.status_code == 201, response.text
        return response.json()

    def count_drawers(self):
        """Uang di riwayat baru tampil setelah lacinya dihitung (SPEC 4.3)."""
        self.db.query(CashSession).update({"counted_at": clock.now_wib()})
        self.db.commit()

    def sell(self, quantities=None, method="CASH", store_nbr=1):
        """Jual `{sku: jumlah}` atas nama yang login, lalu kembalikan jawaban servernya."""
        items = [
            {
                "product_id": str(self.product(sku).id), "quantity": quantity, "unit_price_at_time": PRICE,
                "version_at_transaction": self.stock(sku, store_nbr).version,
            }
            for sku, quantity in (quantities or {"PEN-1": 3}).items()
        ]
        response = self.client.post(
            "/transactions/", json={"store_nbr": store_nbr, "payment_method": method, "items": items}
        )
        assert response.status_code == 201, response.text
        return response.json()

    def number(self, sale):
        return sale["id"].replace("-", "")[:8]

    def find(self, sale):
        return self.client.get(f"/transactions/by-number/{self.number(sale)}")

    def lines(self, sale):
        rows = self.db.query(TransactionItem).filter_by(transaction_id=uuid.UUID(sale["id"])).all()
        return {row.product.sku: row for row in rows}

    def refund(self, sale, quantities=None, *, total=None, damaged=(), pin=PIN, username="pemilik", **extra):
        quantities = quantities or {"PEN-1": 1}
        lines = self.lines(sale)
        body = {
            "items": [
                {"item_id": str(lines[sku].id), "quantity": quantity, "damaged": sku in damaged}
                for sku, quantity in quantities.items()
            ],
            "reason": "wrong_item",
            "total_amount": sum(quantities.values()) * PRICE if total is None else total,
            **extra,
        }
        if username is not None:
            body.update(username=username, pin=pin)
        return self.client.post(f"/transactions/{sale['id']}/refunds", json=body)

    def refunds(self):
        self.db.expire_all()
        return self.db.query(Refund).all()


def _code(response):
    return response.json()["detail"]["code"]


@pytest.fixture
def cashier(shop):
    shop.login("kasir_a").open_shift()
    return shop


# --- Uang, stok, dan catatannya ---


def test_cash_refund_returns_the_goods_and_takes_the_money_from_the_drawer(cashier):
    sale = cashier.sell({"PEN-1": 3})
    before = cashier.stock()
    stock, version = before.current_stock, before.version

    response = cashier.refund(sale, {"PEN-1": 2})

    assert response.status_code == 201, response.text
    body = response.json()
    assert (body["total_amount"], body["payment_method"]) == (20_000, "CASH")
    assert (body["processed_by_name"], body["approved_by_name"]) == ("Kasir_A", "Pemilik")
    assert [(item["sku"], item["quantity"], item["amount"], item["damaged"]) for item in body["items"]] == [
        ("PEN-1", 2, 20_000, False)
    ]

    after = cashier.stock()
    assert (after.current_stock, after.version) == (stock + 2, version + 1)
    movement = cashier.db.query(StockMovement).filter_by(movement_type="IN").one()
    assert (movement.quantity, movement.stock_after, movement.source) == (2, stock + 2, "cashier")
    assert movement.reference_id == uuid.UUID(sale["id"])

    shift = cashier.db.query(CashSession).one()
    counted = cashier.client.put(f"/finance/cash-sessions/{shift.id}/count", json={"actual_closing_balance": 110_000})
    # 100.000 saldo awal + 30.000 penjualan - 20.000 refund
    assert counted.json()["expected_closing_balance"] == 110_000
    assert counted.json()["cash_refunds"] == 20_000
    assert counted.json()["difference"] == 0

    # Penjualan asalnya tidak berubah.
    assert cashier.db.query(Transaction).one().total_amount == 30_000
    event = cashier.db.query(AuditEvent).filter_by(event_type="REFUND_CREATED").one()
    assert event.event_data["total_amount"] == 20_000


def test_refund_uses_the_shift_of_the_person_who_processes_it(shop):
    sale = shop.login("kasir_a").open_shift() and shop.sell({"PEN-1": 1})
    second = shop.login("kasir_b").open_shift()

    assert shop.refund(sale).status_code == 201

    assert str(shop.refunds()[0].cash_session_id) == second["id"]


def test_cash_refund_without_an_open_shift_is_refused(shop):
    shop.login("kasir_a").open_shift()
    sale = shop.sell()

    response = shop.login("kasir_b").refund(sale)

    assert (response.status_code, _code(response)) == (409, "SHIFT_BELUM_DIBUKA")
    assert shop.refunds() == []


def test_owner_needs_an_own_shift_for_cash_but_not_for_qris(shop):
    shop.login("kasir_a").open_shift()
    cash, qris = shop.sell(), shop.sell(method="QRIS")
    shop.login("pemilik")

    refused = shop.refund(cash, username=None)
    accepted = shop.refund(qris, username=None)

    assert (refused.status_code, _code(refused)) == (409, "SHIFT_BELUM_DIBUKA")
    assert accepted.status_code == 201, accepted.text
    assert accepted.json()["approved_by_name"] == "Pemilik"
    assert shop.refunds()[0].cash_session_id is None


def test_cash_refund_needs_a_shift_at_the_branch_of_the_sale(shop):
    shop.login("kasir_a").open_shift()
    sale = shop.sell()
    shop.login("pemilik").open_shift(store_nbr=2)

    response = shop.refund(sale, username=None)

    assert (response.status_code, _code(response)) == (409, "SHIFT_CABANG_LAIN")


def test_qris_refund_does_not_touch_the_drawer(cashier):
    sale = cashier.sell(method="QRIS")

    assert cashier.refund(sale).status_code == 201

    shift = cashier.db.query(CashSession).one()
    counted = cashier.client.put(f"/finance/cash-sessions/{shift.id}/count", json={"actual_closing_balance": 100_000})
    assert (counted.json()["difference"], counted.json()["cash_refunds"]) == (0, 0)


def test_refund_after_the_count_makes_the_count_void(cashier):
    sale = cashier.sell()
    shift = cashier.db.query(CashSession).one()
    cashier.client.put(f"/finance/cash-sessions/{shift.id}/count", json={"actual_closing_balance": 130_000})

    assert cashier.refund(sale).status_code == 201

    cashier.db.expire_all()
    assert cashier.db.query(CashSession).one().counted_at is None


def test_open_shift_does_not_tell_the_cashier_the_refund_total(cashier):
    """Hitung buta (SPEC 4.3): rincian uang shift yang masih buka hanya untuk admin dan pemilik."""
    cashier.refund(cashier.sell())

    assert cashier.client.get("/finance/cash-sessions/current").json()["cash_refunds"] is None


def test_damaged_goods_do_not_return_to_stock(cashier):
    sale = cashier.sell({"PEN-1": 1, "KERTAS-1": 1})
    pen, paper = cashier.stock().current_stock, cashier.stock("KERTAS-1").current_stock

    response = cashier.refund(sale, {"PEN-1": 1, "KERTAS-1": 1}, damaged={"PEN-1"}, reason="damaged")

    assert response.status_code == 201, response.text
    assert cashier.stock().current_stock == pen
    assert cashier.stock("KERTAS-1").current_stock == paper + 1


def test_goods_of_a_deactivated_product_still_return(cashier):
    sale = cashier.sell({"PEN-1": 1})
    stock = cashier.stock().current_stock
    cashier.product().is_active = False
    cashier.db.commit()

    assert cashier.refund(sale).status_code == 201
    assert cashier.stock().current_stock == stock + 1


# --- Jumlah dan nilainya ---


@pytest.mark.parametrize(("subtotal", "quantity"), [(10_000, 3), (9_999, 7), (1, 2), (0, 5), (95_250, 6)])
def test_refunding_piece_by_piece_adds_up_to_what_was_paid(subtotal, quantity):
    parts = [refund_amount(subtotal, quantity, already, 1) for already in range(quantity)]

    assert sum(parts) == subtotal
    assert max(parts) - min(parts) <= 1
    assert refund_amount(subtotal, quantity, 0, quantity) == subtotal


def test_refund_value_follows_the_discounted_price(cashier):
    sale = cashier.sell({"PEN-1": 3})
    row = cashier.lines(sale)["PEN-1"]
    row.subtotal, row.transaction_discount_amount = 20_000, 10_000
    cashier.db.commit()

    first = cashier.refund(sale, total=6_667)
    second = cashier.refund(sale, {"PEN-1": 2}, total=13_333)

    assert (first.status_code, second.status_code) == (201, 201), second.text


def test_more_than_what_is_left_is_refused(cashier):
    sale = cashier.sell({"PEN-1": 3})
    assert cashier.refund(sale, {"PEN-1": 2}).status_code == 201

    response = cashier.refund(sale, {"PEN-1": 2})

    assert (response.status_code, _code(response)) == (409, "REFUND_MELEBIHI_PEMBELIAN")
    assert len(cashier.refunds()) == 1


@pytest.mark.parametrize("limit", ["MAX_REFUNDS", "MAX_REFUND_LINES"])
def test_one_sale_has_a_limit_on_its_refunds(cashier, monkeypatch, limit):
    """Semua refund satu penjualan dimuat setiap penjualannya dibuka."""
    monkeypatch.setattr(refunds, limit, 2)
    sale = cashier.sell({"PEN-1": 3})
    for _ in range(2):
        assert cashier.refund(sale, {"PEN-1": 1}).status_code == 201

    refused = cashier.refund(sale, {"PEN-1": 1})

    assert (refused.status_code, _code(refused)) == (409, "REFUND_TERLALU_BANYAK")
    assert len(cashier.refunds()) == 2


def test_the_public_receipt_does_not_load_the_refunds(cashier):
    sale = cashier.sell({"PEN-1": 2})
    assert cashier.refund(sale, {"PEN-1": 1}).status_code == 201
    statements = []
    listener = lambda *args: statements.append(args[2])  # noqa: E731
    event.listen(cashier.db.get_bind(), "before_cursor_execute", listener)
    try:
        assert cashier.client.get(f"/receipts/{sale['receipt_code']}").status_code == 200
    finally:
        event.remove(cashier.db.get_bind(), "before_cursor_execute", listener)

    assert statements
    assert not [statement for statement in statements if "refund" in statement or "queue_events" in statement]


def test_sales_and_refunds_share_the_limit_of_one_download(cashier, monkeypatch):
    for _ in range(2):
        assert cashier.refund(cashier.sell({"PEN-1": 1})).status_code == 201
    read = []
    build = ReportingService._build_sales_df
    monkeypatch.setattr(ReportingService, "_build_sales_df", lambda *args: read.append(build(*args)) or read[-1])
    monkeypatch.setitem(reporting_service.MAX_EXPORT_ROWS, ExportFormat.CSV, 2)
    cashier.login("pemilik")

    refused = cashier.client.post("/reporting/export", json={
        "export_type": "SALES", "export_format": "CSV", "period": "week",
    })

    assert refused.status_code == 413
    assert len(read[0]) == 3, "berhenti membaca di satu baris lewat batas"


def test_total_that_the_supervisor_did_not_see_is_refused(cashier):
    response = cashier.refund(cashier.sell(), total=9_000)

    assert (response.status_code, _code(response)) == (409, "REFUND_BERUBAH")
    assert cashier.refunds() == []


def test_an_item_of_another_sale_is_refused(cashier):
    first, second = cashier.sell(), cashier.sell()
    line = cashier.lines(second)["PEN-1"]

    response = cashier.client.post(
        f"/transactions/{first['id']}/refunds",
        json={"items": [{"item_id": str(line.id), "quantity": 1}], "reason": "wrong_item", "total_amount": 10_000,
              "username": "pemilik", "pin": PIN},
    )

    assert (response.status_code, _code(response)) == (400, "BARANG_BUKAN_DARI_TRANSAKSI")


@pytest.mark.parametrize(
    "change",
    [
        pytest.param({"items": []}, id="no-items"),
        pytest.param({"reason": "other"}, id="other-without-note"),
        pytest.param({"reason": "bosan"}, id="unknown-reason"),
        pytest.param({"note": "x" * 201}, id="long-note"),
    ],
)
def test_incomplete_requests_are_refused(cashier, change):
    assert cashier.refund(cashier.sell(), **change).status_code == 422


def test_the_same_line_twice_in_one_request_is_refused(cashier):
    sale = cashier.sell()
    line = str(cashier.lines(sale)["PEN-1"].id)

    response = cashier.refund(sale, items=[{"item_id": line, "quantity": 1}, {"item_id": line, "quantity": 1}])

    assert response.status_code == 422


# --- Batas waktu ---


@pytest.mark.parametrize(("age", "status"), [(7, 201), (8, 409)])
def test_refund_is_possible_for_seven_days(cashier, age, status):
    sale = cashier.sell()
    cashier.db.query(Transaction).one().date = clock.today_wib() - timedelta(days=age)
    cashier.db.commit()

    response = cashier.refund(sale)

    assert response.status_code == status, response.text
    if status == 409:
        assert _code(response) == "REFUND_LEWAT_WAKTU"
        assert cashier.find(sale).json()["refund_state"] == "expired"


# --- Persetujuan ---


def test_cashier_needs_a_supervisor(cashier):
    response = cashier.refund(cashier.sell(), username=None)

    assert (response.status_code, _code(response)) == (403, "REFUND_BUTUH_PERSETUJUAN")
    assert cashier.refunds() == []


@pytest.mark.parametrize(
    ("username", "pin", "code"),
    [
        pytest.param("pemilik", "0000", "PENYETUJU_DITOLAK", id="wrong-pin"),
        pytest.param("kasir_b", PIN, "PENYETUJU_TIDAK_BERHAK", id="another-cashier"),
        pytest.param("manajer_2", PIN, "PENYETUJU_TIDAK_BERHAK", id="manager-of-another-branch"),
    ],
)
def test_wrong_supervisor_is_refused_and_logged(cashier, username, pin, code):
    response = cashier.refund(cashier.sell(), username=username, pin=pin)

    assert (response.status_code, _code(response)) == (403, code)
    assert cashier.refunds() == []
    assert cashier.db.query(AuditEvent).filter_by(event_type="REFUND_APPROVAL_REJECTED").count() == 1


def test_stock_manager_of_the_branch_may_approve(cashier):
    assert cashier.refund(cashier.sell(), username="manajer_1").status_code == 201


@pytest.mark.parametrize("pin", [PIN, "000000"])
def test_without_a_shift_the_answer_says_nothing_about_the_pin(shop, pin):
    """Kalau PIN diperiksa dulu, jawaban yang berbeda memastikan sebuah PIN tanpa kabar ke atasannya."""
    shop.login("kasir_a").open_shift()
    sale = shop.sell()

    refused = shop.login("kasir_b").refund(sale, pin=pin)

    assert (refused.status_code, _code(refused)) == (409, "SHIFT_BELUM_DIBUKA")
    assert shop.db.query(AuditEvent).filter_by(event_type="REFUND_APPROVAL_REJECTED").count() == 0


def test_the_supervisor_hears_about_a_right_pin_when_the_refund_fails(cashier, monkeypatch):
    sale = cashier.sell()

    def fail(*args, **kwargs):
        raise RuntimeError("database")

    monkeypatch.setattr(refunds.sales_repo, "add_refund", fail)
    with pytest.raises(RuntimeError):
        cashier.refund(sale)

    (told,) = cashier.db.query(Notification).all()
    assert told.recipient_id == cashier.db.query(User).filter_by(username="pemilik").one().id
    assert told.meta_data["kind"] == "unused"
    assert "tidak ada yang disetujui" in told.message
    assert cashier.refunds() == []


@pytest.mark.parametrize("second, told", [("pemilik", ["pemilik"]), ("manajer_1", [])])
def test_a_repeated_refund_cannot_check_a_pin_in_silence(cashier, monkeypatch, second, told):
    """Kiriman kembar yang menunggu kunci: PIN keduanya diterima, tetapi jawabannya refund yang pertama."""
    sale, refund_id = cashier.sell({"PEN-1": 2}), str(uuid.uuid4())
    first = cashier.refund(sale, username="manajer_1", client_refund_id=refund_id)
    cashier.db.query(Notification).delete()
    cashier.db.commit()
    find, looked = refunds._recorded, []

    def not_recorded_yet(*args):
        looked.append(1)
        return None if len(looked) == 1 else find(*args)

    monkeypatch.setattr(refunds, "_recorded", not_recorded_yet)

    again = cashier.refund(sale, username=second, client_refund_id=refund_id)

    assert (again.status_code, again.json()["id"]) == (first.status_code, first.json()["id"]), again.text
    names = [cashier.db.get(User, note.recipient_id).username for note in cashier.db.query(Notification)]
    assert names == told


def test_the_supervisor_hears_about_a_right_pin_at_another_branch(cashier):
    refused = cashier.refund(cashier.sell(), username="manajer_2")

    assert _code(refused) == "PENYETUJU_TIDAK_BERHAK"
    (told,) = cashier.db.query(Notification).all()
    assert told.recipient_id == cashier.db.query(User).filter_by(username="manajer_2").one().id
    assert told.meta_data["kind"] == "unused"


def test_a_refund_that_cannot_happen_does_not_use_up_pin_attempts(cashier):
    response = cashier.refund(cashier.sell(), {"PEN-1": 9}, pin="0000")

    assert _code(response) == "REFUND_MELEBIHI_PEMBELIAN"
    assert cashier.db.query(AuditEvent).filter_by(event_type="REFUND_APPROVAL_REJECTED").count() == 0


# --- Mencari lewat nomor struk ---


def test_cashier_finds_a_colleagues_sale_by_its_receipt_number(shop):
    shop.login("kasir_a").open_shift()
    sale = shop.sell({"PEN-1": 3})
    shop.login("kasir_b")

    assert shop.client.get(f"/transactions/{sale['id']}").status_code == 403
    found = shop.find(sale)

    assert found.status_code == 200, found.text
    body = found.json()
    assert (body["id"], body["refund_state"], body["refunded_amount"]) == (sale["id"], "open", 0)
    assert [(item["sku"], item["quantity"], item["refunded_quantity"]) for item in body["items"]] == [("PEN-1", 3, 0)]
    # Nomor di struk ditulis huruf besar.
    assert shop.client.get(f"/transactions/by-number/{shop.number(sale).upper()}").status_code == 200


def test_receipt_of_another_branch_is_not_found(shop):
    shop.login("kasir_a").open_shift()
    sale = shop.sell()
    shop.login("kasir_lain").open_shift(store_nbr=2)

    assert (shop.find(sale).status_code, _code(shop.find(sale))) == (404, "TRANSAKSI_TIDAK_DITEMUKAN")
    assert (shop.refund(sale).status_code, _code(shop.refund(sale))) == (404, "TRANSAKSI_TIDAK_DITEMUKAN")


@pytest.mark.parametrize("number", ["1234567", "zzzzzzzz", "12345678-"])
def test_incomplete_number_is_refused(cashier, number):
    """Nomor harus lengkap, supaya kasir tidak bisa menebak penjualan orang lain sepotong-sepotong."""
    assert cashier.client.get(f"/transactions/by-number/{number}").status_code == 422


def test_unknown_number_is_not_found(cashier):
    assert cashier.client.get("/transactions/by-number/00000000").status_code == 404


def test_owner_finds_a_sale_of_any_branch(shop):
    shop.login("kasir_lain").open_shift(store_nbr=2)
    sale = shop.sell(store_nbr=2)

    assert shop.login("pemilik").find(sale).status_code == 200


# --- Kiriman ulang ---


def test_resending_the_same_refund_records_it_once(cashier):
    sale = cashier.sell({"PEN-1": 3})
    key = uuid.uuid4().hex

    first = cashier.refund(sale, client_refund_id=key)
    again = cashier.refund(sale, client_refund_id=key)

    assert (first.status_code, again.status_code) == (201, 201), again.text
    assert first.json()["id"] == again.json()["id"]
    assert len(cashier.refunds()) == 1


def test_the_same_key_for_another_refund_is_refused(cashier):
    sale = cashier.sell({"PEN-1": 3})
    key = uuid.uuid4().hex
    assert cashier.refund(sale, client_refund_id=key).status_code == 201

    response = cashier.refund(sale, {"PEN-1": 2}, client_refund_id=key)

    assert (response.status_code, _code(response)) == (409, "REFUND_SUDAH_TERCATAT")
    assert len(cashier.refunds()) == 1


# --- Riwayat ---


def test_refund_tab_lists_what_was_refunded_that_day(cashier):
    """Penjualan kemarin yang di-refund hari ini muncul di tab Refund hari ini, bukan di Semua."""
    old, today = cashier.sell({"PEN-1": 2}), cashier.sell({"PEN-1": 1})
    yesterday = clock.today_wib() - timedelta(days=1)
    cashier.db.get(Transaction, uuid.UUID(old["id"])).date = yesterday
    cashier.db.commit()
    assert cashier.refund(old).status_code == 201
    cashier.count_drawers()

    history = cashier.client.get("/transactions/history").json()
    refunds = cashier.client.get("/transactions/history", params={"tab": "refund"}).json()
    earlier = cashier.client.get("/transactions/history", params={"day": yesterday.isoformat()}).json()

    assert [row["id"] for row in history["items"]] == [today["id"]]
    assert (history["counts"]["all"], history["counts"]["refund"], history["summary"]["refund"]) == (1, 1, 10_000)
    assert [(row["id"], row["refunded_amount"]) for row in refunds["items"]] == [(old["id"], 10_000)]
    assert refunds["total"] == 1
    assert (earlier["counts"]["refund"], earlier["summary"]["refund"]) == (0, 0)
    assert earlier["items"][0]["refunded_amount"] == 10_000


def test_cashier_sees_the_refunds_they_processed(shop):
    shop.login("kasir_a").open_shift()
    sale = shop.sell()
    shop.login("kasir_b").open_shift()
    assert shop.refund(sale).status_code == 201

    mine = shop.client.get("/transactions/history", params={"tab": "refund"}).json()
    assert [row["id"] for row in mine["items"]] == [sale["id"]]
    detail = shop.client.get(f"/transactions/{sale['id']}")
    assert detail.status_code == 200, detail.text
    assert [refund["total_amount"] for refund in detail.json()["refunds"]] == [10_000]

    # Kasir yang menjualnya melihat tandanya di penjualannya sendiri, bukan di tab Refund miliknya.
    shop.count_drawers()
    own = shop.login("kasir_a").client.get("/transactions/history").json()
    assert (own["counts"]["refund"], own["items"][0]["refunded_amount"]) == (0, 10_000)


def test_fully_refunded_sale_says_so(cashier):
    sale = cashier.sell({"PEN-1": 1})
    cashier.refund(sale)

    assert cashier.find(sale).json()["refund_state"] == "done"


# --- Harga modal saat terjual (T3-07) ---


def test_each_line_keeps_the_cost_price_of_that_moment(cashier):
    sale = cashier.sell({"PEN-1": 1, "KERTAS-1": 1})
    cashier.product().cost_price = 9_000
    cashier.db.commit()

    lines = cashier.lines(sale)
    # Harga modal 0 berarti belum diisi, jadi dicatat kosong.
    assert (lines["PEN-1"].unit_cost_at_time, lines["KERTAS-1"].unit_cost_at_time) == (COST, None)
    assert "unit_cost" not in str(sale) and "unit_cost" not in cashier.find(sale).text
