from datetime import datetime, timedelta, timezone
from functools import lru_cache
from html import escape
from math import ceil
from typing import Iterable, Optional, List
from uuid import UUID as UUIDType
import base64
import io
import json
import logging
import secrets

import jwt
import pyotp
import qrcode
import bcrypt
from sqlalchemy import func, or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from fastapi import HTTPException, status

from domains.identity.models import (
    User, LoginActivity, LoginStatus, UserInvite, PasswordReset,
)
from domains.identity.schemas import (
    InviteEmailStatus, PinResetLink, SelfProfileUpdate, UserCreate, UserResponse, UserUpdate,
)
from domains.identity.constants import (
    ADMIN_OWNER_ROLES,
    APPROVAL_FAILURE_REASONS,
    APPROVAL_GUESS_REASON,
    AWAITING_CODE_REASON,
    CONFIRM_FAILURE_REASONS,
    FAILED_LOGIN_RETENTION,
    FORGOTTEN_LOGIN_REASONS,
    LOGIN_CLEARING_REASONS,
    LOGIN_LOCK_TIERS,
    LOGIN_UNLOCK_REASON,
    PIN_CHANGED_REASON,
    PIN_RESET_INTERVAL,
    PIN_RESET_SLOW_INTERVAL,
    PIN_RESETS_PER_DAY,
    ROLE_ADMIN,
    ROLE_OWNER,
    SIGN_IN_FAILURE_REASONS,
    STORE_SCOPED_ROLES,
)
from domains.identity import account_security, mirror_service
from domains.identity.pin_policy import PIN_REUSED, pin_error, require_good_pin
from domains.identity import repository as identity_repo
from domains.observability.models import AuditEvent
from domains.branches import repository as branch_repo
from core.config import settings
from core.email import EmailService

logger = logging.getLogger(__name__)

SECRET_KEY = settings.SECRET_KEY
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = settings.ACCESS_TOKEN_EXPIRE_MINUTES

def verify_pin(plain_pin: str, hashed_pin: str) -> bool:
    try:
        return bcrypt.checkpw(plain_pin.encode('utf-8'), hashed_pin.encode('utf-8'))
    except Exception:
        return False

PIN_HASH_ROUNDS = 12
EVENT_LOGIN_UNLOCK = "LOGIN_UNLOCK"
EVENT_PIN_RESET_LINK = "PIN_RESET_LINK"
EVENT_USER_CHANGED = "USER_CHANGED"
EVENT_APPROVAL_PIN_SET = "APPROVAL_PIN_SET"


def get_pin_hash(pin: str) -> str:
    salt = bcrypt.gensalt(rounds=PIN_HASH_ROUNDS)
    return bcrypt.hashpw(pin.encode('utf-8'), salt).decode('utf-8')


@lru_cache(maxsize=1)
def _dummy_pin_hash() -> str:
    """Hash tiruan dengan biaya bcrypt yang sama seperti PIN asli (dibuat sekali)."""
    return bcrypt.hashpw(secrets.token_hex(16).encode("utf-8"), bcrypt.gensalt(rounds=PIN_HASH_ROUNDS)).decode("utf-8")


def check_pin_against_dummy(pin: str) -> None:
    """Periksa PIN terhadap hash tiruan untuk username yang tidak ada.

    Tanpa ini jawaban untuk username tak dikenal sekitar 30x lebih cepat
    (tanpa bcrypt), sehingga waktu jawab membocorkan akun mana yang ada.
    """
    verify_pin(pin, _dummy_pin_hash())

def normalize_username(username: str) -> str:
    """Username disimpan, dicari, dan dihitung percobaannya dengan huruf kecil, tanpa spasi di ujung."""
    return username.strip().lower()


def get_user_by_username(db: Session, username: str):
    return db.query(User).filter(func.lower(User.username) == normalize_username(username)).first()


def is_user_active(user: User) -> bool:
    """Akun boleh masuk dan memakai sesinya: tidak dinonaktifkan dan tidak dihapus.

    `is_active` NULL (baris lama) dianggap aktif, sama dengan default kolomnya.
    """
    return user.is_active is not False and user.deleted_at is None

def require_assignable_branch(db: Session, store_nbr: Optional[int]) -> None:
    """User dan undangan hanya boleh ditugaskan ke cabang yang ada dan aktif (400)."""
    if store_nbr is None:
        return
    branch = branch_repo.lock_assigned_branch(db, store_nbr)
    if branch is None or not branch.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "CABANG_TIDAK_VALID",
                "message": f"Branch {store_nbr} not found or inactive.",
                "store_nbr": store_nbr,
            },
        )


def require_branch_for_role(role: str, store_nbr: Optional[int]) -> None:
    """Kasir dan manajer stok selalu bekerja di satu cabang."""
    if role in STORE_SCOPED_ROLES and store_nbr is None:
        raise HTTPException(status_code=400, detail=f"Role '{role}' requires store_nbr to be set.")


def require_admin_for_admin_role(actor_role: str, *roles: str) -> None:
    """Peran admin hanya diberikan, diubah, dan dicabut oleh admin; pemilik ditolak (SPEC 4.12)."""
    if ROLE_ADMIN in roles and actor_role != ROLE_ADMIN:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"code": "ADMIN_ONLY", "message": "Akun dan undangan admin hanya bisa diurus oleh admin"},
        )


def normalize_email(email: Optional[str]) -> Optional[str]:
    """Email disimpan huruf kecil tanpa spasi; kosong jadi None (indeks unik lower(email))."""
    if email is None:
        return None
    email = email.strip().lower()
    return email or None


def create_user(db: Session, user: UserCreate):
    require_good_pin(user.role.value, user.pin)
    require_assignable_branch(db, user.store_nbr)
    db_user = User(
        username=normalize_username(user.username),
        pin_hash=get_pin_hash(user.pin),
        role=user.role.value,
        store_nbr=user.store_nbr,
        full_name=user.full_name,
        email=normalize_email(user.email),
        phone=user.phone,
        position=user.position,
        avatar_url=user.avatar_url
    )
    db.add(db_user)
    db.commit()
    db.refresh(db_user)
    return db_user

def end_session(db: Session, payload: dict) -> None:
    """Keluar: token ini ditolak mulai sekarang, sesi di perangkat lain tetap jalan."""
    session_id = payload.get("sid")
    if session_id:  # token dari sebelum klaim ini ada tidak punya id
        expires_at = datetime.fromtimestamp(payload["exp"], timezone.utc)
        identity_repo.revoke_session(db, session_id, expires_at, _utcnow())
        db.commit()


def create_access_token(data: dict, expires_delta: Optional[timedelta] = None):
    to_encode = data.copy()
    if expires_delta:
        expire = datetime.now(timezone.utc) + expires_delta
    else:
        expire = datetime.now(timezone.utc) + timedelta(minutes=15)
    to_encode.update({"exp": expire})
    encoded_jwt = jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)
    return encoded_jwt


# ============================================================
# Login Activity (audit trail)
# ============================================================

