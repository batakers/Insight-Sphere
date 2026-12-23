"""Alembic smoke test for a fresh PostgreSQL database, plus data migrations.

Migrasi data diuji dengan pola: `upgrade head` → `downgrade` ke revisi sebelum
migrasi itu (bentuk skema lama) → isi data lama lewat SQL → `upgrade head`.
Upgrade dari database kosong tidak cukup, karena revisi awal membuat skema
langsung dari model terbaru.
"""

from __future__ import annotations

import os
import subprocess
import sys
import uuid
from pathlib import Path
from typing import Iterator

import pytest
import sqlalchemy
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.engine import Connection, Engine
from sqlalchemy.exc import IntegrityError


BACKEND_ROOT = Path(__file__).resolve().parents[2]
ADMIN_DB_URL = os.environ.get(
    "INTEGRATION_DATABASE_URL",
    "postgresql+psycopg2://postgres:root@localhost:5433/postgres",
)
TEST_DB_NAME = os.environ.get(
    "INTEGRATION_ALEMBIC_DATABASE_NAME",
    "insightsphere_test_alembic",
)
# Discounts with supervisor approval, on top of R9 `d9e8f7a6b5c4` (session version,
# TOTP step, lower(email)) and PR #23's login index revision `b8c9d0e1f2a3`.
# Then T2-01: source and stock left on every stock movement.
HEAD_REVISION = "b7c8d9e0f1a2"
PRE_DROP_OLD_COLUMNS_REVISION = "e4f5a6b7c8d9"
LOGIN_INDEX_REVISION = "b8c9d0e1f2a3"
PRE_LOGIN_INDEX_REVISION = "a7b8c9d0e1f2"
PRE_BRANCH_IDENTITY_REVISION = "e5f6a7b8c9d0"
BRANCH_IDENTITY_REVISION = "f6a7b8c9d0e1"


def _replace_database(url: str, db_name: str) -> str:
    parsed = sqlalchemy.engine.url.make_url(url)
    # NB: str(URL) masks the password as "***" in SQLAlchemy 1.4+, which would
    # break the alembic subprocess auth. render_as_string keeps the real password.
    return parsed.set(database=db_name).render_as_string(hide_password=False)


def _admin_engine() -> Engine:
    return create_engine(ADMIN_DB_URL, isolation_level="AUTOCOMMIT", pool_pre_ping=True)


@pytest.fixture()
def fresh_alembic_database() -> Iterator[str]:
    try:
        admin = _admin_engine()
        with admin.connect() as conn:
            conn.execute(text("SELECT 1"))
    except Exception as exc:
        pytest.skip(f"Postgres tidak reachable di {ADMIN_DB_URL}: {exc}")

    with admin.connect() as conn:
        conn.execute(
            text(
                "SELECT pg_terminate_backend(pid) FROM pg_stat_activity "
                "WHERE datname = :db AND pid <> pg_backend_pid()"
            ),
            {"db": TEST_DB_NAME},
        )
        conn.execute(text(f'DROP DATABASE IF EXISTS "{TEST_DB_NAME}"'))
        conn.execute(text(f'CREATE DATABASE "{TEST_DB_NAME}"'))

    test_url = _replace_database(ADMIN_DB_URL, TEST_DB_NAME)
    try:
        yield test_url
    finally:
        with admin.connect() as conn:
            conn.execute(
                text(
                    "SELECT pg_terminate_backend(pid) FROM pg_stat_activity "
                    "WHERE datname = :db AND pid <> pg_backend_pid()"
                ),
                {"db": TEST_DB_NAME},
            )
            conn.execute(text(f'DROP DATABASE IF EXISTS "{TEST_DB_NAME}"'))
        admin.dispose()


