"""Pembuat data test bersama."""
from contextlib import contextmanager
from datetime import timedelta

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from core.base_model import get_utc_now
from core.database import Base
from domains.branches.models import Branch
from domains.dataset.models import Store
from domains.identity import repository as identity_repository


def add_branch(db_session, store_nbr: int, **overrides) -> Branch:
    """Cabang operasional untuk `store_nbr` (dipakai ulang kalau sudah ada).

    Stok, transaksi, sesi kas, user, undangan, export, dan audit merujuk
    `branches.store_nbr` (FK), jadi test yang membuat baris itu butuh cabangnya.
    `ml_store_nbr` diisi `store_nbr` kalau baris `stores`-nya ada.
    """
    db_session.flush()  # baris stores yang dirujuk ml_store_nbr harus tersimpan lebih dulu
    existing = db_session.query(Branch).filter(Branch.store_nbr == store_nbr).first()
    if existing:
        return existing
    has_store = db_session.query(Store.id).filter(Store.store_nbr == store_nbr).first() is not None
    values = {
        "store_nbr": store_nbr,
        "branch_code": f"TEST-{store_nbr}",
        "name": f"Cabang {store_nbr}",
        "address": "-",
        "ml_store_nbr": store_nbr if has_store else None,
    }
    values.update(overrides)
    branch = Branch(**values)
    db_session.add(branch)
    db_session.flush()
    return branch


def add_sale_today(db_session, store_nbr: int, amount: float, product=None, quantity: int = 1):
    """Transaksi hari ini (WIB) di cabang `store_nbr`."""
    from core import clock
    from domains.sales.models import Transaction, TransactionItem

    now = clock.now_wib()
    transaction = Transaction(
        store_nbr=store_nbr,
        date=now.date(),
        time=now.time(),
        total_amount=amount,
        payment_method="CASH",
    )
    db_session.add(transaction)
    db_session.flush()
    if product is not None:
        db_session.add(
            TransactionItem(
                transaction_id=transaction.id,
                product_id=product.id,
                quantity=quantity,
                unit_price_at_time=amount / quantity,
                subtotal=amount,
            )
        )
        db_session.flush()
    return transaction


def add_open_shift(db_session, username: str, store_nbr: int, opening_balance: float = 0):
    """
    Shift terbuka milik `username` di cabang `store_nbr`: penjualan ditolak tanpa shift
    (SPEC 4.3). Kalau orangnya sudah punya shift, shift itu dipindah ke cabang ini.
    """
    from domains.finance.models import CashSession
    from domains.identity.models import User

    user_id = db_session.query(User.id).filter(User.username == username).scalar()
    shift = db_session.query(CashSession).filter_by(cashier_id=user_id, status="open").first()
    if shift is None:
        shift = CashSession(cashier_id=user_id, opening_balance=opening_balance)
        db_session.add(shift)
    shift.store_nbr = store_nbr
    db_session.commit()
    return shift


@contextmanager
def committing_session():
    """
    Database SQLite sendiri dengan commit dan rollback sungguhan, untuk alur yang memanggil
    rollback. Fixture `db_session` di conftest dibungkus satu transaksi luar, jadi rollback
    di sana ikut menghapus data awal test.
    """
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(bind=engine)
    try:
        with sessionmaker(autocommit=False, autoflush=False, bind=engine)() as session:
            yield session
    finally:
        engine.dispose()


def counted_failures(db_session, username: str, reasons) -> int:
    """Percobaan gagal yang dihitung untuk satu kelompok (`SIGN_IN_FAILURE_REASONS` dan lainnya)."""
    since = get_utc_now() - timedelta(days=1)
    return len(identity_repository.login_failures_of(db_session, [username], reasons, since))