def record_login_activity(
    db: Session,
    *,
    username_attempted: str,
    status: LoginStatus,
    user_id: Optional[UUIDType] = None,
    ip_address: Optional[str] = None,
    user_agent: Optional[str] = None,
    failure_reason: Optional[str] = None,
    device_id: Optional[str] = None,
) -> LoginActivity:
    """
    Persist 1 baris audit login.

    Audit ditulis di transaksi terpisah agar kegagalan logging tidak
    membatalkan response login. Caller boleh ignore exception dari sini.
    """
    activity = LoginActivity(
        user_id=user_id,
        username_attempted=normalize_username(username_attempted)[:150],  # truncate defensif
        ip_address=ip_address,
        user_agent=user_agent,
        status=status,
        failure_reason=failure_reason,
        device_id=device_id,
    )
    try:
        db.add(activity)
        db.commit()
        db.refresh(activity)
    except Exception as exc:
        # Audit gagal tidak boleh menjatuhkan login flow.
        db.rollback()
        logger.error("Failed to record login activity: %s", exc)
        return activity
    return activity


LONGEST_LOCK = max(window for _, window in LOGIN_LOCK_TIERS)


def _lock_ends_at(failures: List[datetime], tiers=LOGIN_LOCK_TIERS) -> Optional[datetime]:
    """Kapan kuncinya terbuka sendiri. `failures` terbaru dulu; None kalau batasnya belum tercapai."""
    ends = [_as_utc(failures[limit - 1]) + window for limit, window in tiers if len(failures) >= limit]
    return max(ends, default=None)


def lock_login_attempts(db: Session, username: str) -> None:
    """Urutkan percobaan untuk satu username (Postgres advisory lock, sampai commit).

    Panggil sebelum `login_lock_wait`, lalu periksa PIN/kode dan catat hasilnya;
    `record_login_activity` meng-commit dan melepas kunci.
    """
    identity_repo.lock_login_attempts(db, normalize_username(username))


def login_lock_wait(
    db: Session,
    username: str,
    reasons: Iterable[str] = SIGN_IN_FAILURE_REASONS,
    device_id: Optional[str] = None,
    *,
    tiers=LOGIN_LOCK_TIERS,
    cleared_by: Iterable[str] = LOGIN_CLEARING_REASONS,
) -> int:
    """Berapa detik lagi username ini terkunci (dari IP mana pun); 0 kalau tidak.

    Dicek sebelum PIN diperiksa, dan dihitung sama untuk username yang tidak ada,
    jadi jawabannya tidak membocorkan akun mana yang ada. Perangkat yang dikenal
    (`device_id`) punya hitungannya sendiri.
    """
    now = _utcnow()
    failures = identity_repo.login_failure_times(
        db, normalize_username(username), reasons, device_id, now - LONGEST_LOCK, max(limit for limit, _ in tiers),
        cleared_by,
    )
    ends_at = _lock_ends_at(failures, tiers)
    return max(0, ceil((ends_at - now).total_seconds())) if ends_at else 0


def _clear_login_failures(
    db: Session, user: User, reason: str, ip_address: Optional[str] = None, user_agent: Optional[str] = None
) -> None:
    """Baris SUCCESS tanpa user_id: mengosongkan semua hitungan akun ini, dan tidak tampil sebagai "masuk".
    Pemanggil yang commit."""
    db.add(
        LoginActivity(
            user_id=None,
            username_attempted=normalize_username(user.username)[:identity_repo.USERNAME_ATTEMPTED_MAX_LENGTH],
            ip_address=ip_address,
            user_agent=user_agent,
            status=LoginStatus.SUCCESS,
            failure_reason=reason,
        )
    )


def unlock_login(
    db: Session,
    *,
    actor: User,
    target: User,
    ip_address: Optional[str] = None,
    user_agent: Optional[str] = None,
) -> int:
    """Buka kunci percobaan masuk `target` (admin/pemilik). Return jumlah gagal yang dikosongkan.

    Semua hitungannya dikosongkan, dan audit LOGIN_UNLOCK dicatat. Kunci sendiri tidak bisa dibuka, dan
    kunci admin serta pemilik hanya dibuka admin: yang bisa mengosongkannya berulang kali bisa menebak
    PIN akun itu tanpa batas.
    """
    if target.id == actor.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"code": "KUNCI_SENDIRI", "message": "Kunci akun sendiri dibuka admin lain, atau terbuka sendiri"},
        )
    if target.role in ADMIN_OWNER_ROLES:
        require_admin_for_admin_role(actor.role, ROLE_ADMIN)
    lock_login_attempts(db, target.username)
    every_reason = (
        *SIGN_IN_FAILURE_REASONS, *CONFIRM_FAILURE_REASONS, *APPROVAL_FAILURE_REASONS, APPROVAL_GUESS_REASON,
    )
    failed = len(
        identity_repo.login_failures_of(
            db, [normalize_username(target.username)], every_reason, _utcnow() - LONGEST_LOCK
        )
    )
    _clear_login_failures(db, target, LOGIN_UNLOCK_REASON, ip_address, user_agent)
    db.add(
        AuditEvent(
            store_nbr=target.store_nbr,
            event_type=EVENT_LOGIN_UNLOCK,
            event_data={
                "actor_user_id": str(actor.id),
                "actor_username": actor.username,
                "actor_role": actor.role,
                "target_user_id": str(target.id),
                "target_username": target.username,
                "failed_attempts": failed,
                "ip_address": ip_address,
                "user_agent": user_agent,
            },
        )
    )
    db.commit()
    logger.info("Login unlocked for user=%s by user=%s", target.id, actor.id)
    return failed


def bootstrap_first_admin(db: Session, user: UserCreate) -> User:
    """Buat admin pertama, hanya di laptop pengembangan dan selama tabel users masih kosong (403 setelahnya).

    Di server, siapa pun yang lebih dulu memanggilnya akan menjadi admin; di sana dipakai `scripts/create_admin.py`.
    """
    if settings.is_live:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not Found")
    identity_repo.lock_admin_bootstrap(db)
    if identity_repo.any_user_exists(db):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin pertama sudah ada. Akun baru dibuat lewat undangan.",
        )
    return create_user(db, user)


def forget_old_failed_logins(db: Session) -> int:
    """Hapus percobaan masuk yang gagal dan lebih dari 90 hari (SPEC 4.12); berapa yang dihapus."""
    deleted = identity_repo.delete_failures_before(db, FORGOTTEN_LOGIN_REASONS, _utcnow() - FAILED_LOGIN_RETENTION)
    db.commit()
    return deleted


def _code_followed(waiting: LoginActivity, sign_in: LoginActivity) -> bool:
    """Langkah kode dari `waiting` selesai menjadi `sign_in`, di perangkat yang sama."""
    wait = sign_in.timestamp - waiting.timestamp
    return (
        (sign_in.ip_address, sign_in.user_agent) == (waiting.ip_address, waiting.user_agent)
        and timedelta(0) <= wait <= timedelta(minutes=CHALLENGE_TOKEN_EXPIRE_MINUTES)
    )


