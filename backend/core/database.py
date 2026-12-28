import logging

from fastapi import Depends
from psycopg2.errors import LockNotAvailable
from sqlalchemy import create_engine, event, text
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session, declarative_base, sessionmaker

from core.config import settings
from core.log_filter import RecordWithoutRows

SQLALCHEMY_DATABASE_URL = settings.DATABASE_URL

engine = create_engine(
    SQLALCHEMY_DATABASE_URL,
    # Health-check sebelum pakai connection dari pool. Hindari error
    # "server closed the connection unexpectedly" saat Postgres restart
    # atau idle terlalu lama. Trade-off: 1 SELECT 1 ekstra per checkout.
    pool_pre_ping=True,
    # Auto-rotate connection setiap 30 menit untuk menghindari kasus
    # firewall/router memutus TCP secara silent.
    pool_recycle=1800,
    # Kalau semua koneksi terpakai, permintaan gagal setelah 10 detik, bukan menumpuk 30 detik.
    pool_timeout=10,
    # Pesan error database tidak membawa nilainya (email, hash PIN) ke log.
    hide_parameters=True,
)
logging.setLogRecordFactory(RecordWithoutRows)  # pesan dari PostgreSQL sendiri
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

Base = declarative_base()

# Untuk permintaan web. Skrip, pekerjaan berkala, dan batch AI memakai SessionLocal, tanpa batas waktu.
RequestSession = sessionmaker(autocommit=False, autoflush=False, bind=engine)
QUERY_SECONDS = 30


@event.listens_for(RequestSession, "after_begin")
def _limit_query_time(session, transaction, connection) -> None:
    """Satu query yang lambat tidak menahan koneksinya terus. SET LOCAL, karena pooler Neon berbagi koneksi."""
    if connection.dialect.name == "postgresql":
        connection.exec_driver_sql(f"SET LOCAL statement_timeout = '{QUERY_SECONDS}s'")


def advisory_xact_lock(db: Session, space: int, key: str, wait_seconds: int = 0) -> bool:
    """Kunci transaksi Postgres untuk `(space, key)`; tanpa efek di database lain.

    Dilepas otomatis saat transaksi sesi di-commit atau di-rollback. `space` membedakan
    pemakainya: 7301 dan 7302 milik identity, 7401 dan 7402 milik antrian. `wait_seconds`: paling
    lama menunggu, lalu transaksinya dibatalkan dan jawabannya False. 0 berarti menunggu terus.
    """
    if db.get_bind().dialect.name != "postgresql":
        return True
    try:
        db.execute(text(f"SET LOCAL lock_timeout = '{int(wait_seconds)}s'"))
        db.execute(text("SELECT pg_advisory_xact_lock(:space, hashtext(:key))"), {"space": space, "key": key})
        db.execute(text("SET LOCAL lock_timeout = 0"))
    except OperationalError as error:
        if not isinstance(error.orig, LockNotAvailable):
            raise
        db.rollback()
        return False
    return True


def get_db():
    db = RequestSession()
    try:
        yield db
    finally:
        db.close()


# Pool punya 15 koneksi. Sisanya untuk pekerjaan berkala, Mode Cermin, dan /health.
MAX_REQUEST_SESSIONS = 12
# Dipakai semua endpoint, dan harus objek yang sama supaya batasnya dihitung bersama. Koneksinya kembali
# sebelum jawaban dikirim, jadi pembaca yang lambat tidak menahannya. Permintaan yang menunggu giliran tidak
# memakai thread; kalau memakai, yang sudah punya koneksi tidak kebagian thread untuk selesai.
DB_SESSION = Depends(get_db, scope="function", max_concurrency=MAX_REQUEST_SESSIONS)
