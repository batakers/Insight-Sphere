"""Diskon dengan PIN atasan di PostgreSQL sungguhan: migrasi dan penjualan serentak."""
from __future__ import annotations

import uuid
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

import bcrypt
import pytest
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session, sessionmaker

from domains.identity.models import LoginActivity, User
from domains.inventory.models import Inventory, Product
from domains.sales import service as sales_service
from domains.sales.exceptions import CheckoutError
from domains.sales.models import DiscountApproval, Transaction
from domains.sales.schemas import DiscountApprovalRequest, DiscountedItem, TransactionCreate, TransactionItemCreate
from tests.factories import add_branch, add_open_shift
from tests.conftest_values import LOGIN_FAILURE_LIMIT
from tests.integration.test_alembic_upgrade import (  # noqa: F401  (fixture)
    _alembic,
    _assert_ok,
    _insert,
    fresh_alembic_database,
)

PREVIOUS = "d9e8f7a6b5c4"
STORE_NBR = 941
PIN = "482615"
ATTEMPTS = 6

TRANSACTION_COLUMNS = {"subtotal_amount", "discount_pct", "discount_amount", "discount_approved_by"}
ITEM_COLUMNS = {"discount_pct", "discount_amount", "transaction_discount_amount"}


def _columns(conn, table: str) -> set[str]:
    return {column["name"] for column in inspect(conn).get_columns(table)}


def test_discount_migration_keeps_old_sales_and_can_be_undone(fresh_alembic_database: str) -> None:  # noqa: F811
    _assert_ok(_alembic(fresh_alembic_database, "upgrade", "head"))
    _assert_ok(_alembic(fresh_alembic_database, "downgrade", PREVIOUS))
    engine = create_engine(fresh_alembic_database, pool_pre_ping=True)
    try:
        with engine.begin() as conn:
            assert not TRANSACTION_COLUMNS & _columns(conn, "transactions")
            assert not ITEM_COLUMNS & _columns(conn, "transaction_items")
            assert "discount_approvals" not in inspect(conn).get_table_names()
            _insert(conn, "branches", store_nbr=1, branch_code="MDN-1", name="Cabang", address="-", is_active=True)
            _insert(
                conn, "transactions", store_nbr=1, date="2026-12-01", time="10:00:00",
                total_amount=75_000, payment_method="CASH", tax_rate=0, tax_amount=0,
            )

        _assert_ok(_alembic(fresh_alembic_database, "upgrade", "head"))

        with engine.connect() as conn:
            assert TRANSACTION_COLUMNS <= _columns(conn, "transactions")
            assert ITEM_COLUMNS <= _columns(conn, "transaction_items")
            old_sale = conn.execute(
                text(
                    "SELECT subtotal_amount, discount_pct, discount_amount, total_amount, discount_approved_by "
                    "FROM transactions"
                )
            ).one()
        assert tuple(old_sale) == (75_000, 0, 0, 75_000, None)

        _assert_ok(_alembic(fresh_alembic_database, "downgrade", PREVIOUS))
        with engine.connect() as conn:
            assert conn.execute(text("SELECT total_amount FROM transactions")).scalar_one() == 75_000
            assert not TRANSACTION_COLUMNS & _columns(conn, "transactions")
    finally:
        engine.dispose()


def test_backend_from_before_the_migration_can_still_record_sales(fresh_alembic_database: str) -> None:  # noqa: F811
    """Migrasi dijalankan sebelum deploy, dan rollback deploy tidak mengembalikan skema."""
    _assert_ok(_alembic(fresh_alembic_database, "upgrade", "head"))
    engine = create_engine(fresh_alembic_database, pool_pre_ping=True)
    try:
        with engine.begin() as conn:
            _insert(conn, "branches", store_nbr=1, branch_code="MDN-1", name="Cabang", address="-", is_active=True)
            _insert(
                conn, "transactions", store_nbr=1, date="2026-12-01", time="10:00:00",
                total_amount=75_000, payment_method="CASH", tax_rate=0, tax_amount=0,
            )
            assert conn.execute(text("SELECT subtotal_amount FROM transactions")).scalar_one() == 75_000
    finally:
        engine.dispose()


