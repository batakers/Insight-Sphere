"""Query domain identity yang dipakai `service.py`."""

from __future__ import annotations

from datetime import datetime
from typing import Iterable, Optional
from uuid import UUID

from sqlalchemy import func, or_, text
from sqlalchemy.orm import Session, joinedload

from domains.identity.constants import LOGIN_CLEARING_REASONS, ROLE_ADMIN
from domains.identity.models import LoginActivity, LoginStatus, PasswordReset, RevokedSession, User, UserInvite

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
    gagal. Dipanggil sebelum `login_failure_times`; dilepas saat baris
    riwayat masuk di-commit.
    """
    _advisory_xact_lock(db, _LOGIN_ATTEMPT_LOCK_SPACE, username[:USERNAME_ATTEMPTED_MAX_LENGTH])


def lock_admin_bootstrap(db: Session) -> None:
    """Satu bootstrap admin pertama dalam satu waktu."""
    _advisory_xact_lock(db, _ADMIN_BOOTSTRAP_LOCK_SPACE, "register-admin")


def any_user_exists(db: Session) -> bool:
    """Ada baris di tabel users, termasuk yang nonaktif atau terhapus."""
    return db.query(User.id).limit(1).first() is not None


def _counted_failures(
    db: Session,
    usernames: Iterable[str],
    reasons: Iterable[str],
    since: datetime,
    cleared_by: Iterable[str] = LOGIN_CLEARING_REASONS,
):
    """Percobaan gagal sejak `since`, setelah kunci terakhir dibuka atau PIN terakhir diganti.

    Baris dengan `failure_reason` di luar `reasons` (mis. percobaan saat terkunci)
    tidak dihitung. Memakai indeks `ix_login_activities_username_time`.
    """
    names = {username[:USERNAME_ATTEMPTED_MAX_LENGTH] for username in usernames}
    cleared = (
        db.query(
            LoginActivity.username_attempted.label("username"),
            func.max(LoginActivity.timestamp).label("at"),
        )
        .filter(
            LoginActivity.username_attempted.in_(names),
            LoginActivity.status == LoginStatus.SUCCESS,
            LoginActivity.failure_reason.in_(tuple(cleared_by)),
            LoginActivity.timestamp >= since,
        )
        .group_by(LoginActivity.username_attempted)
        .subquery()
    )
    return (
        db.query(LoginActivity.username_attempted, LoginActivity.device_id, LoginActivity.timestamp)
        .outerjoin(cleared, cleared.c.username == LoginActivity.username_attempted)
        .filter(
            LoginActivity.username_attempted.in_(names),
            LoginActivity.status == LoginStatus.FAILED,
            LoginActivity.failure_reason.in_(tuple(reasons)),
            LoginActivity.timestamp >= since,
            or_(cleared.c.at.is_(None), LoginActivity.timestamp > cleared.c.at),
        )
        .order_by(LoginActivity.timestamp.desc())
    )


def login_failure_times(
    db: Session,
    username: str,
    reasons: Iterable[str],
    device_id: Optional[str],
    since: datetime,
    limit: int,
    cleared_by: Iterable[str] = LOGIN_CLEARING_REASONS,
) -> list[datetime]:
    """Waktu `limit` percobaan gagal terakhir, terbaru dulu. `device_id` None = semua perangkat yang tidak dikenal."""
    same_device = LoginActivity.device_id == device_id if device_id else LoginActivity.device_id.is_(None)
    rows = _counted_failures(db, [username], reasons, since, cleared_by).filter(same_device).limit(limit).all()
    return [at for _, _, at in rows]


def login_failures_of(
    db: Session,
    usernames: Iterable[str],
    reasons: Iterable[str],
    since: datetime,
    cleared_by: Iterable[str] = LOGIN_CLEARING_REASONS,
) -> list[tuple[str, Optional[str], datetime]]:
    """(username, perangkat, waktu) untuk seluruh daftar pengguna sekaligus, terbaru dulu."""
    return [tuple(row) for row in _counted_failures(db, usernames, reasons, since, cleared_by).all()]


def delete_failures_before(db: Session, reasons: Iterable[str], before: datetime) -> int:
    """Hapus percobaan gagal dengan alasan ini sebelum `before`; berapa yang dihapus. Pemanggil yang commit."""
    return (
        db.query(LoginActivity)
        .filter(
            LoginActivity.status == LoginStatus.FAILED,
            LoginActivity.failure_reason.in_(tuple(reasons)),
            LoginActivity.timestamp < before,
        )
        .delete(synchronize_session=False)
    )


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


def lock_user(db: Session, user_id: UUID) -> None:
    """Satu permintaan Lupa PIN untuk satu akun dalam satu waktu."""
    db.query(User.id).filter(User.id == user_id).with_for_update().first()


def reset_link_times(db: Session, user_id: UUID, since: datetime) -> list[datetime]:
    """Kapan tautan reset PIN akun ini dibuat, terbaru dulu."""
    rows = (
        db.query(PasswordReset.created_at)
        .filter(PasswordReset.user_id == user_id, PasswordReset.created_at >= since)
        .order_by(PasswordReset.created_at.desc())
        .all()
    )
    return [at for (at,) in rows]
