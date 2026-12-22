"""Pergerakan stok di PostgreSQL sungguhan: migrasi, kunci baris, dan batas hari WIB."""
from __future__ import annotations

import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from threading import Barrier

from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import Session, sessionmaker

from core import clock
from domains.inventory import service as inv_service
from domains.inventory.exceptions import NotEnoughStockError
from domains.inventory.models import Inventory, StockMovement
from domains.inventory.schemas import StockMovementCreate
from domains.sales import service as sales_service
from domains.sales.exceptions import CheckoutError
from domains.sales.schemas import TransactionCreate, TransactionItemCreate
from tests.integration.test_alembic_upgrade import (  # noqa: F401  (fixture)
    _alembic,
    _assert_ok,
    _insert,
    _inventory,
    _product,
    fresh_alembic_database,
)
from tests.integration.test_stock_guard_postgres import _seed_cashier, _seed_inventory

PREVIOUS = "e1a2b3c4d5f6"
NEW_COLUMNS = {"stock_after", "source"}
DAY_INDEX = "ix_stock_movements_created_at"


def _columns(conn) -> set[str]:
    return {column["name"] for column in inspect(conn).get_columns("stock_movements")}


def _indexes(conn) -> set[str]:
    return {index["name"] for index in inspect(conn).get_indexes("stock_movements")}


def test_migration_keeps_old_records_and_can_be_undone(fresh_alembic_database: str) -> None:  # noqa: F811
    _assert_ok(_alembic(fresh_alembic_database, "upgrade", "head"))
    _assert_ok(_alembic(fresh_alembic_database, "downgrade", PREVIOUS))
    engine = create_engine(fresh_alembic_database, pool_pre_ping=True)
    try:
        with engine.begin() as conn:
            assert not NEW_COLUMNS & _columns(conn)
            assert DAY_INDEX not in _indexes(conn)
            _insert(conn, "branches", store_nbr=1, branch_code="MDN-1", name="Cabang", address="-", is_active=True)
            stock = _inventory(conn, _product(conn, "OLD-MOVE"), 1)
            _insert(conn, "stock_movements", inventory_id=stock, movement_type="IN", quantity=5, reason="Lama")

        _assert_ok(_alembic(fresh_alembic_database, "upgrade", "head"))
        with engine.connect() as conn:
            assert DAY_INDEX in _indexes(conn)
            row = conn.execute(text("SELECT quantity, stock_after, source FROM stock_movements")).one()
        assert tuple(row) == (5, None, "staff")

        _assert_ok(_alembic(fresh_alembic_database, "downgrade", PREVIOUS))
        with engine.connect() as conn:
            assert conn.execute(text("SELECT quantity FROM stock_movements")).scalar_one() == 5
            assert not NEW_COLUMNS & _columns(conn)
    finally:
        engine.dispose()


def _record(product_id: str, store_nbr: int, movement_type: str, quantity: int, client_id=None) -> StockMovementCreate:
    return StockMovementCreate(
        product_id=product_id,
        store_nbr=store_nbr,
        movement_type=movement_type,
        quantity=quantity,
        reason="Uji serentak",
        client_id=client_id,
    )


def _run_together(pg_session: Session, jobs: list) -> list:
    """Jalankan tiap `job(session)` di koneksi sendiri pada saat yang sama; hasil atau error-nya."""
    factory = sessionmaker(bind=pg_session.get_bind(), autoflush=False)
    barrier = Barrier(len(jobs))

    def run(job):
        with factory() as session:
            session.execute(text("SET LOCAL lock_timeout = '10s'"))
            barrier.wait()
            try:
                return job(session)
            except Exception as error:
                session.rollback()
                return error

    with ThreadPoolExecutor(len(jobs)) as pool:
        return list(pool.map(run, jobs))


def _stock_row(session: Session, product_id: str) -> Inventory:
    session.rollback()
    return session.query(Inventory).filter(Inventory.product_id == uuid.UUID(product_id)).one()


