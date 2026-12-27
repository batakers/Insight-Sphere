"""
Nama orang di jawaban server. Pengunjung demo hanya melihat nama dari data contoh; admin asli dan
pegawai undangan di database yang sama tampil tanpa nama (SPEC 4.14).

Setiap jawaban yang menyebut orang memakai modul ini, bukan `user.full_name or user.username`.
"""
from typing import Optional

from sqlalchemy import case, func
from sqlalchemy.orm import Session, object_session

from domains.identity.demo import DEMO_ACCOUNTS, SAMPLE_PEOPLE, is_demo_account
from domains.identity.models import User
from domains.settings import repository as settings_repo


def viewer_is_demo(db: Optional[Session]) -> bool:
    """Yang meminta adalah akun demo. `viewer` diisi `get_current_user_payload`."""
    if db is None or db.info.get("viewer") not in DEMO_ACCOUNTS.values():
        return False
    if "is_demo" not in db.info:  # satu kali per permintaan, bukan per nama
        db.info["is_demo"] = settings_repo.is_demo(db)
    return db.info["is_demo"]


def _full(user: User) -> str:
    return user.full_name or user.username


def shown_name(user: Optional[User]) -> Optional[str]:
    """Nama untuk yang meminta, atau None kalau orangnya tidak ada atau tidak boleh dilihatnya."""
    if user is None or (user.username not in SAMPLE_PEOPLE and viewer_is_demo(object_session(user))):
        return None
    return _full(user)


def printed_name(user: Optional[User]) -> Optional[str]:
    """Nama petugas di struk untuk pembeli. Username tidak ikut, karena itu yang diketik saat masuk."""
    name = (user.full_name or "").strip() if shown_name(user) else ""
    return name if name and name.lower() != user.username.lower() else None


def shown_name_column(db: Session):
    """`shown_name` untuk query yang membaca `User` langsung."""
    name = func.coalesce(User.full_name, User.username)
    return case((User.username.in_(SAMPLE_PEOPLE), name)) if viewer_is_demo(db) else name


def name_for(db: Session, reader: User, user: User) -> Optional[str]:
    """Nama untuk teks yang dibaca `reader` nanti, misalnya pemberitahuan."""
    return None if user.username not in SAMPLE_PEOPLE and is_demo_account(db, reader.username) else _full(user)


def is_outsider(db: Session, user: User) -> bool:
    """Orang di luar data contoh, di database demo. Untuk halaman yang dibuka tanpa masuk."""
    return user.username not in SAMPLE_PEOPLE and settings_repo.is_demo(db)
