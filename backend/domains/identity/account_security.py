"""
Keamanan akun sendiri (review keamanan R9).

Dipisah dari `service.py` supaya aturan sesi dan 2FA ada di satu tempat:

- **Versi sesi.** Access token membawa `ver` (= `users.token_version`). Ganti
  PIN, atur PIN baru dari tautan, serta menyalakan dan mematikan 2FA menaikkan
  versinya, jadi semua sesi lama (juga `/auth/refresh`) ditolak di
  `core.security.get_current_user_payload`. Token tanpa `ver` dihitung 0, jadi
  tidak ada yang keluar saat rilis.
- **TOTP sekali pakai.** Langkah waktu (30 detik) dari kode yang diterima
  disimpan di `users.last_totp_step`. Kode di langkah itu atau sebelumnya
  ditolak, untuk langkah 2FA saat masuk, mematikan 2FA, dan ganti email.
- **Setup token 2FA.** `init` memberi JWT bertanda tangan (`purpose`
  "2fa_setup", `sub`, kunci, 10 menit). `verify` hanya memakai kunci dari token
  itu, untuk user yang sama, ditambah PIN. Kunci kiriman browser diabaikan.
  Token dengan `purpose` bukan sesi (`core.security.is_access_token_payload`).
- **Konfirmasi ulang.** Mengganti email meminta PIN sekarang, ditambah kode
  2FA atau kode cadangan kalau 2FA aktif. Alamat lama dikabari lewat jalur
  email yang sama dengan Lupa PIN.

- **Akun yang belum aman.** PIN yang tidak lagi memenuhi aturan dan admin tanpa
  2FA ditahan di `core.security` sampai dibereskan (`secure_steps`).
- **Perangkat yang dikenal.** Setelah masuk dengan benar, browser menyimpan token
  perangkat (JWT, `purpose` "device"). Percobaan gagalnya dihitung sendiri, jadi
  orang lain yang salah PIN berkali-kali tidak ikut menguncinya.

PIN yang salah di sini (ganti email, aktivasi 2FA) dihitung di batas percobaan
gagal per username (`CONFIRM_FAILURE_REASONS`): router mengunci percobaan
username itu, menolak saat terkunci, dan mencatat kegagalannya.
"""
from __future__ import annotations

import hmac
import logging
import re
from datetime import datetime, timedelta, timezone
from html import escape
from typing import Optional
from uuid import uuid4

import jwt
import pyotp
from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from core.config import settings
from core.email import EmailService
from domains.identity import repository as identity_repo
from domains.identity.constants import ROLE_ADMIN
from domains.identity.models import User

logger = logging.getLogger(__name__)

SECRET_KEY = settings.SECRET_KEY
ALGORITHM = "HS256"

SETUP_TOKEN_PURPOSE = "2fa_setup"
SETUP_TOKEN_EXPIRE_MINUTES = 10
# ±1 langkah (30 detik) untuk jam perangkat yang sedikit meleset.
TOTP_VALID_WINDOW = 1

REAUTH_FAILED_DETAIL = "Re-authentication failed"
SETUP_INVALID_DETAIL = "2FA setup expired or invalid. Start the setup again."
SETUP_PIN_INCORRECT_DETAIL = "PIN incorrect"

# `failure_reason` di riwayat masuk; dihitung di batas percobaan gagal
# (domains.identity.constants.CONFIRM_FAILURE_REASONS).
EMAIL_REAUTH_FAILED_REASON = "email_reauth_failed"
SETUP_PIN_FAILED_REASON = "2fa_setup_failed"


class ReauthFailed(HTTPException):
    """PIN atau kode salah saat ganti email (401, tanpa menyebut bagian mana)."""

    def __init__(self) -> None:
        super().__init__(status_code=status.HTTP_401_UNAUTHORIZED, detail=REAUTH_FAILED_DETAIL)


class EmailTaken(HTTPException):
    """Email dipakai akun lain (409). Dihitung sebagai percobaan gagal, supaya tidak dipakai menebak email orang."""

    def __init__(self) -> None:
        super().__init__(status_code=status.HTTP_409_CONFLICT, detail="Email already registered to another user.")


class SetupPinIncorrect(HTTPException):
    """PIN salah di langkah 2 aktivasi 2FA (401)."""

    def __init__(self) -> None:
        super().__init__(status_code=status.HTTP_401_UNAUTHORIZED, detail=SETUP_PIN_INCORRECT_DETAIL)

