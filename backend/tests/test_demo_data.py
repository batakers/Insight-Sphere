"""Data contoh demo (SPEC 4.14): isinya harus cocok satu sama lain, dan hanya jalan di database demo."""
from collections import defaultdict
from datetime import datetime, timedelta

import pytest

from core import clock
from core.database import Base
from domains.branches.models import Branch
from domains.dataset.models import Store
from domains.finance import service as finance_service
from domains.finance.models import CashSession
from domains.identity.constants import ROLE_ADMIN
from domains.identity.demo import DEMO_ACCOUNTS, DEMO_PIN
from domains.identity.models import RevokedSession, User
from domains.identity.service import verify_pin
from domains.inventory import repository as inv_repo
from domains.inventory.models import Inventory, Product, StockMovement
from domains.promos import service as promo_service
from domains.queue.models import OPEN, QueueOrder
from domains.restock import service as restock_service
from domains.sales.models import Refund, Transaction
from domains.settings import repository as settings_repo
from scripts.demo import reset
from scripts.demo.history import DemoHistory
from tests.factories import committing_session

pytestmark = pytest.mark.filterwarnings("ignore")
THURSDAY = datetime(2026, 12, 24, 3, 0, tzinfo=clock.WIB)


def _freeze(monkeypatch, now):
    monkeypatch.setattr(clock, "now_wib", lambda: now)


def _admin(db):
    db.add(User(username="pemilik_toko", full_name="Admin", role=ROLE_ADMIN, pin_hash="x"))
    db.commit()


@pytest.fixture(scope="module")
def demo():
    """Satu database demo yang sudah terisi, dipakai bersama oleh test yang hanya membaca."""
    with pytest.MonkeyPatch.context() as patch:
        _freeze(patch, THURSDAY)
        with committing_session() as db:
            _admin(db)
            reset.mark_demo(db)
            reset.reset_demo(db)
            yield db


def test_branches_use_the_favorita_stores_once_those_are_loaded(monkeypatch):
    _freeze(monkeypatch, THURSDAY)
    with committing_session() as db:
        _admin(db)
        reset.mark_demo(db)
        reset.reset_demo(db)
        assert {nbr for (nbr,) in db.query(Branch.ml_store_nbr)} == {None}

        db.add_all(Store(store_nbr=n, city="Quito", state="Pichincha", type="D", cluster=13) for n in (1, 2, 3, 4))
        db.commit()
        reset.reset_demo(db)
        assert {tuple(row) for row in db.query(Branch.store_nbr, Branch.ml_store_nbr)} == {(1, 1), (2, 2), (3, 3)}


def test_refuses_a_database_that_is_not_marked():
    with committing_session() as db:
        db.add(Branch(store_nbr=1, branch_code="ASLI", name="Cabang asli", address="-"))
        db.commit()

        with pytest.raises(reset.DemoDataError):
            reset.reset_demo(db)
        with pytest.raises(reset.DemoDataError):
            reset.mark_demo(db)

        assert db.query(Branch.name).all() == [("Cabang asli",)]
        assert settings_repo.is_demo(db) is False


def test_three_accounts_and_the_admin_survives(demo):
    users = {user.username: user for user in demo.query(User).all()}
    assert users["pemilik_toko"].role == ROLE_ADMIN
    for role, username in DEMO_ACCOUNTS.items():
        assert users[username].role == role
        assert verify_pin(DEMO_PIN, users[username].pin_hash)
    staff = [user for name, user in users.items() if name not in {*DEMO_ACCOUNTS.values(), "pemilik_toko"}]
    assert staff and not any(verify_pin(DEMO_PIN, pin_hash) for pin_hash in {user.pin_hash for user in staff})
    assert not any(user.role == ROLE_ADMIN for user in staff)


def test_every_sale_adds_up(demo):
    sales = demo.query(Transaction).all()
    assert len(sales) > 1_500
    for sale in sales:
        assert sale.total_amount == sum(item.subtotal for item in sale.items) > 0
        assert sale.promo_amount == sum(item.promo_amount for item in sale.items)
        assert (sale.discount_amount > 0) == (sale.discount_approved_by is not None)
        assert (sale.payment_method == "CASH") == (sale.cash_received is not None)
        assert sale.cash_received is None or sale.cash_received >= sale.total_amount
    assert any(sale.promo_amount for sale in sales) and any(sale.discount_amount for sale in sales)
    assert demo.query(Refund).count() > 5


def test_stock_matches_its_movements(demo):
    movements = defaultdict(list)
    for row in demo.query(StockMovement).order_by(StockMovement.created_at).all():
        movements[row.inventory_id].append(row)
    for stock in demo.query(Inventory).all():
        left = 0
        for row in movements[stock.id]:
            left += row.quantity
            assert row.stock_after == left >= 0
        assert stock.current_stock == left