def _alembic(database_url: str, *args: str) -> subprocess.CompletedProcess:
    env = os.environ.copy()
    env.update(
        {
            "APP_ENV": "development",
            "DATABASE_URL": database_url,
            "SECRET_KEY": "pytest-secret-key-with-enough-length-for-staging-checks",
            "REDIS_URL": "redis://localhost:6379/0",
            "FRONTEND_URL": "http://localhost:3000",
        }
    )
    return subprocess.run(
        [sys.executable, "-m", "alembic", *args],
        cwd=BACKEND_ROOT,
        env=env,
        text=True,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        stdin=subprocess.DEVNULL,
        timeout=180,
    )


def _assert_ok(result: subprocess.CompletedProcess) -> None:
    assert result.returncode == 0, result.stdout + result.stderr


def test_alembic_upgrade_head_succeeds_on_fresh_postgres(fresh_alembic_database: str) -> None:
    result = _alembic(fresh_alembic_database, "upgrade", "head")

    _assert_ok(result)

    engine = create_engine(fresh_alembic_database, pool_pre_ping=True)
    try:
        with engine.connect() as conn:
            version = conn.execute(text("SELECT version_num FROM alembic_version")).scalar_one()
            branches_exists = conn.execute(text("SELECT to_regclass('public.branches')")).scalar_one()
            users_exists = conn.execute(text("SELECT to_regclass('public.users')")).scalar_one()
            mirror_exists = conn.execute(text("SELECT to_regclass('public.mirror_sessions')")).scalar_one()
    finally:
        engine.dispose()

    assert version == HEAD_REVISION
    assert branches_exists == "branches"
    assert users_exists == "users"
    assert mirror_exists == "mirror_sessions"


def _legacy_database(database_url: str, revision: str = PRE_BRANCH_IDENTITY_REVISION) -> Engine:
    """Database dengan skema pada `revision` (default: sebelum PR 2a, satu identitas cabang)."""
    _assert_ok(_alembic(database_url, "upgrade", "head"))
    _assert_ok(_alembic(database_url, "downgrade", revision))
    return create_engine(database_url, pool_pre_ping=True)


def _insert(conn: Connection, table: str, **values) -> uuid.UUID:
    row_id = values.pop("id", None) or uuid.uuid4()
    columns = ", ".join(["id", "created_at", "updated_at", *values])
    params = ", ".join([":id", "now()", "now()", *(f":{key}" for key in values)])
    conn.execute(text(f"INSERT INTO {table} ({columns}) VALUES ({params})"), {"id": row_id, **values})
    return row_id


def _store(conn: Connection, store_nbr: int) -> uuid.UUID:
    return _insert(conn, "stores", store_nbr=store_nbr, city="Kota", state="Provinsi", type="A", cluster=1)


def _product(conn: Connection, sku: str) -> uuid.UUID:
    return _insert(
        conn, "products", sku=sku, name=sku, family="GROCERY I", category="Sembako",
        unit="pcs", base_price=1000.0, cost_price=500.0, is_active=True,
    )


def _inventory(conn: Connection, product_id: uuid.UUID, store_nbr: int) -> uuid.UUID:
    return _insert(
        conn, "inventory", product_id=product_id, store_nbr=store_nbr, current_stock=5,
        min_stock=1, max_stock=10, reorder_point=2, version=1,
    )


def _user(conn: Connection, username: str, store_nbr: int | None) -> uuid.UUID:
    return _insert(
        conn, "users", username=username, pin_hash="x", role="cashier" if store_nbr else "admin",
        full_name=username, store_nbr=store_nbr, is_active=True, two_factor_enabled=False,
    )


def _transaction(conn: Connection, branch_id: uuid.UUID) -> uuid.UUID:
    return _insert(
        conn, "transactions", branch_id=branch_id, date="2026-12-01", time="10:00:00",
        total_amount=1000.0, payment_method="CASH", tax_rate=0, tax_amount=0,
    )


def _cash_session(conn: Connection, cashier_id: uuid.UUID, store_id: str) -> uuid.UUID:
    return _insert(
        conn, "cash_sessions", cashier_id=cashier_id, store_id=store_id, start_time="2026-12-01T08:00:00+07:00",
        opening_balance=100_000.0, status="open",
    )