_TOTP_CODE = re.compile(r"^[0-9]{6}$")


def _utcnow() -> datetime:
    """Jam untuk langkah TOTP (diganti di test supaya tidak bergantung detik)."""
    return datetime.now(timezone.utc)


# ============================================================
# Versi sesi
# ============================================================

def token_version(user: User) -> int:
    return int(user.token_version or 0)


def session_version_matches(payload: dict, user: User) -> bool:
    """Klaim `ver` token sama dengan versi user. Token tanpa `ver` = 0."""
    raw = payload.get("ver", 0)
    if isinstance(raw, bool) or not isinstance(raw, int):
        return False
    return raw == token_version(user)


def lock_unchanged(db: Session, user: User) -> None:
    """Kunci akunnya sampai commit, sebelum mengubahnya dengan PIN yang sudah diperiksa. 401 kalau PIN, peran, atau
    statusnya berubah sejak `user` dibaca: PIN tadi tidak lagi berlaku untuk akun yang sekarang."""
    version = token_version(user)
    identity_repo.lock_user(db, user.id)
    if token_version(user) != version:
        raise ReauthFailed()


# ============================================================
# Akun yang belum aman
# ============================================================

def secure_steps(user: User) -> list[str]:
    """Yang harus dibereskan sebelum akun ini bisa dipakai: "pin" dan "2fa"."""
    steps = ["pin"] if user.must_change_pin else []
    if user.role == ROLE_ADMIN and not user.two_factor_enabled:
        steps.append("2fa")
    return steps


# ============================================================
# Perangkat yang dikenal
# ============================================================

DEVICE_TOKEN_PURPOSE = "device"
DEVICE_TOKEN_DAYS = 180
DEVICE_TOKEN_MAX_USERS = 10  # satu perangkat kasir dipakai bergantian


def _read_device_token(token: Optional[str]) -> Optional[dict]:
    try:
        payload = jwt.decode(token or "", SECRET_KEY, algorithms=[ALGORITHM])
    except jwt.PyJWTError:
        return None
    return payload if payload.get("purpose") == DEVICE_TOKEN_PURPOSE else None


def known_device_id(token: Optional[str], user: Optional[User]) -> Optional[str]:
    """Id perangkat yang pernah masuk dengan benar ke akun ini, sejak PIN atau haknya terakhir berubah."""
    device = _read_device_token(token)
    if device is None or user is None or device["users"].get(str(user.id)) != token_version(user):
        return None
    return device["device_id"]


def create_device_token(user: User, previous_token: Optional[str], version: int) -> str:
    """Token perangkat ini ditambah `user`. Orang lain yang pernah masuk di sini tetap dikenal."""
    device = _read_device_token(previous_token) or {"device_id": str(uuid4()), "users": {}}
    others = [(user_id, version) for user_id, version in device["users"].items() if user_id != str(user.id)]
    payload = {
        "purpose": DEVICE_TOKEN_PURPOSE,
        "device_id": device["device_id"],
        "users": dict([*others[1 - DEVICE_TOKEN_MAX_USERS:], (str(user.id), version)]),
        "exp": _utcnow() + timedelta(days=DEVICE_TOKEN_DAYS),
    }
    return jwt.encode(payload, SECRET_KEY, algorithm=ALGORITHM)


# ============================================================
# TOTP sekali pakai
# ============================================================

def _matching_step(secret: Optional[str], code: Optional[str]) -> Optional[int]:
    if not secret or not code or not _TOTP_CODE.fullmatch(code):
        return None
    try:
        totp = pyotp.TOTP(secret)
        now_step = totp.timecode(_utcnow())
        for step in range(now_step - TOTP_VALID_WINDOW, now_step + TOTP_VALID_WINDOW + 1):
            if hmac.compare_digest(totp.generate_otp(step), code):
                return step
    except Exception:  # kunci rusak
        return None
    return None


def fresh_totp_step(user: User, code: Optional[str], secret: Optional[str] = None) -> Optional[int]:
    """
    Langkah waktu kode 6 angka untuk `secret` (default kunci user), kalau kodenya
    benar dan lebih baru dari kode terakhir yang dipakai. Tidak mengubah apa pun.
    """
    step = _matching_step(secret or user.two_factor_secret, code)
    if step is None:
        return None
    if user.last_totp_step is not None and step <= user.last_totp_step:
        return None
    return step