def get_user_login_history(
    db: Session,
    user_id: UUIDType,
    limit: int = 10,
    failed: Optional[bool] = None,
) -> List[LoginActivity]:
    """
    N baris riwayat masuk terakhir satu akun, terbaru di atas. `failed=False`: yang masuk, dan yang
    PIN-nya benar tanpa kode 2FA. `failed=True`: sisanya. Dipisah supaya percobaan gagal, yang bisa
    dibuat siapa pun, tidak menyingkirkan masuk yang berhasil dari daftarnya.
    """
    query = db.query(LoginActivity).filter(LoginActivity.user_id == user_id).order_by(LoginActivity.timestamp.desc())
    if failed is None:
        return query.limit(limit).all()
    knew_the_pin = or_(
        LoginActivity.status == LoginStatus.SUCCESS,
        func.coalesce(LoginActivity.failure_reason, "") == AWAITING_CODE_REASON,
    )
    if failed:
        return query.filter(~knew_the_pin).limit(limit).all()
    # Masuk dengan 2FA menulis dua baris; yang pertama tidak perlu tampil kalau kodenya menyusul.
    rows = query.filter(knew_the_pin).limit(limit * 2).all()
    sign_ins = [row for row in rows if row.status == LoginStatus.SUCCESS]
    shown = [row for row in rows if row in sign_ins or not any(_code_followed(row, done) for done in sign_ins)]
    return shown[:limit]


def get_user_by_email(db: Session, email: str) -> Optional[User]:
    """Cari tanpa beda huruf besar (indeks `ux_users_email_lower`)."""
    email = normalize_email(email)
    if email is None:
        return None
    return db.query(User).filter(func.lower(User.email) == email).first()


def _save_email(db: Session) -> None:
    """Commit. Email yang baru saja dipakai akun lain lolos dari pemeriksaan sebelumnya, dan ditolak indeksnya."""
    try:
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise account_security.EmailTaken() from error


def end_all_sessions(db: Session, user: User) -> None:
    """Semua sesi masuk user ini berakhir, bersama Mode Cerminnya. Pemanggil yang mengunci akunnya dan commit."""
    user.token_version = account_security.token_version(user) + 1
    mirror_service.end_with_sign_in(db, user)


def set_new_pin(db: Session, user: User, new_pin: str) -> None:
    """PIN baru: semua sesi dan tautan reset lama berakhir, dan kuncinya terbuka. Pemanggil yang mengunci akunnya
    dan commit."""
    require_good_pin(user.role, new_pin)
    if user.approval_pin_hash and verify_pin(new_pin, user.approval_pin_hash):
        raise pin_error(PIN_REUSED)
    user.pin_hash = get_pin_hash(new_pin)
    user.must_change_pin = False
    cancel_reset_links(db, user)
    end_all_sessions(db, user)
    _clear_login_failures(db, user, PIN_CHANGED_REASON)


def set_approval_pin(db: Session, user: User, new_pin: str) -> None:
    """PIN persetujuan di layar kasir. PIN masuknya sudah dikonfirmasi pemanggil."""
    require_good_pin(ROLE_OWNER, new_pin)  # yang disetujui uang, jadi aturannya seperti PIN pemilik
    if verify_pin(new_pin, user.pin_hash):
        raise pin_error(PIN_REUSED)
    account_security.lock_unchanged(db, user)
    user.approval_pin_hash = get_pin_hash(new_pin)
    _clear_login_failures(db, user, PIN_CHANGED_REASON)
    db.add(
        AuditEvent(
            store_nbr=user.store_nbr,
            event_type=EVENT_APPROVAL_PIN_SET,
            event_data={"user_id": str(user.id), "username": user.username},
        )
    )
    db.commit()


def update_user_pin(db: Session, user: User, new_pin: str) -> int:
    """Ganti PIN, dan kembalikan versi sesi yang lahir dari perubahan ini (bukan dari yang datang sesudahnya)."""
    account_security.lock_unchanged(db, user)
    set_new_pin(db, user, new_pin)
    version = account_security.token_version(user)
    db.commit()
    db.refresh(user)
    return version

def update_self_profile(db: Session, user: User, payload: SelfProfileUpdate) -> User:
    # current_pin dan code hanya untuk konfirmasi ulang, tidak disimpan.
    updates = payload.model_dump(exclude_unset=True, exclude={"current_pin", "code"})

    if "email" in updates:
        new_email = normalize_email(updates["email"])
        if new_email == normalize_email(user.email):
            # Alamat yang sama (beda huruf besar saja) bukan perubahan.
            del updates["email"]
        else:
            # Ganti email butuh PIN (dan kode 2FA) sebelum apa pun dicek, supaya
            # pencuri sesi tidak bisa mengganti email lalu memakai Lupa PIN,
            # dan tidak bisa menebak email mana yang sudah terdaftar.
            account_security.require_reauth(db, user, payload.current_pin, payload.code)
            account_security.lock_unchanged(db, user)
            updates["email"] = new_email
            existing = get_user_by_email(db, new_email) if new_email else None
            if existing and existing.id != user.id:
                raise account_security.EmailTaken()
            cancel_reset_links(db, user)  # tautan yang terkirim ke alamat lama
    if user.role in STORE_SCOPED_ROLES and updates.get("full_name", user.full_name) != user.full_name:
        # Pemberitahuan persetujuan, riwayat penjualan, dan shift menyebut orangnya dengan nama ini.
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"code": "NAMA_LEWAT_ADMIN", "message": "Nama pegawai hanya diubah admin atau pemilik"},
        )

    before = {"full_name": user.full_name}
    for field, value in updates.items():
        setattr(user, field, value)
    record_user_changes(db, user, user, before)

    _save_email(db)
    db.refresh(user)
    logger.info("Self profile updated user=%s fields=%s", user.id, list(updates.keys()))
    return user


# ============================================================
# User Management (ADR-005) — admin/owner only
# ============================================================

def get_user_by_id(db: Session, user_id: UUIDType) -> Optional[User]:
    """Ambil user by UUID. Return None jika tidak ditemukan."""
    return db.query(User).filter(User.id == user_id).first()


def list_users(
    db: Session,
    is_active: Optional[bool] = None,
    role: Optional[str] = None,
    store_nbr: Optional[int] = None,
    search: Optional[str] = None,
    skip: int = 0,
    limit: int = 100,
    usernames: Optional[Iterable[str]] = None,
) -> List[User]:
    """
    List users dengan filter optional.

    Filter:
    - `is_active`: True/False/None (None = semua)
    - `role`: 'admin' | 'owner' | 'inventory_manager' | 'cashier'
    - `store_nbr`: integer
    - `search`: substring match (case-insensitive) pada username atau full_name
    - `skip` + `limit`: pagination
    - `usernames`: hanya akun-akun ini (None = semua)

    Sorted by `created_at` descending (newest first).
    """
    query = db.query(User)

    if usernames is not None:
        query = query.filter(User.username.in_(usernames))
    if is_active is not None:
        query = query.filter(User.is_active == is_active)
    if role is not None:
        query = query.filter(User.role == role)
    if store_nbr is not None:
        query = query.filter(User.store_nbr == store_nbr)
    if search:
        # Case-insensitive partial match di username ATAU full_name

        pattern = f"%{search.lower()}%"
        query = query.filter(
            or_(
                func.lower(User.username).like(pattern),
                func.lower(User.full_name).like(pattern),
            )
        )

    return (
        query.order_by(User.created_at.desc())
        .offset(skip)
        .limit(limit)
        .all()
    )


