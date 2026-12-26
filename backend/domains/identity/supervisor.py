"""
PIN persetujuan atasan di layar kasir (SPEC 4.1): untuk menyetujui diskon dan refund.

PIN ini diketik di perangkat kasir, jadi bukan PIN masuk: yang mencurinya tidak bisa membuka
akun atasannya, dan PIN masuk tidak berlaku di sini.

Batas percobaan gagalnya sama dengan halaman Masuk (`LOGIN_LOCK_TIERS`) tetapi dihitung
terpisah, jadi orang luar yang salah PIN di halaman Masuk tidak menghentikan persetujuan,
dan salah PIN di sini tidak mengunci atasan dari akunnya. PIN yang benar bukan "masuk":
tidak ada baris SUCCESS.
"""
from __future__ import annotations

from typing import Optional

from sqlalchemy.orm import Session

from domains.identity import service
from domains.identity.constants import (
    ADMIN_OWNER_ROLES,
    APPROVAL_FAILURE_REASONS,
    LOGIN_LOCKED_REASON,
    ROLE_INVENTORY_MANAGER,
    SUPERVISOR_APPROVAL_FAILED_REASON,
)
from domains.identity.demo import is_demo_account
from domains.identity.models import LoginStatus, User


class SupervisorPinRejected(Exception):
    """Username tidak ada, belum punya PIN persetujuan, PIN salah, atau akun nonaktif (sengaja tidak dibedakan)."""


class SupervisorPinLocked(Exception):
    """Username ini sudah mencapai batas percobaan gagal; `wait` detik lagi terbuka."""

    def __init__(self, wait: int):
        super().__init__(wait)
        self.wait = wait


def can_approve_at(user: Optional[User], store_nbr: int) -> bool:
    """
    Admin dan pemilik di semua cabang; manajer stok hanya cabangnya sendiri. Peran dan
    cabang dibaca dari tabel users, bukan dari token, jadi perubahan peran langsung berlaku.
    """
    if user is None or not service.is_user_active(user):
        return False
    if user.role in ADMIN_OWNER_ROLES:
        return True
    return user.role == ROLE_INVENTORY_MANAGER and user.store_nbr == store_nbr


def verify_supervisor_pin(
    db: Session,
    *,
    username: str,
    pin: str,
    ip_address: Optional[str],
    user_agent: Optional[str],
) -> User:
    """
    User aktif dengan `username` dan PIN persetujuan ini. Percobaan gagal dicatat (dan di-commit) di
    riwayat masuk; perubahan lain yang sudah ada di sesi `db` ikut di-commit.

    Percobaan untuk username yang sama antre lewat kunci advisory Postgres sampai
    pemanggil commit atau rollback, sama seperti /auth/login.
    """
    service.lock_login_attempts(db, username)
    user = service.get_user_by_username(db, username)

    def record_failure(reason: str) -> None:
        service.record_login_activity(
            db, username_attempted=username, status=LoginStatus.FAILED,
            user_id=user.id if user else None, ip_address=ip_address, user_agent=user_agent,
            failure_reason=reason,
        )

    wait = service.login_lock_wait(db, username, APPROVAL_FAILURE_REASONS)
    # PIN akun demo memang terbuka, jadi kuncinya hanya mengganggu pengunjung lain.
    if wait and not (user and is_demo_account(db, user.username)):
        record_failure(LOGIN_LOCKED_REASON)
        raise SupervisorPinLocked(wait)
    approval_hash = user.approval_pin_hash if user else None
    if approval_hash is None:
        service.check_pin_against_dummy(pin)  # waktu jawab sama dengan akun yang punya PIN persetujuan
    if approval_hash is None or not service.verify_pin(pin, approval_hash) or not service.is_user_active(user):
        record_failure(SUPERVISOR_APPROVAL_FAILED_REASON)
        raise SupervisorPinRejected()
    return user
