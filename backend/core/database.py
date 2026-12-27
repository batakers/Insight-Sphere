from fastapi import Depends
from sqlalchemy import create_engine, event
from sqlalchemy.orm import declarative_base, sessionmaker

from core.config import settings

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