def with_login_state(db: Session, users: List[User]) -> List[dict]:
    """Baris daftar Pengguna: data akun ditambah masuk terakhir dan tanda terkunci (tiga query)."""
    last_logins = identity_repo.last_login_times(db, [user.id for user in users])
    now = _utcnow()
    names, since = [user.username for user in users], now - LONGEST_LOCK
    failures: dict[tuple, List[datetime]] = {}
    for username, device_id, at in identity_repo.login_failures_of(db, names, SIGN_IN_FAILURE_REASONS, since):
        failures.setdefault((username, device_id), []).append(at)
    # Akun yang dikunci dari persetujuan di kasir (supervisor.py) dibuka lewat tombol yang sama.
    for username, _, at in identity_repo.login_failures_of(
        db, names, (APPROVAL_GUESS_REASON,), since, (LOGIN_UNLOCK_REASON,)
    ):
        failures.setdefault((username, APPROVAL_GUESS_REASON), []).append(at)
    locked = {username for (username, _), times in failures.items() if (_lock_ends_at(times) or now) > now}
    return [
        {
            **UserResponse.model_validate(user).model_dump(),
            "must_change_pin": user.must_change_pin,
            "last_login_at": last_logins.get(user.id),
            "login_locked": user.username[:identity_repo.USERNAME_ATTEMPTED_MAX_LENGTH] in locked,
        }
        for user in users
    ]


def grant_refused() -> HTTPException:
    return HTTPException(
        status.HTTP_403_FORBIDDEN, {"code": "KONFIRMASI_GAGAL", "message": "PIN atau kode salah."}
    )


def gains_full_access(before: Optional[str], after: str) -> bool:
    """Kasir atau manajer stok yang menjadi pemilik atau admin."""
    return before in STORE_SCOPED_ROLES and after in ADMIN_OWNER_ROLES


def needs_confirmation(actor: User, target: User, payload: UserUpdate) -> bool:
    """Perubahan ini meminta PIN `actor`: peran, email, atau pengaktifan kembali akun pemilik dan admin.

    403 `ADMIN_ONLY` kalau `actor` tidak berhak. Email dan peran pemilik cukup untuk mengambil alih
    akunnya, jadi bukan urusan sesama pemilik.
    """
    role = payload.role.value if payload.role else target.role
    takes_over = role != target.role or (
        "email" in payload.model_fields_set and normalize_email(payload.email) != normalize_email(target.email)
    )
    require_admin_for_admin_role(actor.role, target.role, role)
    if target.id == actor.id:
        return False  # hal yang sama untuk akun sendiri ditolak `update_user`
    if target.role == ROLE_OWNER and takes_over:
        require_admin_for_admin_role(actor.role, ROLE_ADMIN)
    powerful = target.role in ADMIN_OWNER_ROLES or role in ADMIN_OWNER_ROLES
    return powerful and (takes_over or bool(payload.is_active and not target.is_active))