def _shape(conn, table: str) -> dict:
    """Kolom, indeks, dan FK sebuah tabel, untuk membandingkan migrasi dengan model."""
    inspector = inspect(conn)
    return {
        "columns": {
            column["name"]: (str(column["type"]), column["nullable"]) for column in inspector.get_columns(table)
        },
        "indexes": {(i["name"], tuple(i["column_names"]), bool(i["unique"])) for i in inspector.get_indexes(table)},
        "foreign_keys": {
            (tuple(fk["constrained_columns"]), fk["referred_table"]) for fk in inspector.get_foreign_keys(table)
        },
    }


def test_discount_migration_builds_the_same_tables_as_the_models(
    fresh_alembic_database: str, integration_engine: Engine,  # noqa: F811
) -> None:
    _assert_ok(_alembic(fresh_alembic_database, "upgrade", "head"))
    _assert_ok(_alembic(fresh_alembic_database, "downgrade", PREVIOUS))
    _assert_ok(_alembic(fresh_alembic_database, "upgrade", "head"))
    migrated = create_engine(fresh_alembic_database, pool_pre_ping=True)
    try:
        with migrated.connect() as from_migration, integration_engine.connect() as from_models:
            for table in ("discount_approvals", "transactions", "transaction_items"):
                assert _shape(from_migration, table) == _shape(from_models, table), table
    finally:
        migrated.dispose()


def _seed(session: Session) -> tuple[uuid.UUID, uuid.UUID, str]:
    suffix = uuid.uuid4().hex[:8]
    add_branch(session, STORE_NBR)
    pin_hash = bcrypt.hashpw(PIN.encode(), bcrypt.gensalt(rounds=4)).decode()
    cashier = User(username=f"pg-kasir-{suffix}", role="cashier", store_nbr=STORE_NBR, pin_hash="hashed_pin")
    owner = User(username=f"pg-pemilik-{suffix}", role="owner", pin_hash=pin_hash, approval_pin_hash=pin_hash)
    product = Product(
        sku=f"PG-DSC-{suffix}", name="Buku", family="ATK", category="ATK", unit="pcs",
        base_price=10_000.0, cost_price=1.0,
    )
    session.add_all([cashier, owner, product])
    session.flush()
    session.add(
        Inventory(
            product_id=product.id, store_nbr=STORE_NBR, current_stock=50, min_stock=1, max_stock=100,
            reorder_point=5, version=1,
        )
    )
    session.commit()
    add_open_shift(session, cashier.username, STORE_NBR)
    return cashier.id, product.id, owner.username


def _actor(session: Session, cashier_id: uuid.UUID) -> sales_service.CheckoutActor:
    user = session.get(User, cashier_id)
    return sales_service.CheckoutActor(user_id=user.id, role=user.role, store_nbr=user.store_nbr, user=user)


def _approve(session: Session, cashier_id, product_id, owner_username) -> str:
    request = DiscountApprovalRequest(
        username=owner_username, pin=PIN, items=[DiscountedItem(product_id=product_id, quantity=1, discount_pct=10)]
    )
    return sales_service.request_discount_approval(
        session, request, _actor(session, cashier_id), ip_address=None, user_agent=None
    )["approval_code"]


def _pay_at_the_same_time(
    engine: Engine, cashier_id, product_id, code: str | None, client_txn_ids: list[str]
) -> list:
    """Checkout serentak dengan kode yang sama (None = tanpa diskon). Hasil: id transaksi atau kode error."""
    SessionLocal = sessionmaker(bind=engine, autoflush=False)
    barrier = Barrier(len(client_txn_ids))

    def pay(client_txn_id: str):
        with SessionLocal() as session:
            actor = _actor(session, cashier_id)
            sale = TransactionCreate(
                payment_method="CASH",
                client_txn_id=client_txn_id,
                discount_approval_code=code,
                items=[
                    TransactionItemCreate(
                        product_id=product_id, quantity=1, discount_pct=10 if code else 0,
                        unit_price_at_time=10_000.0, version_at_transaction=1,
                    )
                ],
            )
            barrier.wait(timeout=10)
            try:
                return sales_service.create_single_transaction(session, sale, actor).id
            except CheckoutError as error:
                return error.code

    with ThreadPoolExecutor(max_workers=len(client_txn_ids)) as pool:
        return list(pool.map(pay, client_txn_ids))


