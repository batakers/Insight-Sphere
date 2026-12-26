"""Query domain identity yang dipakai `service.py`."""

from __future__ import annotations

from datetime import datetime
from typing import Iterable
from uuid import UUID

from sqlalchemy import func, or_, text
from sqlalchemy.orm import Session, joinedload

from domains.identity.constants import ROLE_ADMIN
from domains.identity.models import LoginActivity, LoginStatus, RevokedSession, User, UserInvite

# Sama dengan panjang kolom `login_activities.username_attempted`; service
# memotong username sepanjang ini saat mencatat.
USERNAME_ATTEMPTED_MAX_LENGTH = 150

# Ruang kunci advisory Postgres milik domain identity (argumen pertama
# pg_advisory_xact_lock(int, int)), supaya tidak bertabrakan dengan kunci lain.
_LOGIN_ATTEMPT_LOCK_SPACE = 7301
_ADMIN_BOOTSTRAP_LOCK_SPACE = 7302


def _advisory_xact_lock(db: Session, space: int, key: str) -> None:
    """Kunci transaksi Postgres untuk `(space, key)`; tanpa efek di database lain.

    Dilepas otomatis saat transaksi sesi di-commit atau di-rollback.
    """
    if db.get_bind().dialect.name != "postgresql":
        return
    db.execute(text("SELECT pg_advisory_xact_lock(:space, hashtext(:key))"), {"space": space, "key": key})


def lock_login_attempts(db: Session, username: str) -> None:
    """Jalankan cek kunci → periksa PIN/kode → catat berurutan per username.

    Tanpa ini, permintaan serentak semuanya lolos cek sebelum ada yang tercatat
    gagal. Dipanggil sebelum `count_login_failures_since`; dilepas saat baris
    riwayat masuk di-commit.
    """
    _advisory_xact_lock(db, _LOGIN_ATTEMPT_LOCK_SPACE, username[:USERNAME_ATTEMPTED_MAX_LENGTH])


def lock_admin_bootstrap(db: Session) -> None:
    """Satu bootstrap admin pertama dalam satu waktu."""
    _advisory_xact_lock(db, _ADMIN_BOOTSTRAP_LOCK_SPACE, "register-admin")


def any_user_exists(db: Session) -> bool:
    """Ada baris di tabel users, termasuk yang nonaktif atau terhapus."""
    return db.query(User.id).limit(1).first() is not None


def count_login_failures_since(
    db: Session,
    username: str,
    since: datetime,
    reasons: Iterable[str],
) -> int:
    """Jumlah percobaan gagal untuk `username` sejak `since` dan sejak baris SUCCESS terakhir.

    Baris SUCCESS adalah masuk yang berhasil atau buka kunci oleh admin/pemilik.
    Dua query agregat lewat indeks `ix_login_activities_username_time`; tidak ada
    baris yang dimuat. Baris dengan `failure_reason` di luar `reasons` (mis.
    percobaan saat terkunci) tidak dihitung dan tidak memengaruhi hasil.
    """
    name = username[:USERNAME_ATTEMPTED_MAX_LENGTH]
    last_success = (
        db.query(func.max(LoginActivity.timestamp))
        .filter(
            LoginActivity.username_attempted == name,
            LoginActivity.status == LoginStatus.SUCCESS,
            LoginActivity.timestamp >= since,
        )
        .scalar()
    )
    after = LoginActivity.timestamp > last_success if last_success is not None else LoginActivity.timestamp >= since
    count = (
        db.query(func.count(LoginActivity.id))
        .filter(
            LoginActivity.username_attempted == name,
            LoginActivity.status == LoginStatus.FAILED,
            LoginActivity.failure_reason.in_(tuple(reasons)),
            after,
        )
        .scalar()
    )
    return int(count or 0)


def usernames_with_login_failures(
    db: Session,
    usernames: Iterable[str],
    since: datetime,
    reasons: Iterable[str],
    minimum: int,
) -> set[str]:
    """Username yang gagal masuk sedikitnya `minimum` kali, dengan aturan `count_login_failures_since`.

    Satu query untuk seluruh daftar pengguna.
    """
    names = {username[:USERNAME_ATTEMPTED_MAX_LENGTH] for username in usernames}
    if not names:
        return set()
    last_success = (
        db.query(
            LoginActivity.username_attempted.label("username"),
            func.max(LoginActivity.timestamp).label("at"),
        )
        .filter(
            LoginActivity.username_attempted.in_(names),
            LoginActivity.status == LoginStatus.SUCCESS,
            LoginActivity.timestamp >= since,
        )
        .group_by(LoginActivity.username_attempted)
        .subquery()
    )
    rows = (
        db.query(LoginActivity.username_attempted)
        .outerjoin(last_success, last_success.c.username == LoginActivity.username_attempted)
        .filter(
            LoginActivity.username_attempted.in_(names),
            LoginActivity.status == LoginStatus.FAILED,
            LoginActivity.failure_reason.in_(tuple(reasons)),
            LoginActivity.timestamp >= since,
            or_(last_success.c.at.is_(None), LoginActivity.timestamp > last_success.c.at),
        )
        .group_by(LoginActivity.username_attempted)
        .having(func.count(LoginActivity.id) >= minimum)
        .all()
    )
    return {username for (username,) in rows}


def last_login_times(db: Session, user_ids: Iterable[UUID]) -> dict[UUID, datetime]:
    """Masuk terakhir yang berhasil per pengguna; yang belum pernah masuk tidak ada di hasil."""
    ids = list(user_ids)
    if not ids:
        return {}
    rows = (
        db.query(LoginActivity.user_id, func.max(LoginActivity.timestamp))
        .filter(LoginActivity.user_id.in_(ids), LoginActivity.status == LoginStatus.SUCCESS)
        .group_by(LoginActivity.user_id)
        .all()
    )
    return {user_id: at for user_id, at in rows}


def list_pending_invites(db: Session, now: datetime, limit: int, *, with_admin: bool) -> list[UserInvite]:
    """Undangan yang belum diterima dan belum kedaluwarsa, terbaru dulu, dengan pengundangnya."""
    query = (
        db.query(UserInvite)
        .options(joinedload(UserInvite.inviter))
        .filter(UserInvite.accepted.is_(False), UserInvite.expires_at > now)
    )
    if not with_admin:
        query = query.filter(UserInvite.role != ROLE_ADMIN)
    return query.order_by(UserInvite.created_at.desc()).limit(limit).all()


def delete_pending_invites_of(db: Session, user_id: UUID) -> None:
    """Undangan yang belum diterima dari pengundang ini. Pemanggil yang commit."""
    db.query(UserInvite).filter(UserInvite.invited_by == user_id, UserInvite.accepted.is_(False)).delete(
        synchronize_session=False
    )


def is_session_revoked(db: Session, session_id: str) -> bool:
    return db.get(RevokedSession, session_id) is not None


def revoke_session(db: Session, session_id: str, expires_at: datetime, now: datetime) -> None:
    """Catat sesi yang diakhiri, dan lupakan yang tokennya sudah kedaluwarsa. Pemanggil yang commit."""
    db.query(RevokedSession).filter(RevokedSession.expires_at < now).delete(synchronize_session=False)
    db.merge(RevokedSession(session_id=session_id, expires_at=expires_at))