def _foreign_key_targets(conn: Connection, table: str, column: str) -> set[str]:
    return {
        fk["referred_table"]
        for fk in inspect(conn).get_foreign_keys(table)
        if fk["constrained_columns"] == [column]
    }


def test_branch_identity_migration_backfills_existing_data(fresh_alembic_database: str) -> None:
    engine = _legacy_database(fresh_alembic_database)
    try:
        with engine.begin() as conn:
            store_ids = {nbr: _store(conn, nbr) for nbr in (1, 2, 5, 7)}
            _insert(conn, "branches", store_nbr=2, branch_code="AUTO-5", name="Cabang Utama",
                    address="Jl. Utama", is_active=True)
            product_id = _product(conn, "MIG-1")
            _inventory(conn, product_id, 1)
            _inventory(conn, product_id, 5)
            admin_id = _user(conn, "admin_mig", None)
            cashier_id = _user(conn, "kasir_mig", 9)
            _user(conn, "kasir_nol", 0)
            _user(conn, "kasir_minus", -3)
            _insert(conn, "report_exports", requested_by=admin_id, export_type="SALES", export_format="CSV",
                    period="month", store_nbr=77, row_count=0, filename="laporan.csv")
            _insert(conn, "user_invites", email="baru@test.com", token="tok-mig", role="cashier",
                    store_nbr=3, invited_by=admin_id, accepted=False, expires_at="2027-01-01T00:00:00+00:00")
            transaction_id = _transaction(conn, store_ids[1])
            pseudo_session = _cash_session(conn, cashier_id, "00000000-0000-0000-0000-000000000005")
            store_session = _cash_session(conn, cashier_id, str(store_ids[2]))
            unknown_session = _cash_session(conn, cashier_id, str(uuid.uuid4()))

        _assert_ok(_alembic(fresh_alembic_database, "upgrade", BRANCH_IDENTITY_REVISION))

        with engine.connect() as conn:
            branches = {
                row.store_nbr: row
                for row in conn.execute(
                    text("SELECT store_nbr, branch_code, name, ml_store_nbr, is_active FROM branches")
                )
            }
            # 0, -3 (user) dan 77 (filter export) bukan cabang; 3 (undangan) dan 9 (user) dibuat nonaktif.
            assert set(branches) == {1, 2, 3, 5, 9}
            assert {nbr: row.is_active for nbr, row in branches.items()} == {
                1: True, 2: True, 3: False, 5: True, 9: False,
            }
            assert (branches[2].name, branches[2].branch_code) == ("Cabang Utama", "AUTO-5")
            assert branches[1].name == "Cabang 1"
            assert len({row.branch_code for row in branches.values()}) == 5
            assert {nbr: row.ml_store_nbr for nbr, row in branches.items()} == {1: 1, 2: 2, 3: None, 5: 5, 9: None}

            transaction_store = conn.execute(
                text("SELECT store_nbr FROM transactions WHERE id = :id"), {"id": transaction_id}
            ).scalar_one()
            assert transaction_store == 1
            nullable = conn.execute(
                text(
                    "SELECT is_nullable FROM information_schema.columns "
                    "WHERE table_name = 'transactions' AND column_name = 'store_nbr'"
                )
            ).scalar_one()
            assert nullable == "NO"

            session_stores = dict(conn.execute(text("SELECT id, store_nbr FROM cash_sessions")).all())
            assert session_stores == {pseudo_session: 5, store_session: 2, unknown_session: None}

            assert _foreign_key_targets(conn, "inventory", "store_nbr") == {"branches"}
            assert _foreign_key_targets(conn, "transactions", "store_nbr") == {"branches"}
            assert _foreign_key_targets(conn, "cash_sessions", "store_nbr") == {"branches"}
            assert _foreign_key_targets(conn, "branches", "ml_store_nbr") == {"stores"}

        with engine.begin() as conn:
            _insert(conn, "branches", store_nbr=101, branch_code="NEW-101", name="Cabang Baru",
                    address="Jl. Baru", is_active=True)
            _inventory(conn, product_id, 101)

        with pytest.raises(IntegrityError):
            with engine.begin() as conn:
                _inventory(conn, product_id, 404)
    finally:
        engine.dispose()