def update_user(
    db: Session,
    user_id: UUIDType,
    payload: UserUpdate,
    actor: User,
    confirmed: bool = False,
) -> User:
    """
    Update field user (admin/owner only). PIN tidak bisa diubah di sini. `confirmed`: PIN `actor` sudah diperiksa.

    Guardrails:
    - User tidak boleh demote dirinya sendiri (mencegah lock-out).
    - User tidak boleh deactivate dirinya sendiri.
    - Role cashier/inventory_manager wajib punya store_nbr (jika role diubah ke itu).
    - Pemilik tidak bisa memberi peran admin atau mengubah akun admin.
    """
    user = identity_repo.lock_user(db, user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    # Self-protection: tidak boleh downgrade atau deactivate diri sendiri
    is_self = user.id == actor.id
    updates = payload.model_dump(exclude_unset=True, exclude={"current_pin", "code"})

    if is_self:
        if "role" in updates and updates["role"] != user.role:
            raise HTTPException(
                status_code=400,
                detail="Cannot change your own role — ask another admin/owner to do it.",
            )
        if "is_active" in updates and updates["is_active"] is False:
            raise HTTPException(
                status_code=400,
                detail="Cannot deactivate your own account.",
            )

    # Business rule: cashier & inventory_manager wajib store_nbr
    effective_role = updates.get("role", user.role)
    # role dari payload bisa enum, dari user adalah string
    if hasattr(effective_role, "value"):
        effective_role = effective_role.value
    if needs_confirmation(actor, user, payload) and not confirmed:
        raise grant_refused()  # akunnya naik peran setelah pemanggil memeriksanya
    effective_store_nbr = updates.get("store_nbr", user.store_nbr)
    if "store_nbr" in updates and updates["store_nbr"] != user.store_nbr:
        require_assignable_branch(db, updates["store_nbr"])
    require_branch_for_role(effective_role, effective_store_nbr)

    # Email uniqueness check jika email berubah
    if "email" in updates:
        updates["email"] = normalize_email(updates["email"])
        if updates["email"] == normalize_email(user.email):
            del updates["email"]
        elif is_self:
            # Di Profil, ganti email meminta PIN dan mengabari alamat lama.
            raise HTTPException(
                status_code=400,
                detail={"code": "GANTI_LEWAT_PROFIL", "message": "Email sendiri diganti di halaman Profil"},
            )
    new_email = updates.get("email")
    if new_email and new_email != user.email:
        existing = get_user_by_email(db, new_email)
        if existing and existing.id != user.id:
            raise HTTPException(
                status_code=409,
                detail="Email already registered to another user.",
            )

    # Peran, cabang, atau status berubah: semua sesi lama berakhir (SPEC 4.12).
    rights_before = (user.role, user.store_nbr, user.is_active)
    before = {field: getattr(user, field) for field in AUDITED_FIELDS}
    # Apply updates — handle role enum to string conversion
    for field, value in updates.items():
        if field == "role" and hasattr(value, "value"):
            value = value.value
        setattr(user, field, value)

    if (user.role, user.store_nbr, user.is_active) != rights_before:
        end_all_sessions(db, user)
    if gains_full_access(rights_before[0], user.role):
        # PIN pegawai bisa pernah dilihat atau ditebak di toko; PIN baru dibuat lewat tautan sekali pakai.
        user.pin_hash = get_pin_hash(secrets.token_hex(16))
        user.approval_pin_hash = None
        user.must_change_pin = True
        # Alamatnya diisi orang lain, tanpa bukti bahwa itu miliknya, dan bisa dipakai untuk Lupa PIN.
        user.email = None
    record_user_changes(db, user, actor, before)

    _save_email(db)
    db.refresh(user)
    logger.info("User updated id=%s by=%s fields=%s", user.id, actor.id, list(updates.keys()))
    return user


AUDITED_FIELDS = ("role", "store_nbr", "is_active", "email", "full_name")


def record_user_changes(db: Session, user: User, actor: Optional[User], before: dict) -> None:
    """Audit perubahan akun, dan akhiri undangan serta tautan reset yang bergantung padanya. Pemanggil yang commit.

    `actor` None berarti lewat `scripts/create_admin.py`.
    """
    changes = {
        field: {"old": old, "new": getattr(user, field)} for field, old in before.items() if getattr(user, field) != old
    }
    if not changes:
        return
    if changes.keys() != {"full_name"}:
        cancel_reset_links(db, user)
    if "role" in changes or "is_active" in changes:
        identity_repo.delete_pending_invites_of(db, user.id)
    if "email" in changes:
        changes["email"] = {
            key: account_security.mask_email(value) if value else None for key, value in changes["email"].items()
        }
    db.add(
        AuditEvent(
            store_nbr=user.store_nbr,
            event_type=EVENT_USER_CHANGED,
            event_data={
                "actor_user_id": str(actor.id) if actor else None,
                "actor_username": actor.username if actor else "scripts/create_admin.py",
                "actor_role": actor.role if actor else None,
                "target_user_id": str(user.id),
                "target_username": user.username,
                "changes": changes,
            },
        )
    )


def soft_delete_user(
    db: Session,
    user_id: UUIDType,
    actor: User,
) -> User:
    """
    Soft delete user → set is_active=False.
    Preserves foreign keys di login_activities, transactions, dll.

    Guardrails:
    - Tidak boleh soft-delete diri sendiri (pakai UserUpdate kalau benar-benar perlu).
    - Soft delete idempotent: sudah inactive → no-op, return user apa adanya.
    - Pemilik tidak bisa menonaktifkan akun admin.
    """
    user = identity_repo.lock_user(db, user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    require_admin_for_admin_role(actor.role, user.role)
    if user.id == actor.id:
        raise HTTPException(
            status_code=400,
            detail="Cannot delete your own account.",
        )

    if user.is_active is False:
        # Idempotent — already deactivated
        return user

    before = {field: getattr(user, field) for field in AUDITED_FIELDS}
    user.is_active = False
    record_user_changes(db, user, actor, before)
    end_all_sessions(db, user)  # sesi lama tidak hidup lagi kalau akunnya diaktifkan
    db.commit()
    db.refresh(user)
    logger.info("User soft-deleted id=%s by=%s", user.id, actor.id)
    return user


# ============================================================
# Token helpers (invite + reset)
# ============================================================

def _generate_token() -> str:
    """URL-safe token, ~256-bit entropy."""
    return secrets.token_urlsafe(32)


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


# ============================================================
# Invitation (Item #7)
# ============================================================

def _as_utc(value: datetime) -> datetime:
    """SQLite (test) mengembalikan waktu tanpa zona; PostgreSQL sudah dengan zona."""
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def create_invite(
    db: Session,
    *,
    email: Optional[str],
    role: str,
    invited_by: UUIDType,
    store_nbr: Optional[int] = None,
    full_name: Optional[str] = None,
) -> UserInvite:
    """Buat undangan baru. Email boleh kosong; ditolak kalau sudah dipakai user aktif."""
    email = normalize_email(email)
    existing_user = get_user_by_email(db, email) if email else None
    if existing_user:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Email is already registered to an existing user",
        )

    expires_at = _utcnow() + timedelta(hours=settings.INVITE_TOKEN_EXPIRE_HOURS)
    require_branch_for_role(role, store_nbr)
    require_assignable_branch(db, store_nbr)
    invite = UserInvite(
        email=email,
        token=_generate_token(),
        role=role,
        store_nbr=store_nbr,
        full_name=full_name,
        invited_by=invited_by,
        expires_at=expires_at,
    )
    db.add(invite)
    db.commit()
    db.refresh(invite)
    logger.info("UserInvite created id=%s role=%s", invite.id, role)
    return invite


def invite_link(token: str) -> str:
    return f"{settings.FRONTEND_URL}/accept-invite/{token}"


def reset_pin_link(token: str) -> str:
    return f"{settings.FRONTEND_URL}/reset-password/{token}"


def pin_link(reset: PasswordReset) -> PinResetLink:
    return PinResetLink(link=reset_pin_link(reset.token), expires_at=reset.expires_at)


def invite_email_status(invite: UserInvite) -> InviteEmailStatus:
    if not invite.email:
        return InviteEmailStatus.NONE
    if not EmailService.is_smtp_configured():
        return InviteEmailStatus.NOT_CONFIGURED
    return InviteEmailStatus.QUEUED


def listed_invite(invite: UserInvite) -> dict:
    """Undangan di daftar. Tautan undangan pemilik dan admin hanya keluar saat dibuat, atau dengan PIN lagi."""
    details = invite_details(invite)
    return {**details, "link": None} if invite.role in ADMIN_OWNER_ROLES else details


def invite_details(invite: UserInvite) -> dict:
    """Undangan untuk admin/pemilik, lengkap dengan tautan dan nama pengundangnya."""
    inviter = invite.inviter
    return {
        "id": invite.id,
        "email": invite.email,
        "email_status": invite_email_status(invite),
        "link": invite_link(invite.token),
        "role": invite.role,
        "store_nbr": invite.store_nbr,
        "full_name": invite.full_name,
        "invited_by": invite.invited_by,
        "inviter_name": (inviter.full_name or inviter.username) if inviter else None,
        "accepted": invite.accepted,
        "accepted_at": invite.accepted_at,
        "expires_at": invite.expires_at,
        "created_at": invite.created_at,
    }


def get_invite_by_token(db: Session, token: str) -> Optional[UserInvite]:
    return db.query(UserInvite).filter(UserInvite.token == token).first()


def _inviter_may_give(invite: UserInvite) -> bool:
    """Pengundangnya masih aktif dan masih boleh memberi peran di undangan ini."""
    inviter = invite.inviter
    if inviter is None or not is_user_active(inviter) or inviter.role not in ADMIN_OWNER_ROLES:
        return False
    return invite.role != ROLE_ADMIN or inviter.role == ROLE_ADMIN


def get_invite_preview(db: Session, token: str) -> dict:
    """Data undangan untuk layar Terima undangan (publik, tanpa token).

    Ditolak kalau token tidak ada (404), sudah diterima, atau kedaluwarsa
    (400). `branch_name` diambil dari `branches` lewat `store_nbr`, dan null
    kalau undangan tanpa cabang atau cabangnya sudah dihapus.
    """
    invite = get_invite_by_token(db, token)
    if not invite:
        raise HTTPException(status_code=404, detail="Token undangan tidak valid")
    if invite.accepted:
        raise HTTPException(status_code=400, detail="Undangan ini sudah diterima")
    expires_at = _as_utc(invite.expires_at)
    if expires_at < _utcnow() or not _inviter_may_give(invite):
        raise HTTPException(status_code=400, detail="Undangan sudah kedaluwarsa")

    inviter_name = invite.inviter.full_name or settings.APP_NAME

    branch_name = None
    if invite.store_nbr is not None:
        branch = branch_repo.get_branch_by_store_nbr(db, invite.store_nbr)
        if branch is not None and branch.deleted_at is None:
            branch_name = branch.name

    return {
        "role": invite.role,
        "full_name": invite.full_name,
        "email": invite.email,
        "store_nbr": invite.store_nbr,
        "branch_name": branch_name,
        "expires_at": expires_at,
        "inviter_name": inviter_name,
    }


def list_pending_invites(db: Session, limit: int = 100, *, viewer_role: str) -> List[UserInvite]:
    """Pemilik tidak melihat undangan admin, karena tautannya bisa ia pakai sendiri."""
    return identity_repo.list_pending_invites(db, _utcnow(), limit, with_admin=viewer_role == ROLE_ADMIN)


def find_invite(db: Session, invite_id: UUIDType, *, actor_role: str) -> UserInvite:
    invite = db.query(UserInvite).filter(UserInvite.id == invite_id).first()
    if not invite:
        raise HTTPException(status_code=404, detail="Invite not found")
    require_admin_for_admin_role(actor_role, invite.role)
    return invite


def revoke_invite(db: Session, invite_id: UUIDType, *, actor_role: str) -> None:
    invite = find_invite(db, invite_id, actor_role=actor_role)
    if invite.accepted:
        raise HTTPException(status_code=400, detail="Cannot revoke an accepted invite")
    db.delete(invite)
    db.commit()


def _username_taken() -> HTTPException:
    return HTTPException(status_code=409, detail="Username already taken")


def _invite_email_taken() -> HTTPException:
    return HTTPException(
        status_code=409,
        detail={"code": "EMAIL_SUDAH_DIPAKAI", "message": "Email di undangan ini sudah dipakai akun lain"},
    )


def accept_invite(
    db: Session,
    *,
    token: str,
    username: str,
    pin: str,
) -> User:
    """
    Tukar token invite menjadi akun aktif.
    Validasi: invite ada, belum accepted, belum expired, username belum dipakai.
    """
    # Dikunci sampai akunnya tersimpan, jadi dua permintaan serentak tidak membuat dua akun.
    invite = db.query(UserInvite).filter(UserInvite.token == token).with_for_update().first()
    if not invite:
        raise HTTPException(status_code=404, detail="Invalid invitation token")
    if invite.accepted:
        raise HTTPException(status_code=400, detail="Invitation already accepted")
    if _as_utc(invite.expires_at) < _utcnow() or not _inviter_may_give(invite):
        raise HTTPException(status_code=400, detail="Invitation has expired")
    require_good_pin(invite.role, pin)
    # Cabang bisa dinonaktifkan setelah undangan dibuat.
    require_assignable_branch(db, invite.store_nbr)

    if get_user_by_username(db, username):
        raise _username_taken()
    email = normalize_email(invite.email)
    if email and get_user_by_email(db, email):
        raise _invite_email_taken()

    # Buat user
    user = User(
        username=normalize_username(username),
        pin_hash=get_pin_hash(pin),
        role=invite.role,
        store_nbr=invite.store_nbr,
        full_name=invite.full_name,
        email=email,
        is_active=True,
    )
    db.add(user)

    # Mark invite as accepted (single-use)
    invite.accepted = True
    invite.accepted_at = _utcnow()

    try:
        db.commit()
    except IntegrityError as taken:  # orang lain mendaftar di antara pemeriksaan dan penyimpanan
        db.rollback()
        constraint = getattr(getattr(taken.orig, "diag", None), "constraint_name", None) or ""
        raise (_invite_email_taken() if "email" in constraint else _username_taken()) from None
    db.refresh(user)
    logger.info("Invite accepted id=%s -> user=%s", invite.id, user.id)
    return user


# ============================================================
# Password Reset (Item #8)
# ============================================================

def cancel_reset_links(db: Session, user: User) -> None:
    """Matikan tautan reset PIN yang belum dipakai. Pemanggil yang commit."""
    db.query(PasswordReset).filter(
        PasswordReset.user_id == user.id,
        PasswordReset.used.is_(False),
    ).update({"used": True, "used_at": _utcnow()}, synchronize_session=False)


def request_pin_reset(db: Session, email: str) -> None:
    """Lupa PIN. Dijalankan setelah jawabannya terkirim, supaya lamanya sama untuk email yang tidak terdaftar.

    Siapa pun bisa memintanya untuk orang lain, jadi jaraknya dibatasi per akun dan
    tautan sebelumnya tidak dimatikan sampai salah satunya dipakai.
    """
    user = get_user_by_email(db, email)
    if user is None:
        return
    user = identity_repo.lock_user(db, user.id)
    if not is_user_active(user) or normalize_email(user.email) != normalize_email(email):
        db.commit()  # emailnya baru saja diganti atau dihapus, mis. karena naik peran
        return
    now = _utcnow()
    earlier = identity_repo.reset_link_times(db, user.id, now - timedelta(days=1))
    interval = PIN_RESET_INTERVAL if len(earlier) < PIN_RESETS_PER_DAY else PIN_RESET_SLOW_INTERVAL
    if earlier and now - _as_utc(earlier[0]) < interval:
        logger.info("PIN reset for user=%s skipped, asked again too soon", user.id)
        db.commit()  # melepas kuncinya
        return
    reset = _new_password_reset(db, user)
    send_password_reset_email(user.email, reset.token)


def create_password_reset(db: Session, user: User, issued_by: Optional[User] = None) -> PasswordReset:
    """Generate reset token. Invalidate token-token sebelumnya milik user ini."""
    cancel_reset_links(db, user)
    return _new_password_reset(db, user, issued_by)


def _new_password_reset(db: Session, user: User, issued_by: Optional[User] = None) -> PasswordReset:
    expires_at = _utcnow() + timedelta(hours=settings.RESET_TOKEN_EXPIRE_HOURS)
    pr = PasswordReset(
        user_id=user.id,
        token=_generate_token(),
        expires_at=expires_at,
        issued_by=issued_by.id if issued_by else None,
    )
    db.add(pr)
    db.commit()
    db.refresh(pr)
    logger.info("PasswordReset created id=%s user=%s", pr.id, user.id)
    return pr


def require_pin_link_allowed(actor: User, target: User) -> None:
    """Tautan PIN dari halaman Pengguna hanya untuk pegawai toko aktif tanpa email. Yang punya email memakai
    "Lupa PIN", dan akun admin/pemilik tidak bisa diambil alih lewat sini. Kecuali pemilik atau admin yang
    baru naik peran dan belum membuat PIN: admin bisa membuat tautannya lagi.
    """
    waiting_for_first_pin = actor.role == ROLE_ADMIN and target.must_change_pin
    if target.role not in STORE_SCOPED_ROLES and not waiting_for_first_pin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"code": "NOT_STORE_STAFF", "message": "Tautan reset PIN hanya untuk kasir dan manajer stok"},
        )
    if not is_user_active(target):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"code": "USER_INACTIVE", "message": "Akun ini nonaktif"},
        )
    if target.email:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"code": "USER_HAS_EMAIL", "message": "Pegawai ini punya email, jadi bisa memakai Lupa PIN"},
        )