def verify_totp_once(user: User, code: Optional[str], secret: Optional[str] = None) -> bool:
    """
    Kode 6 angka untuk `secret` (default kunci user) yang belum pernah dipakai.
    Kode di langkah waktu yang sama atau lebih lama dari kode terakhir ditolak.
    Langkahnya dicatat di user; pemanggil yang commit.
    """
    step = fresh_totp_step(user, code, secret)
    if step is None:
        return False
    user.last_totp_step = step
    return True


# ============================================================
# Setup token 2FA
# ============================================================

def create_2fa_setup_token(user: User, secret: str, expires_delta: Optional[timedelta] = None) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": user.username,
        "user_id": str(user.id),
        "purpose": SETUP_TOKEN_PURPOSE,
        "secret": secret,
        "iat": now,
        "exp": now + (expires_delta or timedelta(minutes=SETUP_TOKEN_EXPIRE_MINUTES)),
    }
    return jwt.encode(payload, SECRET_KEY, algorithm=ALGORITHM)


def read_2fa_setup_token(token: str, user: User) -> str:
    """Kunci dari setup token milik `user`. 400 kalau rusak, kedaluwarsa, atau milik orang lain."""
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
    except jwt.PyJWTError:
        payload = None
    secret = payload.get("secret") if payload else None
    valid = (
        payload is not None
        and payload.get("purpose") == SETUP_TOKEN_PURPOSE
        and payload.get("sub") == user.username
        and payload.get("user_id") == str(user.id)
        and isinstance(secret, str)
        and bool(secret)
    )
    if not valid:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=SETUP_INVALID_DETAIL)
    return secret


# ============================================================
# Konfirmasi ulang untuk ganti email
# ============================================================

def email_change_requested(user: User, payload) -> bool:
    """`PATCH /auth/me` mengganti atau mengosongkan email (beda huruf besar saja bukan perubahan)."""
    from domains.identity import service  # hindari impor melingkar

    if "email" not in payload.model_fields_set:
        return False
    return service.normalize_email(payload.email) != service.normalize_email(user.email)


def require_reauth(db: Session, user: User, pin: Optional[str], code: Optional[str]) -> None:
    """
    PIN sekarang, ditambah kode 2FA (sekali pakai) atau kode cadangan kalau 2FA
    aktif. Gagal karena apa pun dijawab sama: `ReauthFailed` (401) tanpa
    menyebut bagian mana; router mencatatnya di batas percobaan gagal.
    """
    from domains.identity import service  # hindari impor melingkar

    version = token_version(user)
    ok = bool(pin) and service.verify_pin(pin, user.pin_hash)
    if ok and user.two_factor_enabled:
        if verify_totp_once(user, code):
            db.commit()
        else:
            ok = bool(code) and service._verify_and_consume_backup_code(user, code, db)
        # Kodenya langsung disimpan supaya sekali pakai, dan itu melepas antrean akun ini. PIN yang diatur ulang
        # di antaranya tidak boleh tertimpa.
        db.refresh(user)
    if not ok or token_version(user) != version:
        raise ReauthFailed()


def mask_email(email: str) -> str:
    """"sari@example.com" -> "s***@example.com"."""
    local, _, domain = email.partition("@")
    return f"{local[:1]}***@{domain}" if domain else "***"


def send_email_changed_notice(old_email: str, new_email: Optional[str]) -> bool:
    """Kabari alamat lama bahwa email akun diganti (jalur email yang sama dengan Lupa PIN)."""
    app = settings.APP_NAME
    if new_email:
        change = f"Email akun {app} kamu diganti ke {mask_email(new_email)}."
    else:
        change = f"Email akun {app} kamu dihapus."
    advice = (
        "Kalau bukan kamu yang menggantinya, segera minta admin atau pemilik toko "
        "menonaktifkan akunmu dan mengatur ulang PIN."
    )
    text = f"Halo,\n\n{change}\n\n{advice}\n"
    html = f"<p>Halo,</p><p>{escape(change)}</p><p>{advice}</p>"
    return EmailService.send(old_email, f"Email akun {app} diganti", text, html)