def test_branch_identity_migration_stops_on_unmapped_transactions(fresh_alembic_database: str) -> None:
    engine = _legacy_database(fresh_alembic_database)
    try:
        with engine.begin() as conn:
            _store(conn, 1)
            _transaction(conn, uuid.uuid4())

        result = _alembic(fresh_alembic_database, "upgrade", BRANCH_IDENTITY_REVISION)

        assert result.returncode != 0
        assert "transactions.branch_id" in result.stdout + result.stderr
        with engine.connect() as conn:
            version = conn.execute(text("SELECT version_num FROM alembic_version")).scalar_one()
            transaction_columns = {col["name"] for col in inspect(conn).get_columns("transactions")}
            branch_columns = {col["name"] for col in inspect(conn).get_columns("branches")}
        assert version == PRE_BRANCH_IDENTITY_REVISION
        assert "store_nbr" not in transaction_columns
        assert "ml_store_nbr" not in branch_columns
    finally:
        engine.dispose()


def _audit_event(conn: Connection, store_nbr: int | None) -> uuid.UUID:
    return _insert(conn, "audit_events", store_nbr=store_nbr, event_type="TEST", timestamp="2026-12-01T08:00:00+00:00")


def test_branch_foreign_keys_migration_backfills_and_constrains(fresh_alembic_database: str) -> None:
    engine = _legacy_database(fresh_alembic_database, BRANCH_IDENTITY_REVISION)
    try:
        with engine.begin() as conn:
            store_1 = _store(conn, 1)
            _store(conn, 6)
            _insert(conn, "branches", store_nbr=1, branch_code="MDN-1", name="Cabang Medan",
                    address="Jl. Medan", is_active=True, ml_store_nbr=1)
            admin_id = _user(conn, "admin_2b", None)
            zero_id = _user(conn, "kasir_nol_2b", 0)
            kasir8_id = _user(conn, "kasir_delapan", 8)
            _insert(conn, "user_invites", email="undang@test.com", token="tok-2b", role="cashier",
                    store_nbr=4, invited_by=admin_id, accepted=False, expires_at="2027-01-01T00:00:00+00:00")
            export_unknown = _insert(conn, "report_exports", requested_by=admin_id, export_type="SALES",
                                     export_format="CSV", period="month", store_nbr=77, row_count=0,
                                     filename="a.csv")
            export_known = _insert(conn, "report_exports", requested_by=admin_id, export_type="SALES",
                                   export_format="CSV", period="month", store_nbr=1, row_count=0,
                                   filename="b.csv")
            _audit_event(conn, 6)
            _audit_event(conn, 1)
            pseudo_session = _cash_session(conn, kasir8_id, "00000000-0000-0000-0000-000000000001")
            cashier_session = _cash_session(conn, kasir8_id, str(uuid.uuid4()))
            _insert(conn, "transactions", branch_id=store_1, store_nbr=1, date="2026-12-01", time="10:00:00",
                    total_amount=1000.0, payment_method="CASH", tax_rate=0, tax_amount=0)

        _assert_ok(_alembic(fresh_alembic_database, "upgrade", "head"))

        with engine.connect() as conn:
            branches = dict(conn.execute(text("SELECT store_nbr, is_active FROM branches")).all())
            # 8: sesi kas (aktif); 4: undangan, 6: audit (nonaktif untuk ditinjau)
            assert branches == {1: True, 4: False, 6: False, 8: True}

            users = dict(conn.execute(text("SELECT id, store_nbr FROM users")).all())
            assert users == {admin_id: None, zero_id: None, kasir8_id: 8}

            exports = dict(conn.execute(text("SELECT id, store_nbr FROM report_exports")).all())
            assert exports == {export_unknown: None, export_known: 1}

            sessions = dict(conn.execute(text("SELECT id, store_nbr FROM cash_sessions")).all())
            assert sessions == {pseudo_session: 1, cashier_session: 8}

            nullability = dict(
                conn.execute(
                    text(
                        "SELECT table_name || '.' || column_name, is_nullable FROM information_schema.columns "
                        "WHERE (table_name, column_name) IN "
                        "(('cash_sessions', 'store_nbr'), ('cash_sessions', 'store_id'), "
                        "('transactions', 'store_nbr'), ('transactions', 'branch_id'))"
                    )
                ).all()
            )
            # Kolom lama sudah dihapus di revisi terakhir (T5-03).
            assert nullability == {"cash_sessions.store_nbr": "NO", "transactions.store_nbr": "NO"}

            for table in ("users", "user_invites", "report_exports", "audit_events"):
                assert _foreign_key_targets(conn, table, "store_nbr") == {"branches"}, table

        with pytest.raises(IntegrityError):
            with engine.begin() as conn:
                _user(conn, "kasir_tanpa_cabang", 404)
    finally:
        engine.dispose()


