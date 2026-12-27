"""Yang boleh dilihat pengunjung demo: orang dari data contoh saja, tanpa nomor HP (SPEC 4.14, T13-09)."""
from uuid import uuid4

import pytest

from core.rate_limit import limiter
from domains.branches.models import Branch
from domains.finance.models import CashSession
from domains.identity.demo import DEMO_ACCOUNTS, SAMPLE_PEOPLE
from domains.identity.models import User
from domains.identity.router import _issue_access_token
from domains.identity.service import get_pin_hash
from domains.inventory.models import Inventory, Product
from domains.queue.models import QueueOrder
from domains.sales.models import Transaction
from domains.settings import repository as settings_repo
from main import app
from scripts.demo.catalog import STAFF
from tests.factories import add_branch, committing_session

PIN = "7351"
ADMIN_PHONE, VISITOR_PHONE = "081299998888", "081277776666"
SECRETS = ("rahasia", "zulkifli", "wahyu", ADMIN_PHONE[1:], VISITOR_PHONE[1:])


@pytest.fixture
def db_session():
    with committing_session() as session:
        yield session


@pytest.fixture(autouse=True)
def _fresh_rate_limit():
    limiter.reset()
    yield
    limiter.reset()


class Demo:
    """Database demo dengan akun contoh, admin asli (`zulkifli`), dan pegawai undangan (`wahyu`)."""

    def __init__(self, client, db):
        self.client, self.db = client, db

    def headers(self, username):
        user = self.db.query(User).filter_by(username=username).one()
        return {"Authorization": f"Bearer {_issue_access_token(user)['access_token']}"}

    def send(self, username, method, path, body, status):
        response = self.client.request(method, path, json=body, headers=self.headers(username))
        assert response.status_code == status, (path, response.text)
        return response.json() if response.content else None

    def product(self, sku):
        return self.db.query(Product).filter_by(sku=sku).one()

    def sell(self, username, name, phone):
        self.db.expire_all()
        pen = self.product("PEN")
        version = self.db.query(Inventory).filter_by(product_id=pen.id, store_nbr=1).one().version
        return self.send(username, "POST", "/transactions/", {
            "store_nbr": 1, "payment_method": "CASH", "queue": {"customer_name": name, "customer_phone": phone},
            "items": [
                {"product_id": str(pen.id), "quantity": 2, "unit_price_at_time": 5_000,
                 "version_at_transaction": version},
                {"product_id": str(self.product("JILID").id), "quantity": 1, "unit_price_at_time": 15_000,
                 "version_at_transaction": 0, "queued": True},
            ],
        }, 201)


@pytest.fixture
def demo(client, db_session):
    for number in (1, 2):
        add_branch(db_session, number)
    pin_hash = get_pin_hash(PIN)
    for username, full_name, role, store_nbr in STAFF:
        db_session.add(User(username=username, full_name=full_name, role=role, is_active=True, pin_hash=pin_hash,
                            store_nbr=None if store_nbr is None else 1, approval_pin_hash=pin_hash))
    db_session.add_all([
        User(username="zulkifli", full_name="Zulkifli Rahasia", role="admin", pin_hash=pin_hash, is_active=True,
             approval_pin_hash=pin_hash, two_factor_enabled=True, two_factor_secret="JBSWY3DPEHPK3PXP"),
        User(username="wahyu", role="cashier", store_nbr=1, pin_hash=pin_hash, is_active=True),
    ])
    pen = Product(sku="PEN", name="Pena", category="ATK", family="ATK", base_price=5_000, cost_price=2_000)
    db_session.add_all([pen, Product(sku="JILID", name="Jilid", category="Jilid", family="LAYANAN", unit="buku",
                                     base_price=15_000, is_service=True, needs_waiting=True, work_minutes=60)])
    db_session.flush()
    db_session.add_all([Inventory(product_id=pen.id, store_nbr=number, current_stock=50) for number in (1, 2)])
    (settings_repo.find(db_session) or settings_repo.add(db_session)).is_demo = True
    db_session.commit()
    return Demo(client, db_session)


@pytest.fixture
def busy(demo):
    """Admin asli dan pegawai undangan mengerjakan semua yang mencatat namanya."""
    admin, pen = "zulkifli", str(demo.product("PEN").id)
    branch = demo.db.query(Branch).filter_by(store_nbr=1).one()
    demo.send(admin, "PATCH", f"/branches/{branch.id}", {"name": "Cabang Baru"}, 200)
    demo.send(admin, "PUT", "/settings", {
        "store_name": "Toko", "receipt_name": "", "receipt_thanks": "", "receipt_show_cashier": True,
        "receipt_auto_print": False,
    }, 200)
    demo.send(admin, "POST", "/inventory/stock/movement", {
        "product_id": pen, "store_nbr": 1, "movement_type": "IN", "quantity": 5, "reason": "Barang datang",
    }, 201)
    demo.send(admin, "POST", "/inventory/stock/transfer", {
        "product_id": pen, "from_store": 1, "to_store": 2, "quantity": 1, "reason": "Kirim",
    }, 201)
    for person in (admin, "wahyu"):
        shift = demo.send(person, "POST", "/finance/cash-sessions/open", {
            "opening_balance": 100_000, "store_nbr": 1,
        }, 201)
        demo.send(person, "POST", "/finance/cash-sessions/petty-cash", {
            "cash_session_id": shift["id"], "amount": 1_000, "description": "Plastik", "type": "expense",
        }, 201)
        sale = demo.sell(person, "Pelanggan", ADMIN_PHONE)
        order = sale["queue"]["id"]
        demo.send(person, "POST", f"/queue/{order}/status", {"current": "waiting", "status": "working"}, 200)
        detail = demo.send(person, "GET", f"/transactions/{sale['id']}", None, 200)
        item = next(row for row in detail["items"] if row["product_id"] == pen)
        demo.send(person, "POST", f"/transactions/{sale['id']}/refunds", {
            "items": [{"item_id": item["id"], "quantity": 1, "damaged": False}], "reason": "wrong_item",
            "total_amount": 5_000, **({} if person == admin else {"username": "demo_pemilik", "pin": PIN}),
        }, 201)
        demo.send(person, "PUT", f"/finance/cash-sessions/{shift['id']}/count", {
            "actual_closing_balance": 100_000 - 1_000 + 25_000 - 5_000,
        }, 200)
        demo.send(person, "PUT", f"/finance/cash-sessions/{shift['id']}/close", {"note": None}, 200)
        demo.send(admin, "PUT", f"/finance/cash-sessions/{shift['id']}/check", None, 200)
    demo.send("demo_kasir", "POST", "/finance/cash-sessions/open", {"opening_balance": 100_000}, 201)
    demo.sell("demo_kasir", "Pengunjung Lain", VISITOR_PHONE)
    return demo