def create_pin_reset_link(
    db: Session,
    *,
    actor: User,
    target: User,
    confirmed: bool = False,
    ip_address: Optional[str] = None,
    user_agent: Optional[str] = None,
) -> PasswordReset:
    """Tautan reset PIN dari admin/pemilik (`require_pin_link_allowed`). Diaudit. PIN-nya dibuat orangnya sendiri.
    `confirmed`: PIN `actor` sudah diperiksa, wajib untuk akun pemilik dan admin."""
    identity_repo.lock_user(db, target.id)
    require_pin_link_allowed(actor, target)
    if target.role in ADMIN_OWNER_ROLES and not confirmed:
        raise grant_refused()  # akunnya naik peran setelah pemanggil memeriksanya
    # Ikut tersimpan di commit create_password_reset. Tokennya tidak dicatat.
    db.add(
        AuditEvent(
            store_nbr=target.store_nbr,
            event_type=EVENT_PIN_RESET_LINK,
            event_data={
                "actor_user_id": str(actor.id),
                "actor_username": actor.username,
                "actor_role": actor.role,
                "target_user_id": str(target.id),
                "target_username": target.username,
                "ip_address": ip_address,
                "user_agent": user_agent,
            },
        )
    )
    return create_password_reset(db, target, issued_by=actor)