def test_branch_foreign_keys_migration_stops_on_unmapped_cash_sessions(fresh_alembic_database: str) -> None:
    engine = _legacy_database(fresh_alembic_database, BRANCH_IDENTITY_REVISION)
    try:
        with engine.begin() as conn:
            admin_id = _user(conn, "admin_tanpa_toko", None)
            _cash_session(conn, admin_id, str(uuid.uuid4()))

        result = _alembic(fresh_alembic_database, "upgrade", "head")

        assert result.returncode != 0
        assert "cash_sessions" in result.stdout + result.stderr
        with engine.connect() as conn:
            version = conn.execute(text("SELECT version_num FROM alembic_version")).scalar_one()
        assert version == BRANCH_IDENTITY_REVISION
    finally:
        engine.dispose()



def test_branch_foreign_keys_downgrade_stops_when_sales_have_no_stores_row(fresh_alembic_database: str) -> None:
    _assert_ok(_alembic(fresh_alembic_database, "upgrade", "head"))
    engine = create_engine(fresh_alembic_database, pool_pre_ping=True)
    try:
        with engine.begin() as conn:
            _insert(conn, "branches", store_nbr=101, branch_code="NEW-101", name="Cabang Baru",
                    address="Jl. Baru", is_active=True)
            _insert(conn, "transactions", store_nbr=101, date="2026-12-01", time="10:00:00",
                    total_amount=1000.0, payment_method="CASH", tax_rate=0, tax_amount=0)

        result = _alembic(fresh_alembic_database, "downgrade", BRANCH_IDENTITY_REVISION)

        assert result.returncode != 0
        assert "transactions" in result.stdout + result.stderr
        with engine.connect() as conn:
            version = conn.execute(text("SELECT version_num FROM alembic_version")).scalar_one()
        # The branch FK downgrade stopped, so the schema never went below it. The
        # login index revision runs in an autocommit block, which commits the steps
        # above it (R9's d9e8f7a6b5c4), so the version left is that revision.
        assert version == LOGIN_INDEX_REVISION
    finally:
        engine.dispose()


def _login_index_columns(engine: Engine) -> list[str] | None:
    with engine.connect() as conn:
        for index in inspect(conn).get_indexes("login_activities"):
            if index["name"] == "ix_login_activities_username_time":
                return index["column_names"]
    return None


