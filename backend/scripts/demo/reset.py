"""Kosongkan database demo dan isi lagi dengan data contoh (SPEC 4.14)."""
import importlib
import secrets
from pathlib import Path

from sqlalchemy import insert, text
from sqlalchemy.orm import Session

from core import clock
from core.database import Base
from domains.branches.models import Branch
from domains.dataset.models import Store
from domains.identity.constants import ROLE_ADMIN
from domains.identity.demo import DEMO_ACCOUNTS, DEMO_PIN
from domains.identity.models import User
from domains.identity.service import get_pin_hash
from domains.inventory.models import Product
from domains.sales.models import Transaction
from domains.settings import repository as settings_repo
from domains.settings.models import StoreSettings
from scripts.demo.catalog import RECEIPT_THANKS, STORE_NAME
from scripts.demo.history import DemoHistory

BATCH = 1_000
# Data latih dan angka model AI, ditambah sesi yang sudah keluar: akun admin tetap ada, jadi sesi
# lamanya tidak boleh hidup lagi. Tabel lain dikosongkan, termasuk tabel yang baru ditambahkan nanti.
KEPT_TABLES = {
    "stores", "holiday_events", "oil_prices", "sales_transactions", "ml_feature_store", "ai_model_metrics",
    "ai_batch_runs", "feature_flags", "revoked_sessions",
}

# Semua tabel harus dikenal, supaya tidak ada yang terlewat saat dikosongkan.
for _models in (Path(__file__).resolve().parents[2] / "domains").glob("*/models.py"):
    importlib.import_module(f"domains.{_models.parent.name}.models")


class DemoDataError(Exception):
    """Kesalahan yang dilaporkan tanpa traceback."""


def mark_demo(db: Session) -> None:
    """Tandai database ini sebagai demo. Hanya boleh untuk database yang belum dipakai toko."""
    used = (
        db.query(Branch.id).first() or db.query(Product.id).first() or db.query(Transaction.id).first()
        or db.query(User.id).filter(User.role != ROLE_ADMIN).first()
    )
    if used:
        raise DemoDataError("Database ini sudah berisi data toko, jadi tidak bisa dijadikan demo.")
    settings = settings_repo.find(db) or settings_repo.add(db)
    settings.is_demo = True
    db.commit()


def _emptied_tables() -> list:
    return [table for table in reversed(Base.metadata.sorted_tables) if table.name not in KEPT_TABLES]


def _lock(db: Session) -> None:
    """Pengunjung menunggu sebentar, daripada melihat data setengah jadi."""
    if db.get_bind().dialect.name == "postgresql":
        db.execute(text("SET LOCAL lock_timeout = '30s'"))
        names = ", ".join(f'"{table.name}"' for table in _emptied_tables())
        db.execute(text(f"LOCK TABLE {names} IN ACCESS EXCLUSIVE MODE"))


def _empty(db: Session) -> None:
    """Hapus semua kecuali admin dan `KEPT_TABLES`."""
    for table in _emptied_tables():
        if table is StoreSettings.__table__:
            db.execute(table.update().values(
                store_name=STORE_NAME, receipt_name="", receipt_thanks=RECEIPT_THANKS, receipt_show_cashier=True,
                receipt_auto_print=False, updated_by=None,
            ))
        elif table is User.__table__:
            db.execute(table.delete().where(table.c.role != ROLE_ADMIN))
            db.execute(table.update().values(store_nbr=None))
        else:
            db.execute(table.delete())


def reset_demo(db: Session) -> dict[str, int]:
    """Kembalikan data contoh, dengan tanggal yang mengikuti hari ini. Jawabannya jumlah baris per tabel."""
    if not settings_repo.is_demo(db):
        raise DemoDataError("Database ini tidak ditandai sebagai demo, jadi tidak ada yang diubah.")
    rows = DemoHistory(clock.today_wib()).build()
    open_pin, closed_pin = get_pin_hash(DEMO_PIN), get_pin_hash(secrets.token_hex(16))
    for user in rows["users"]:
        is_open = user["username"] in DEMO_ACCOUNTS.values()
        user["pin_hash"] = open_pin if is_open else closed_pin
        user["approval_pin_hash"] = open_pin if is_open else None
    # Perkiraan AI demo memakai toko Favorita bernomor sama, kalau datanya sudah dimuat.
    favorita = {store_nbr for (store_nbr,) in db.query(Store.store_nbr)}
    for branch in rows["branches"]:
        branch["ml_store_nbr"] = branch["store_nbr"] if branch["store_nbr"] in favorita else None
    try:
        _lock(db)
        _empty(db)
        for table in Base.metadata.sorted_tables:
            table_rows = rows.get(table.name, [])
            for start in range(0, len(table_rows), BATCH):
                db.execute(insert(table), table_rows[start:start + BATCH])
        db.commit()
    except Exception:
        db.rollback()
        raise
    return {name: len(table_rows) for name, table_rows in rows.items()}