def _maker_may_reset(db: Session, pr: PasswordReset, user: User) -> bool:
    """Tautan yang dibuat admin atau pemilik berakhir bersama haknya. Tautan Lupa PIN tidak punya pembuat.

    Dari pemilik: untuk pegawai toko, dan untuk PIN pertama pemilik yang baru ia naikkan.
    """
    if pr.issued_by is None:
        return True
    maker = get_user_by_id(db, pr.issued_by)
    if maker is None or not is_user_active(maker) or maker.role not in ADMIN_OWNER_ROLES:
        return False
    first_pin = user.role == ROLE_OWNER and user.must_change_pin
    return user.role in STORE_SCOPED_ROLES or first_pin or maker.role == ROLE_ADMIN


def consume_password_reset(db: Session, token: str, new_pin: str) -> User:
    """Validate token, set new PIN, mark used. Antre dengan masuk dan ganti PIN di akun yang sama."""
    owner = db.query(User).join(PasswordReset, PasswordReset.user_id == User.id).filter(
        PasswordReset.token == token
    ).first()
    if not owner:
        raise HTTPException(status_code=404, detail="Invalid reset token")
    lock_login_attempts(db, owner.username)
    user = identity_repo.lock_user(db, owner.id)
    pr = db.query(PasswordReset).filter(PasswordReset.token == token).populate_existing().with_for_update().first()
    if pr.used:
        raise HTTPException(status_code=400, detail="Reset token already used")
    if _as_utc(pr.expires_at) < _utcnow():
        raise HTTPException(status_code=400, detail="Reset token has expired")

    if not _maker_may_reset(db, pr, user):
        raise HTTPException(status_code=400, detail="Reset token has expired")

    set_new_pin(db, user, new_pin)  # sekaligus mematikan tautan ini dan yang lain
    db.commit()
    db.refresh(user)
    logger.info("PasswordReset consumed user=%s", user.id)
    return user


# ============================================================
# Email composers — pure functions (gampang dipindah ke Celery task)
# ============================================================

def send_invitation_email(to_email: str, token: str, full_name: Optional[str] = None) -> bool:
    accept_link = invite_link(token)
    salutation = f"Halo {full_name}," if full_name else "Halo,"
    text = (
        f"{salutation}\n\n"
        f"Kamu diundang untuk bergabung di {settings.APP_NAME}.\n"
        f"Buka tautan ini untuk membuat akunmu:\n\n{accept_link}\n\n"
        f"Tautan ini berlaku {settings.INVITE_TOKEN_EXPIRE_HOURS // 24} hari.\n\n"
        f"Kalau kamu tidak merasa diundang, abaikan email ini."
    )
    html = (
        f"<p>{escape(salutation)}</p>"
        f"<p>Kamu diundang untuk bergabung di <b>{settings.APP_NAME}</b>.</p>"
        f'<p><a href="{accept_link}">Buka di sini untuk membuat akunmu</a></p>'
        f"<p>Tautan berlaku {settings.INVITE_TOKEN_EXPIRE_HOURS // 24} hari.</p>"
    )
    return EmailService.send(to_email, f"Undangan {settings.APP_NAME}", text, html)


# ============================================================
# 2FA — TOTP (Item #10)
# ============================================================

TOTP_ISSUER = settings.APP_NAME
CHALLENGE_TOKEN_EXPIRE_MINUTES = 5


def generate_totp_secret() -> str:
    """Generate base32 secret (compatible with Google/Microsoft Authenticator)."""
    return pyotp.random_base32()


def build_otpauth_uri(secret: str, account_name: str) -> str:
    """Build otpauth:// URI yang bisa di-scan oleh authenticator app."""
    return pyotp.TOTP(secret).provisioning_uri(
        name=account_name, issuer_name=TOTP_ISSUER,
    )


def render_qr_code_base64(uri: str) -> str:
    """Render URI sebagai PNG QR code, return base64-encoded string (siap utk <img src>)."""
    img = qrcode.make(uri)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return base64.b64encode(buf.getvalue()).decode("ascii")


def verify_totp_code(secret: str, code: str, valid_window: int = 1) -> bool:
    """
    Verify 6-digit TOTP code. `valid_window=1` toleransi clock skew ±30 detik.
    """
    try:
        return pyotp.TOTP(secret).verify(code, valid_window=valid_window)
    except Exception:
        return False


def _generate_backup_codes(n: int = 10) -> List[str]:
    """Generate N backup codes (8-char alphanumeric, uppercase)."""
    return [secrets.token_hex(4).upper() for _ in range(n)]


def _hash_backup_codes(codes: List[str]) -> str:
    """Hash backup codes dengan bcrypt sebelum disimpan (JSON list of hashes)."""
    hashes = [bcrypt.hashpw(c.encode(), bcrypt.gensalt(rounds=10)).decode() for c in codes]
    return json.dumps(hashes)