def test_login_activity_username_index_upgrades_and_downgrades(fresh_alembic_database: str) -> None:
    _assert_ok(_alembic(fresh_alembic_database, "upgrade", "head"))
    engine = create_engine(fresh_alembic_database, pool_pre_ping=True)
    try:
        assert _login_index_columns(engine) == ["username_attempted", "timestamp"]

        _assert_ok(_alembic(fresh_alembic_database, "downgrade", PRE_LOGIN_INDEX_REVISION))
        assert _login_index_columns(engine) is None

        _assert_ok(_alembic(fresh_alembic_database, "upgrade", "head"))
        assert _login_index_columns(engine) == ["username_attempted", "timestamp"]

        # Idempotent: indeks yang sudah ada (mis. dibuat manual) tidak menggagalkan upgrade.
        _assert_ok(_alembic(fresh_alembic_database, "downgrade", PRE_LOGIN_INDEX_REVISION))
        with engine.begin() as conn:
            conn.execute(
                text(
                    "CREATE INDEX ix_login_activities_username_time "
                    "ON login_activities (username_attempted, timestamp)"
                )
            )
        _assert_ok(_alembic(fresh_alembic_database, "upgrade", "head"))
        assert _login_index_columns(engine) == ["username_attempted", "timestamp"]

        # Build CONCURRENTLY yang gagal meninggalkan indeks INVALID bernama sama;
        # upgrade berikutnya membuangnya dan membangun ulang, bukan melewatinya.
        _assert_ok(_alembic(fresh_alembic_database, "downgrade", PRE_LOGIN_INDEX_REVISION))
        with engine.begin() as conn:
            conn.execute(
                text(
                    "CREATE INDEX ix_login_activities_username_time "
                    "ON login_activities (username_attempted, timestamp)"
                )
            )
            conn.execute(
                text(
                    "UPDATE pg_index SET indisvalid = false "
                    "WHERE indexrelid = 'ix_login_activities_username_time'::regclass"
                )
            )
        _assert_ok(_alembic(fresh_alembic_database, "upgrade", "head"))
        with engine.connect() as conn:
            valid = conn.execute(
                text(
                    "SELECT indisvalid FROM pg_index "
                    "WHERE indexrelid = 'ix_login_activities_username_time'::regclass"
                )
            ).scalar_one()
        assert valid is True
    finally:
        engine.dispose()


def _old_branch_columns(engine: Engine) -> dict[str, bool]:
    with engine.connect() as conn:
        return {
            f"{table}.{column}": column in {col["name"] for col in inspect(conn).get_columns(table)}
            for table, column in (("transactions", "branch_id"), ("cash_sessions", "store_id"))
        }


def test_old_branch_columns_are_dropped_and_come_back_on_downgrade(fresh_alembic_database: str) -> None:
    _assert_ok(_alembic(fresh_alembic_database, "upgrade", "head"))
    engine = create_engine(fresh_alembic_database, pool_pre_ping=True)
    gone = {"transactions.branch_id": False, "cash_sessions.store_id": False}
    try:
        assert _old_branch_columns(engine) == gone
        with engine.begin() as conn:
            store_id = _store(conn, 1)
            _insert(conn, "branches", store_nbr=1, branch_code="MDN-1", name="Medan", address="-", is_active=True)
            sale = _insert(conn, "transactions", store_nbr=1, date="2026-12-01", time="10:00:00",
                           total_amount=1000.0, payment_method="CASH", tax_rate=0, tax_amount=0)

        _assert_ok(_alembic(fresh_alembic_database, "downgrade", PRE_DROP_OLD_COLUMNS_REVISION))
        assert _old_branch_columns(engine) == {"transactions.branch_id": True, "cash_sessions.store_id": True}
        with engine.connect() as conn:
            row = conn.execute(text("SELECT store_nbr, branch_id FROM transactions WHERE id = :id"), {"id": sale}).one()
        assert tuple(row) == (1, store_id)

        _assert_ok(_alembic(fresh_alembic_database, "upgrade", "head"))
        assert _old_branch_columns(engine) == gone
        with engine.connect() as conn:
            stores = conn.execute(text("SELECT id, store_nbr FROM transactions")).all()
        assert stores == [(sale, 1)]
    finally:
        engine.dispose()
