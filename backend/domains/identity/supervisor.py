"""
PIN persetujuan atasan di layar kasir (SPEC 4.1): untuk menyetujui diskon dan refund.

PIN ini diketik di perangkat kasir, jadi bukan PIN masuk: yang mencurinya tidak bisa membuka
akun atasannya, dan PIN masuk tidak berlaku di sini.

Batas percobaan gagalnya sama dengan halaman Masuk (`LOGIN_LOCK_TIERS`) tetapi dihitung
terpisah, dan ke akun yang mengetik: seorang kasir tidak bisa menghentikan persetujuan
atasannya di semua cabang, dan orang luar yang salah PIN di halaman Masuk juga tidak.
PIN yang benar bukan "masuk": tidak ada baris SUCCESS.
"""
from __future__ import annotations

from typing import Optional

from sqlalchemy.orm import Session

from domains.identity import service
from domains.identity.constants import (
    ADMIN_OWNER_ROLES,
    APPROVAL_FAILURE_REASONS,
    APPROVAL_GUESS_REASON,
    APPROVER_LOCK_TIERS,
    LOGIN_LOCKED_REASON,
    LOGIN_UNLOCK_REASON,
    ROLE_INVENTORY_MANAGER,
    SUPERVISOR_APPROVAL_FAILED_REASON,
)
from domains.identity.demo import is_demo_account
from domains.identity.models import LoginActivity, LoginStatus, User


class SupervisorPinRejected(Exception):
    """Username tidak ada, belum punya PIN persetujuan, PIN salah, atau akun nonaktif (sengaja tidak dibedakan).

    `guessed`: atasan yang PIN-nya baru saja ditebak sampai akun yang mengetik terkunci.
    """

    def __init__(self, guessed: Optional[User] = None):
        super().__init__()
        self.guessed = guessed


class SupervisorPinLocked(Exception):
    """Akun yang mengetik, atau atasannya, sudah mencapai batas percobaan gagal; `wait` detik lagi terbuka."""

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


def approval_lock_wait(db: Session, username: str, requested_by: str) -> int:
    """Berapa detik lagi `requested_by` bisa memakai PIN atasan `username`; 0 kalau tidak terkunci.

    Tebakan dihitung ke akun yang mengetik, untuk atasan mana pun, dan PIN baru miliknya tidak mengosongkannya.
    Atasannya punya batas sehari untuk tebakan dari banyak akun. Akun demo tidak ikut terkunci,
    karena dipakai bersama dan PIN-nya memang terbuka.
    """
    typist = 0 if is_demo_account(db, requested_by) else service.login_lock_wait(
        db, requested_by, (APPROVAL_GUESS_REASON,), cleared_by=(LOGIN_UNLOCK_REASON,)
    )
    approver = 0 if is_demo_account(db, service.normalize_username(username)) else service.login_lock_wait(
        db, username, APPROVAL_FAILURE_REASONS, tiers=APPROVER_LOCK_TIERS
    )
    return max(typist, approver)


def verify_supervisor_pin(
    db: Session,
    *,
    username: str,
    pin: str,
    requested_by: str,
    ip_address: Optional[str],
    user_agent: Optional[str],
) -> User:
    """
    User aktif dengan `username` dan PIN persetujuan ini. `requested_by` adalah username akun yang masuk di
    layar kasir itu. Percobaan gagal dicatat (dan di-commit) di riwayat masuk; perubahan lain yang sudah ada
    di sesi `db` ikut di-commit.

    Percobaan untuk username yang sama antre lewat kunci advisory Postgres sampai
    pemanggil commit atau rollback, sama seperti /auth/login.
    """
    if is_demo_account(db, requested_by) and not is_demo_account(db, service.normalize_username(username)):
        # Akun demo tidak pernah terkunci, jadi tebakannya bisa mengunci PIN atasan asli di database yang sama.
        service.check_pin_against_dummy(pin)
        raise SupervisorPinRejected()
    # Urutannya tetap, supaya dua orang yang saling meminta persetujuan tidak saling menunggu.
    for name in sorted({service.normalize_username(username), service.normalize_username(requested_by)}):
        service.lock_login_attempts(db, name)
    user = service.get_user_by_username(db, username)

    def record_failure(reason: str) -> None:
        service.record_login_activity(
            db, username_attempted=username, status=LoginStatus.FAILED,
            user_id=user.id if user else None, ip_address=ip_address, user_agent=user_agent,
            failure_reason=reason,
        )

    wait = approval_lock_wait(db, username, requested_by)
    if wait:
        record_failure(LOGIN_LOCKED_REASON)
        raise SupervisorPinLocked(wait)
    approval_hash = user.approval_pin_hash if user else None
    if approval_hash is None:
        service.check_pin_against_dummy(pin)  # waktu jawab sama dengan akun yang punya PIN persetujuan
    if approval_hash is None or not service.verify_pin(pin, approval_hash) or not service.is_user_active(user):
        # Tanpa user_id, supaya tidak tampil di riwayat masuk akun yang mengetik.
        db.add(LoginActivity(
            username_attempted=requested_by, ip_address=ip_address, user_agent=user_agent,
            status=LoginStatus.FAILED, failure_reason=APPROVAL_GUESS_REASON,
        ))
        record_failure(SUPERVISOR_APPROVAL_FAILED_REASON)
        raise SupervisorPinRejected(guessed=user if approval_lock_wait(db, username, requested_by) else None)
    return user
