import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import sys
from unittest.mock import MagicMock
from pathlib import Path
sys.path.append(str(Path(__file__).parent.parent))

from core.database import Base, get_db
from tests.conftest_values import TEST_PIN
from tests.factories import add_branch
from core.rate_limit import limiter
from core.security import get_current_user_payload
from domains.identity import service as identity_service
from main import app

# --- SQLITE COMPATIBILITY OVERRIDE UNTUK POSTGRES JSONB ---
from sqlalchemy.ext.compiler import compiles
from sqlalchemy.dialects.postgresql import JSONB, UUID

@compiles(JSONB, 'sqlite')
def compile_jsonb_sqlite(type_, compiler, **kw):
    return "JSON"


@compiles(UUID, 'sqlite')
def compile_uuid_sqlite(type_, compiler, **kw):
    # Kolom bertipe "UUID" dianggap angka oleh SQLite: id yang isinya mirip bilangan berubah jadi float.
    return "CHAR(32)"
# ----------------------------------------------------------

# Hash PIN yang sebenarnya sengaja lambat; di test cukup yang termurah.
identity_service.PIN_HASH_ROUNDS = 4
TEST_PIN_HASH = identity_service.get_pin_hash(TEST_PIN)

# In-memory SQLite for testing
SQLALCHEMY_DATABASE_URL = "sqlite:///:memory:"

engine = create_engine(
    SQLALCHEMY_DATABASE_URL,
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
# FK ikut diperiksa seperti di Postgres (mis. stok dan transaksi ke branches.store_nbr).
event.listen(engine, "connect", lambda dbapi_connection, _: dbapi_connection.execute("PRAGMA foreign_keys=ON"))
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

@pytest.fixture(autouse=True)
def _no_scheduler(monkeypatch):
    """TestClient menjalankan lifespan. Pekerjaan berkalanya memakai database asli, jadi tidak boleh jalan di test."""
    monkeypatch.setattr("main.AsyncIOScheduler", MagicMock)


@pytest.fixture(scope="session")
def database():
    Base.metadata.create_all(bind=engine)
    yield engine
    Base.metadata.drop_all(bind=engine)

@pytest.fixture(scope="function")
def db_session(database):
    connection = database.connect()
    transaction = connection.begin()
    session = TestingSessionLocal(bind=connection)
    yield session
    session.close()
    transaction.rollback()
    connection.close()

@pytest.fixture(scope="function")
def client(db_session):
    def override_get_db():
        try:
            yield db_session
        finally:
            pass

    app.dependency_overrides[get_db] = override_get_db
    limiter.reset()  # hitungannya disimpan di proses, jadi terbawa dari test lain
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()

@pytest.fixture(scope="function")
def admin_client(client, db_session):
    """Client who is mocked as an admin"""
    
    # We must seed a user into the mock database so `get_current_user` finds them
    from domains.identity.models import User
    admin_user = User(
        username="admin_test",
        email="admin@test.com",
        full_name="Admin Test",
        role="admin",
        pin_hash=TEST_PIN_HASH
    )
    db_session.add(admin_user)
    db_session.commit()
    
    def override_get_current_user_payload():
        return {
            "sub": "admin_test",
            "username": "admin_test",
            "role": "admin",
            "store_nbr": None
        }

    app.dependency_overrides[get_current_user_payload] = override_get_current_user_payload
    yield client
    app.dependency_overrides.pop(get_current_user_payload, None)

@pytest.fixture(scope="function")
def regular_client(client, db_session):
    """Client who is mocked as a regular user for store 1"""
    # We must seed a user into the db
    from domains.identity.models import User
    add_branch(db_session, 1)
    regular_user = User(
        username="user1",
        email="user1@test.com",
        full_name="User Test",
        role="cashier",
        store_nbr=1,
        pin_hash=TEST_PIN_HASH
    )
    db_session.add(regular_user)
    db_session.commit()

    def override_get_current_user_payload():
        return {
            "sub": "user1",
            "username": "user1",
            "role": "user",
            "store_nbr": 1
        }

    app.dependency_overrides[get_current_user_payload] = override_get_current_user_payload
    yield client
    app.dependency_overrides.pop(get_current_user_payload, None)


@pytest.fixture(scope="function")
def login_as(client, db_session):
    """Login sebagai user dengan role dan store_nbr tertentu (payload JWT di-override).

    Pakai role asli dari `domains.identity.constants` (mis. "cashier"), bukan "user"
    seperti `regular_client`.
    """
    from domains.identity.models import User

    def _login(role, store_nbr=None):
        username = f"{role}_{store_nbr}_reader"
        if store_nbr is not None:
            add_branch(db_session, store_nbr)
        db_session.add(
            User(
                username=username,
                email=f"{username}@test.com",
                full_name=f"{role} reader",
                role=role,
                store_nbr=store_nbr,
                pin_hash=TEST_PIN_HASH,
            )
        )
        db_session.commit()
        app.dependency_overrides[get_current_user_payload] = lambda: {
            "sub": username,
            "username": username,
            "role": role,
            "store_nbr": store_nbr,
        }
        return client

    yield _login
    app.dependency_overrides.pop(get_current_user_payload, None)