def _verify_and_consume_backup_code(user: User, code: str, db: Session) -> bool:
    """
    Cek apakah `code` cocok dengan salah satu backup code milik user.
    Jika cocok → hapus dari list (single-use) dan commit.
    """
    if not user.backup_codes:
        return False
    try:
        hashes: List[str] = json.loads(user.backup_codes)
    except (TypeError, ValueError):
        return False

    for i, h in enumerate(hashes):
        try:
            if bcrypt.checkpw(code.encode(), h.encode()):
                # Konsumsi (hapus) backup code yg sudah dipakai
                hashes.pop(i)
                user.backup_codes = json.dumps(hashes)
                db.commit()
                return True
        except Exception:
            continue
    return False


def setup_2fa_init(user: User) -> dict:
    """Step 1: generate secret + QR code. BELUM di-persist ke DB."""
    if user.two_factor_enabled:
        raise HTTPException(status_code=400, detail="2FA already enabled")

    secret = generate_totp_secret()
    account_name = user.email or user.username
    uri = build_otpauth_uri(secret, account_name)
    qr_b64 = render_qr_code_base64(uri)
    return {
        "secret": secret,
        "otpauth_uri": uri,
        "qr_code_base64": qr_b64,
        "issuer": TOTP_ISSUER,
        "account_name": account_name,
        # Kunci yang boleh diaktifkan di /verify hanya yang ada di token ini.
        "setup_token": account_security.create_2fa_setup_token(user, secret),
    }


def setup_2fa_verify(db: Session, user: User, setup_token: str, code: str, pin: str) -> List[str]:
    """
    Step 2: kunci dari setup token (bukan dari browser), PIN sekarang, dan kode
    6 angka. Simpan kunci, buat kode cadangan, dan keluarkan sesi lain.
    Return PLAIN backup codes (1x display, hashes-nya yg disimpan).
    """
    secret = account_security.read_2fa_setup_token(setup_token, user)
    if user.two_factor_enabled:
        raise HTTPException(status_code=400, detail="2FA already enabled")
    if not verify_pin(pin, user.pin_hash):
        # Router mencatatnya sebagai `2fa_setup_failed` di batas percobaan gagal.
        raise account_security.SetupPinIncorrect()
    account_security.lock_unchanged(db, user)

    # Kunci baru: langkah TOTP lama tidak berlaku untuknya.
    user.last_totp_step = None
    if not account_security.verify_totp_once(user, code, secret=secret):
        raise HTTPException(status_code=400, detail="Invalid 2FA code — make sure your device clock is accurate")

    backup_codes = _generate_backup_codes(10)
    user.two_factor_secret = secret
    user.two_factor_enabled = True
    user.backup_codes = _hash_backup_codes(backup_codes)
    end_all_sessions(db, user)
    version = account_security.token_version(user)
    db.commit()
    db.refresh(user)
    logger.info("2FA enabled for user=%s", user.id)
    return backup_codes, version


def _backup_code_matches(user: User, code: str) -> bool:
    """Cocokkan backup code tanpa mengonsumsinya."""
    if not user.backup_codes:
        return False
    try:
        hashes: List[str] = json.loads(user.backup_codes)
    except (TypeError, ValueError):
        return False
    matched = False
    for h in hashes:
        try:
            matched = bcrypt.checkpw(code.encode(), h.encode()) or matched
        except Exception:
            continue
    return matched


def clear_2fa(user: User) -> None:
    user.two_factor_enabled = False
    user.two_factor_secret = None
    user.backup_codes = None
    user.last_totp_step = None


def disable_2fa(db: Session, user: User, pin: str, code: str) -> Optional[int]:
    """Disable 2FA — wajib PIN benar + kode 2FA/backup yang sah. Mengembalikan versi sesi yang baru.

    Return None kalau salah satu salah, tanpa menyebut yang mana; kedua faktor
    selalu diperiksa supaya waktu jawab tidak membocorkan PIN yang benar.
    Backup code tidak perlu dikonsumsi: semua backup code dihapus bersama 2FA.
    """
    if not user.two_factor_enabled:
        raise HTTPException(status_code=400, detail="2FA is not enabled")
    pin_ok = verify_pin(pin, user.pin_hash)
    # Kode yang sudah dipakai (mis. untuk masuk) tidak berlaku lagi (R9).
    code_ok = bool(user.two_factor_secret) and account_security.fresh_totp_step(user, code) is not None
    if not code_ok:
        code_ok = _backup_code_matches(user, code)
    if not (pin_ok and code_ok):
        return None

    account_security.lock_unchanged(db, user)
    clear_2fa(user)
    end_all_sessions(db, user)
    version = account_security.token_version(user)
    db.commit()
    db.refresh(user)
    logger.info("2FA disabled for user=%s", user.id)
    return version


def verify_2fa_for_login(db: Session, user: User, code: str) -> bool:
    """
    Verify TOTP atau backup code saat login flow.
    Backup code di-konsumsi otomatis kalau dipakai.
    """
    if not user.two_factor_enabled or not user.two_factor_secret:
        return True  # 2FA tidak aktif, skip
    if account_security.verify_totp_once(user, code):
        db.commit()  # catat langkah TOTP: kode yang sama tidak bisa dipakai lagi
        return True
    return _verify_and_consume_backup_code(user, code, db)


def create_2fa_challenge_token(user: User) -> str:
    """JWT pendek (5 menit) yang membuktikan user sudah pass step-1 (PIN)."""
    expire = datetime.now(timezone.utc) + timedelta(minutes=CHALLENGE_TOKEN_EXPIRE_MINUTES)
    payload = {
        "sub": user.username,
        "user_id": str(user.id),
        "purpose": "2fa_challenge",
        # PIN diganti di antara dua langkah: langkah kedua ditolak.
        "ver": account_security.token_version(user),
        "exp": expire,
    }
    return jwt.encode(payload, SECRET_KEY, algorithm=ALGORITHM)


def decode_2fa_challenge_token(token: str) -> dict:
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
    except jwt.PyJWTError:
        raise HTTPException(status_code=401, detail="Invalid or expired challenge token")
    if payload.get("purpose") != "2fa_challenge":
        raise HTTPException(status_code=401, detail="Wrong token purpose")
    return payload


def send_password_reset_email(to_email: str, token: str) -> bool:
    reset_link = reset_pin_link(token)
    text = (
        f"Halo,\n\n"
        f"Kamu meminta reset PIN untuk akun {settings.APP_NAME}.\n"
        f"Buka tautan ini untuk mengatur ulang PIN-mu:\n\n{reset_link}\n\n"
        f"Tautan ini berlaku {settings.RESET_TOKEN_EXPIRE_HOURS} jam.\n"
        f"Kalau kamu tidak memintanya, abaikan email ini. PIN-mu tidak berubah."
    )
    html = (
        f"<p>Halo,</p>"
        f"<p>Kamu meminta reset PIN untuk akun <b>{settings.APP_NAME}</b>.</p>"
        f'<p><a href="{reset_link}">Klik di sini untuk reset PIN</a></p>'
        f"<p>Tautan berlaku {settings.RESET_TOKEN_EXPIRE_HOURS} jam.</p>"
    )
    return EmailService.send(to_email, f"Reset PIN {settings.APP_NAME}", text, html)