def _movements(session: Session, inventory_id) -> list[StockMovement]:
    return session.query(StockMovement).filter(StockMovement.inventory_id == inventory_id).all()


def test_records_at_the_same_moment_all_count_and_never_go_below_zero(pg_session: Session) -> None:
    product_id, store_nbr = _seed_inventory(pg_session, stock=10)
    user_id = _seed_cashier(pg_session, store_nbr).user_id
    record = _record(product_id, store_nbr, "OUT", 3)

    results = _run_together(
        pg_session, [lambda db: inv_service.record_stock_movement(db, record, user_id).stock_after] * 5
    )

    assert sorted(r for r in results if isinstance(r, int)) == [1, 4, 7]
    assert [type(r) for r in results if not isinstance(r, int)] == [NotEnoughStockError] * 2
    row = _stock_row(pg_session, product_id)
    assert (row.current_stock, row.version) == (1, 4)
    assert sorted(m.stock_after for m in _movements(pg_session, row.id)) == [1, 4, 7]


def test_the_same_record_sent_twice_at_once_counts_once(pg_session: Session) -> None:
    product_id, store_nbr = _seed_inventory(pg_session, stock=10)
    user_id = _seed_cashier(pg_session, store_nbr).user_id
    record = _record(product_id, store_nbr, "IN", 5, client_id=uuid.uuid4())

    results = _run_together(pg_session, [lambda db: inv_service.record_stock_movement(db, record, user_id).id] * 4)

    assert results == [record.client_id] * 4
    row = _stock_row(pg_session, product_id)
    assert (row.current_stock, len(_movements(pg_session, row.id))) == (15, 1)


def test_sale_and_record_at_the_same_moment_keep_stock_and_records_equal(pg_session: Session) -> None:
    product_id, store_nbr = _seed_inventory(pg_session, stock=10)
    cashier = _seed_cashier(pg_session, store_nbr)
    record = _record(product_id, store_nbr, "WASTE", 4)
    sale = TransactionCreate(
        store_nbr=store_nbr,
        payment_method="CASH",
        items=[
            TransactionItemCreate(
                product_id=uuid.UUID(product_id), quantity=2, unit_price_at_time=10_000.0, version_at_transaction=1
            )
        ],
    )

    _, sold = _run_together(
        pg_session,
        [
            lambda db: inv_service.record_stock_movement(db, record, cashier.user_id).stock_after,
            lambda db: sales_service.create_single_transaction(db, sale, cashier).id,
        ],
    )

    row = _stock_row(pg_session, product_id)
    movements = _movements(pg_session, row.id)
    assert row.current_stock == 10 + sum(m.quantity for m in movements)
    # Kalau catatan stok menang, keranjang kasir memakai versi lama dan ditolak tanpa catatan.
    assert len(movements) == (1 if isinstance(sold, CheckoutError) else 2)


def test_day_filter_uses_wib(pg_session: Session) -> None:
    product_id, store_nbr = _seed_inventory(pg_session, stock=10)
    row = _stock_row(pg_session, product_id)
    midnight = datetime(2026, 12, 18, tzinfo=clock.WIB)
    for label, moment in {
        "kemarin": midnight - timedelta(seconds=1),
        "awal": midnight,
        "akhir": midnight + timedelta(days=1, seconds=-1),
        "besok": midnight + timedelta(days=1),
    }.items():
        pg_session.add(
            StockMovement(
                inventory_id=row.id, movement_type="IN", quantity=1, reason=label,
                created_at=moment.astimezone(timezone.utc),
            )
        )
    pg_session.commit()

    result = inv_service.list_stock_movements(pg_session, day=date(2026, 12, 18), store_nbr=store_nbr)

    assert [item.reason for item in result["items"]] == ["akhir", "awal"]
    assert result["total"] == 2