def _addresses(demo):
    """Semua alamat GET, dengan setiap data nyata yang bisa mengisi `{...}`-nya."""
    db = demo.db
    sales = db.query(Transaction).all()
    values = {
        "transaction_id": [sale.id for sale in sales],
        "number": [sale.id.hex[:8] for sale in sales],
        "code": [sale.receipt_code for sale in sales],
        "session_id": [row.id for row in db.query(CashSession)],
        "branch_id": [row.id for row in db.query(Branch)],
        "product_id": [row.id for row in db.query(Product)],
    }
    today = sales[0].date.isoformat()
    required = {"date_from": today, "date_to": today, "product_id": values["product_id"][0], "from_store": 1}
    for path, operations in app.openapi()["paths"].items():
        if "get" not in operations:
            continue
        params = {
            row["name"]: required[row["name"]] for row in operations["get"].get("parameters", ())
            if row["in"] == "query" and row.get("required")
        }
        name = path.partition("{")[2].partition("}")[0]
        for value in values.get(name, [uuid4()]) if name else [None]:
            yield path, path.replace("{" + name + "}", str(value)), params


def test_the_list_of_sample_people_is_the_sample_data():
    assert SAMPLE_PEOPLE == {username for username, *_ in STAFF}


@pytest.mark.parametrize("username", sorted(DEMO_ACCOUNTS.values()))
def test_a_visitor_never_reads_a_real_name_or_a_phone_number(busy, username):
    headers, opened, leaks = busy.headers(username), set(), []
    for path, url, params in _addresses(busy):
        limiter.reset()
        response = busy.client.get(url, params=params, headers=headers)
        assert response.status_code < 500, (url, response.text)
        if response.status_code == 200:
            opened.add(path)
        text = response.text.lower()
        leaks += [(path, secret) for secret in SECRETS if secret in text]

    assert sorted(set(leaks)) == []
    assert {"/transactions/by-number/{number}", "/transactions/history", "/finance/cash-sessions", "/queue",
            "/settings", "/receipts/{code}", "/notifications"} <= opened
    if username == DEMO_ACCOUNTS["owner"]:
        assert {"/branches/{branch_id}/history", "/inventory/stock/movements",
                "/transactions/{transaction_id}"} <= opened


def test_the_sample_people_keep_their_names(busy):
    headers = busy.headers(DEMO_ACCOUNTS["owner"])
    names = {row["cashier_name"] for row in busy.client.get("/finance/cash-sessions", headers=headers).json()["items"]}
    assert names == {None, "Dimas Pratama"}


def test_the_admin_still_sees_everyone(busy):
    headers = busy.headers("zulkifli")
    names = {row["cashier_name"] for row in busy.client.get("/finance/cash-sessions", headers=headers).json()["items"]}
    assert names == {"Zulkifli Rahasia", "wahyu", "Dimas Pratama"}
    assert busy.client.get("/settings", headers=headers).json()["updated_by_name"] == "Zulkifli Rahasia"


def test_a_store_never_hides_a_name(busy):
    """Akun bernama sama di toko sungguhan bukan akun demo."""
    settings_repo.find(busy.db).is_demo = False
    busy.db.commit()
    busy.db.info.clear()
    headers = busy.headers(DEMO_ACCOUNTS["owner"])
    assert busy.client.get("/settings", headers=headers).json()["updated_by_name"] == "Zulkifli Rahasia"


def test_a_visitors_phone_number_is_not_stored(busy):
    phones = {row.customer_name: row.customer_phone for row in busy.db.query(QueueOrder)}
    assert phones["Pengunjung Lain"] is None
    assert phones["Pelanggan"] is not None


def test_kabari_still_works_in_the_demo_without_a_number(busy):
    board = busy.client.get("/queue", headers=busy.headers("demo_kasir")).json()["items"]
    (order,) = [row for row in board if row["customer_name"] == "Pengunjung Lain"]
    assert order["customer_phone"] is None
    assert order["manual_message"]["text"].startswith("Halo Kak Pengunjung Lain")


# --- Sesi ---


def test_an_old_token_does_not_open_a_new_account_with_the_same_name(demo):
    headers = demo.headers("wahyu")
    assert demo.client.get("/auth/me", headers=headers).status_code == 200
    old = demo.db.query(User).filter_by(username="wahyu").one()
    demo.db.delete(old)
    demo.db.commit()
    demo.db.add(User(username="wahyu", role="owner", pin_hash="x", is_active=True))
    demo.db.commit()

    assert demo.client.get("/auth/me", headers=headers).status_code == 401
    assert demo.client.get("/auth/me", headers=demo.headers("wahyu")).status_code == 200