def test_some_stock_needs_attention_in_every_branch(demo):
    for store_nbr in (1, 2, 3):
        counts = inv_repo.stock_summary_counts(demo, store_nbr)
        assert counts.out_of_stock >= 1 and counts.critical >= 1
        assert counts.total - counts.out_of_stock - counts.critical > 20


@pytest.mark.parametrize("day", range(7))
def test_stock_needs_attention_on_every_weekday(day):
    rows = DemoHistory(THURSDAY.date() + timedelta(days=day)).build()["inventory"]
    for store_nbr in (1, 2, 3):
        stocks = [row for row in rows if row["store_nbr"] == store_nbr]
        assert any(row["current_stock"] == 0 for row in stocks)
        assert sum(0 < row["current_stock"] <= row["min_stock"] for row in stocks) >= 2


def test_closed_shifts_match_the_money(demo):
    sessions = demo.query(CashSession).all()
    money = finance_service._money_in_shift(demo, sessions)
    closed = [row for row in sessions if row.status == "closed"]
    assert len(closed) == 60 * 3
    for row in closed:
        assert row.expected_closing_balance == finance_service._expected(row, money[row.id])
        assert row.difference == row.actual_closing_balance - row.expected_closing_balance
        assert bool(row.difference) == bool(row.difference_note)
    assert any(row.difference for row in closed) and any(row.checked_at is None for row in closed)

    # Kasir demo belum membuka shift, jadi pengunjung bisa mencobanya dari awal.
    demo_cashier = demo.query(User).filter_by(username=DEMO_ACCOUNTS["cashier"]).one()
    assert not [row for row in sessions if row.status == "open" and row.cashier_id == demo_cashier.id]


def test_dates_follow_the_day_it_runs(demo):
    today = THURSDAY.date()
    days = {row.date for row in demo.query(Transaction.date).distinct()}
    assert max(days) == today and min(days) == today - timedelta(days=60)

    board = demo.query(QueueOrder).filter(QueueOrder.status.in_(OPEN)).all()
    assert {order.day for order in board} == {today}
    assert {order.store_nbr for order in board} == {1, 2, 3}
    assert not any(order.customer_phone for order in demo.query(QueueOrder).all())

    promos = promo_service.list_promos(demo)
    assert {promo.status for promo in promos.items} == {"running", "scheduled", "finished"}


def test_restock_advice_has_something_to_say_in_every_branch(demo):
    advice = restock_service.list_advice(demo, None)["items"]
    urgent = [row for row in advice if row["days_left"] is not None and row["days_left"] <= 7]
    assert {row["store_nbr"] for row in urgent} == {1, 2, 3}
    assert 10 < len(advice) < 100
    assert any(row["pack_size"] and row["quantity"] > row["needed"] for row in advice)


def test_running_it_again_starts_over(monkeypatch):
    _freeze(monkeypatch, THURSDAY)
    with committing_session() as db:
        _admin(db)
        reset.mark_demo(db)
        reset.reset_demo(db)
        ids = {row.id for row in db.query(Product.id)}
        db.add(Branch(store_nbr=9, branch_code="COBA", name="Buatan pengunjung", address="-"))
        db.add(User(username="tamu", role="cashier", store_nbr=9, pin_hash="x"))
        db.add(RevokedSession(session_id="sesi-admin", expires_at=THURSDAY + timedelta(days=7)))
        db.commit()

        _freeze(monkeypatch, THURSDAY + timedelta(days=1))
        reset.reset_demo(db)

        assert {row.store_nbr for row in db.query(Branch.store_nbr)} == {1, 2, 3}
        assert db.query(User).filter_by(username="tamu").count() == 0
        # Akun admin tetap ada, jadi sesinya yang sudah keluar harus tetap keluar.
        assert db.query(RevokedSession).count() == 1
        assert {row.id for row in db.query(Product.id)} == ids
        assert max(row.date for row in db.query(Transaction.date).distinct()) == THURSDAY.date() + timedelta(days=1)


def test_every_table_is_either_kept_or_emptied():
    names = set(Base.metadata.tables)
    assert reset.KEPT_TABLES < names
    # Tabel baru ikut dikosongkan dengan sendirinya; yang disimpan hanya data latih AI dan sesi yang sudah keluar.
    assert reset.KEPT_TABLES == {
        "stores", "holiday_events", "oil_prices", "sales_transactions", "ml_feature_store", "ai_model_metrics",
        "ai_batch_runs", "feature_flags", "revoked_sessions",
    }