def test_one_approval_pays_for_one_sale_even_when_sales_arrive_together(
    pg_session: Session, integration_engine: Engine
) -> None:
    cashier_id, product_id, owner_username = _seed(pg_session)
    code = _approve(pg_session, cashier_id, product_id, owner_username)

    results = _pay_at_the_same_time(
        integration_engine, cashier_id, product_id, code, [f"pg-{uuid.uuid4().hex}" for _ in range(ATTEMPTS)]
    )

    sales = [result for result in results if isinstance(result, uuid.UUID)]
    assert len(sales) == 1, results
    assert results.count("PERSETUJUAN_TIDAK_BERLAKU") == ATTEMPTS - 1, results
    pg_session.rollback()
    recorded = pg_session.query(Transaction).filter(Transaction.cashier_id == cashier_id).one()
    assert (recorded.subtotal_amount, recorded.discount_amount, recorded.total_amount) == (10_000, 1_000, 9_000)
    approval = pg_session.query(DiscountApproval).filter(DiscountApproval.cashier_id == cashier_id).one()
    assert approval.transaction_id == recorded.id


@pytest.mark.parametrize("discounted", [True, False], ids=["approved-discount", "no-discount"])
def test_the_same_sale_sent_twice_at_once_answers_with_one_recorded_sale(
    pg_session: Session, integration_engine: Engine, discounted: bool
) -> None:
    """
    Kiriman ulang serentak tidak boleh dijawab "kode sudah dipakai" atau "stok bentrok":
    kasir akan menganggapnya gagal dan mencatat penjualan kedua.
    """
    cashier_id, product_id, owner_username = _seed(pg_session)
    code = _approve(pg_session, cashier_id, product_id, owner_username) if discounted else None

    results = _pay_at_the_same_time(
        integration_engine, cashier_id, product_id, code, [f"pg-{uuid.uuid4().hex}"] * ATTEMPTS
    )

    assert len(set(results)) == 1, results
    assert isinstance(results[0], uuid.UUID), results
    pg_session.rollback()
    assert pg_session.query(Transaction).filter(Transaction.cashier_id == cashier_id).count() == 1


def test_simultaneous_wrong_pins_stop_at_the_login_limit(pg_session: Session, integration_engine: Engine) -> None:
    """Percobaan serentak dari layar kasir tidak bisa melewati batas PIN salah per username."""
    cashier_id, product_id, owner_username = _seed(pg_session)
    SessionLocal = sessionmaker(bind=integration_engine, autoflush=False)
    attempts = LOGIN_FAILURE_LIMIT + 4
    barrier = Barrier(attempts)

    def guess(_: int) -> str:
        with SessionLocal() as session:
            request = DiscountApprovalRequest(
                username=owner_username, pin="0000",
                items=[DiscountedItem(product_id=product_id, quantity=1, discount_pct=10)],
            )
            actor = _actor(session, cashier_id)
            barrier.wait(timeout=20)
            with pytest.raises(CheckoutError) as rejected:
                sales_service.request_discount_approval(session, request, actor, ip_address=None, user_agent=None)
            return rejected.value.code

    with ThreadPoolExecutor(max_workers=attempts) as pool:
        answers = list(pool.map(guess, range(attempts)))

    assert answers.count("PENYETUJU_DITOLAK") == LOGIN_FAILURE_LIMIT, answers
    assert answers.count("PENYETUJU_TERKUNCI") == attempts - LOGIN_FAILURE_LIMIT, answers
    pg_session.rollback()
    counted = (
        pg_session.query(LoginActivity)
        .filter(
            LoginActivity.username_attempted == owner_username,
            LoginActivity.failure_reason == "supervisor_approval_failed",
        )
        .count()
    )
    assert counted == LOGIN_FAILURE_LIMIT
