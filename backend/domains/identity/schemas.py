import re

from pydantic import BaseModel, EmailStr, Field, ConfigDict, StringConstraints, field_validator, model_validator
from typing import Annotated, Literal, Optional
from datetime import datetime
from enum import Enum
from uuid import UUID

from core.images import allowed_image_url
from domains.identity.constants import (
    ROLE_ADMIN,
    ROLE_CASHIER,
    ROLE_INVENTORY_MANAGER,
    ROLE_OWNER,
)


class RoleEnum(str, Enum):
    ADMIN = ROLE_ADMIN
    OWNER = ROLE_OWNER
    INVENTORY_MANAGER = ROLE_INVENTORY_MANAGER
    CASHIER = ROLE_CASHIER

class UserBase(BaseModel):
    username: str = Field(..., description="Username untuk login")
    full_name: Optional[str] = None
    role: RoleEnum = RoleEnum.CASHIER
    store_nbr: Optional[int] = Field(None, description="Nomor toko khusus untuk Cashier")
    email: Optional[str] = None
    phone: Optional[str] = None
    position: Optional[str] = None
    avatar_url: Optional[str] = None


# PIN baru di mana pun dibuat: 4-6 angka ASCII, karena layar masuk hanya punya
# keyboard angka (R9). Aturan per peran dan PIN yang mudah ditebak ada di `pin_policy`.
# PIN yang sedang dipakai (current_pin, pin) tidak diberi pola supaya PIN lama tetap
# bisa dipakai untuk menggantinya.
NEW_PIN_PATTERN = r"^[0-9]{4,6}$"


# Username baru: tanpa spasi. Spasi di ujung dibuang (keyboard HP sering menambahkannya);
# huruf besar diabaikan oleh service. Username lama tidak diperiksa.
NewUsername = Annotated[str, StringConstraints(strip_whitespace=True, pattern=r"^\S+$")]


class UserCreate(UserBase):
    username: NewUsername = Field(..., description="Username untuk login")
    pin: str = Field(..., min_length=4, max_length=6, pattern=NEW_PIN_PATTERN, description="PIN angka 4-6 digit")


class UserUpdate(BaseModel):
    """
    Payload PATCH /auth/users/{id} — admin/owner only.
    Semua field optional; hanya field yg dikirim yang di-update.
    PIN TIDAK bisa diubah via endpoint ini (user pakai /auth/change-password sendiri,
    atau admin trigger /auth/forgot-password flow untuk reset).
    """
    full_name: Optional[str] = None
    role: Optional[RoleEnum] = None
    store_nbr: Optional[int] = Field(
        None, description="Set null untuk admin/owner, wajib untuk cashier/inventory_manager"
    )
    email: Optional[EmailStr] = None
    phone: Optional[str] = None
    position: Optional[str] = None
    avatar_url: Optional[str] = None
    is_active: Optional[bool] = Field(None, description="True=aktif, False=soft-deleted")
    current_pin: Optional[str] = Field(None, max_length=6, description="PIN sendiri, untuk akun pemilik dan admin")
    code: Optional[str] = Field(None, max_length=20, description="Kode 2FA atau kode cadangan kalau 2FA aktif")

    @field_validator("email", mode="before")
    @classmethod
    def _strip_email(cls, value):
        return _blank_to_none(value)

    @field_validator("role", "is_active")
    @classmethod
    def _not_empty(cls, value):
        """Boleh tidak dikirim, tetapi tidak boleh dikosongkan: status kosong lolos dari penonaktifan."""
        if value is None:
            raise ValueError("Tidak boleh kosong")
        return value


SELF_NAME_MAX_LENGTH = 100
SELF_PHONE_MAX_LENGTH = 20
SELF_POSITION_MAX_LENGTH = 100
# Foto kecil sebagai data URL (sekitar 150 KB gambar). SVG tidak diterima.
AVATAR_DATA_URL_MAX_LENGTH = 200_000
_PHONE_CHARS = re.compile(r"^[0-9+\-\s]+$")
_AVATAR_DATA_URL = re.compile(r"^data:image/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$")


def _blank_to_none(value):
    """Teks kosong atau spasi saja disimpan null (kolom email unik)."""
    if isinstance(value, str):
        value = value.strip()
        return value or None
    return value


class SelfProfileUpdate(BaseModel):
    """
    Payload PATCH /auth/me (halaman Profil, R9). Hanya field yang dikirim yang
    diubah. Peran, cabang, username, status, dan 2FA tidak ada di sini, jadi
    tidak bisa diubah sendiri walau dikirim.
    """
    full_name: Optional[str] = Field(None, max_length=SELF_NAME_MAX_LENGTH)
    email: Optional[EmailStr] = None
    phone: Optional[str] = Field(None, max_length=SELF_PHONE_MAX_LENGTH)
    position: Optional[str] = Field(None, max_length=SELF_POSITION_MAX_LENGTH)
    avatar_url: Optional[str] = None
    # Konfirmasi ulang saat email berubah (review keamanan R9). Tidak disimpan:
    # service mengeluarkannya dari field yang diubah.
    current_pin: Optional[str] = Field(None, min_length=4, max_length=6)
    code: Optional[str] = Field(None, min_length=6, max_length=8, description="TOTP 6 angka atau kode cadangan")

    @field_validator("full_name", mode="before")
    @classmethod
    def _name_not_blank(cls, value):
        if value is None:
            # Dikirim null: nama tidak bisa dihapus (field yang tidak dikirim tidak divalidasi).
            raise ValueError("Nama tidak boleh kosong")
        if isinstance(value, str):
            value = value.strip()
            if not value:
                raise ValueError("Nama tidak boleh kosong")
        return value

    @field_validator("avatar_url", mode="before")
    @classmethod
    def _avatar_https_or_small_image(cls, value):
        value = _blank_to_none(value)
        if value is None:
            return value
        if not isinstance(value, str):
            raise ValueError("Foto harus berupa alamat https atau gambar kecil")
        if value.startswith("data:"):
            if len(value) > AVATAR_DATA_URL_MAX_LENGTH or not _AVATAR_DATA_URL.fullmatch(value):
                raise ValueError("Foto harus gambar PNG, JPEG, WebP, atau GIF kecil")
            return value
        return allowed_image_url(value)

    @field_validator("email", "phone", mode="before")
    @classmethod
    def _strip_optional(cls, value):
        return _blank_to_none(value)

    @field_validator("phone")
    @classmethod
    def _phone_digits(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return value
        if not _PHONE_CHARS.fullmatch(value):
            raise ValueError("Nomor HP hanya boleh berisi angka, spasi, +, dan -")
        digits = sum(1 for char in value if "0" <= char <= "9")
        if not 8 <= digits <= 15:
            raise ValueError("Nomor HP harus 8 sampai 15 angka")
        return value


class UserResponse(UserBase):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    is_active: bool
    two_factor_enabled: bool = False


class PinResetLink(BaseModel):
    """Tautan sekali pakai untuk membuat PIN, untuk dikirim ke orangnya."""
    link: str
    expires_at: datetime


class UserUpdated(UserResponse):
    pin_link: Optional[PinResetLink] = Field(
        None, description="Hanya saat kasir atau manajer stok menjadi pemilik atau admin: PIN lamanya mati"
    )


class MeResponse(UserResponse):
    is_demo: bool = Field(False, description="Akun demo untuk pengunjung: tidak bisa mengubah akun (SPEC 4.14)")
    secure_steps: list[Literal["pin", "2fa"]] = Field(
        [], description="Yang harus dibereskan dulu; selama ada isinya, endpoint lain menjawab 403 AKUN_BELUM_AMAN"
    )
    approval_pin: Optional[Literal["set", "missing"]] = Field(
        None, description="PIN persetujuan; kosong untuk peran yang tidak bisa menyetujui"
    )


class DemoLogin(BaseModel):
    role: Literal["owner", "cashier", "inventory_manager"]


class UserListItem(UserResponse):
    """Baris daftar Pengguna (admin/owner): ditambah keadaan masuknya."""
    last_login_at: Optional[datetime] = Field(None, description="Masuk terakhir yang berhasil; null kalau belum pernah")
    login_locked: bool = Field(
        False, description="Terkunci karena terlalu banyak PIN salah, di halaman Masuk atau persetujuan di kasir"
    )
    must_change_pin: bool = Field(False, description="Belum membuat PIN sesuai peran dan aturannya")


class Token(BaseModel):
    access_token: str
    token_type: str
    device_token: Optional[str] = Field(None, description="Disimpan browser, dikirim lagi saat masuk")


class TokenData(BaseModel):
    username: Optional[str] = None
    role: Optional[str] = None
    store_nbr: Optional[int] = None


# ============================================================
# Login Activity (audit trail)
# ============================================================

class LoginStatusEnum(str, Enum):
    SUCCESS = "SUCCESS"
    FAILED = "FAILED"


class LoginActivityRead(BaseModel):
    """Representasi 1 baris audit login utk endpoint /auth/login-history."""
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    user_id: Optional[UUID] = None
    username_attempted: str
    ip_address: Optional[str] = None
    user_agent: Optional[str] = None
    status: LoginStatusEnum
    failure_reason: Optional[str] = None
    timestamp: datetime


# ============================================================
# Invitation (Item #7)
# ============================================================

class InviteCreate(BaseModel):
    """Payload POST /auth/invite-user (admin/owner only)."""
    email: Optional[EmailStr] = Field(None, description="Boleh kosong; undangan dikirim lewat tautannya")
    role: RoleEnum = RoleEnum.CASHIER
    store_nbr: Optional[int] = None
    full_name: Optional[str] = Field(None, max_length=150)
    current_pin: Optional[str] = Field(None, max_length=6, description="PIN sendiri, untuk undangan admin/pemilik")
    code: Optional[str] = Field(None, max_length=20, description="Kode 2FA atau kode cadangan kalau 2FA aktif")

    @field_validator("email", "full_name", mode="before")
    @classmethod
    def _strip_optional(cls, value):
        return _blank_to_none(value)

    @model_validator(mode="after")
    def _name_or_email(self):
        if self.email is None and self.full_name is None:
            raise ValueError("Isi nama pegawai kalau undangannya tanpa email")
        return self


class InviteAccept(BaseModel):
    """Payload POST /auth/accept-invite/{token} (public)."""
    username: NewUsername = Field(..., min_length=3, max_length=50)
    pin: str = Field(..., min_length=4, max_length=6, pattern=NEW_PIN_PATTERN, description="PIN 4-6 digit")


class InviteEmailStatus(str, Enum):
    NONE = "none"  # undangan tanpa email
    NOT_CONFIGURED = "not_configured"  # server belum bisa mengirim email
    QUEUED = "queued"  # diserahkan ke pengirim email; belum tentu sampai


class InviteRead(BaseModel):
    """Output schema utk list / detail invitation."""
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    email: Optional[str] = None
    email_status: InviteEmailStatus
    link: Optional[str] = Field(
        None, description="Tautan untuk dikirim; kosong di daftar untuk undangan pemilik dan admin (minta dengan PIN)"
    )
    role: RoleEnum
    store_nbr: Optional[int] = None
    full_name: Optional[str] = None
    invited_by: Optional[UUID] = None
    inviter_name: Optional[str] = None
    accepted: bool
    accepted_at: Optional[datetime] = None
    expires_at: datetime
    created_at: datetime


class PinConfirmation(BaseModel):
    """PIN sendiri (dan kode kalau 2FA aktif) sebelum hal yang menyangkut akun pemilik atau admin."""
    current_pin: Optional[str] = Field(None, max_length=6)
    code: Optional[str] = Field(None, max_length=20, description="Kode 2FA atau kode cadangan kalau 2FA aktif")


class InviteLink(BaseModel):
    link: str
    expires_at: datetime


class InvitePreview(BaseModel):
    """Output GET /auth/invite-preview/{token} (public): tanpa token dan id."""
    role: RoleEnum
    full_name: Optional[str] = None
    email: Optional[str] = None
    store_nbr: Optional[int] = None
    branch_name: Optional[str] = Field(
        None, description="Nama cabang dari `branches`; null kalau undangan tanpa cabang",
    )
    expires_at: datetime
    inviter_name: str


# ============================================================
# Password Reset (Item #8)
# ============================================================

class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    """Body POST /auth/reset-password/{token}."""
    new_pin: str = Field(..., min_length=4, max_length=6, pattern=NEW_PIN_PATTERN)


class ChangePasswordRequest(BaseModel):
    """Body POST /auth/change-password (authenticated).

    PIN baru harus 4-6 angka ASCII, karena layar masuk hanya punya keyboard
    angka (R9). PIN sekarang tidak dibatasi pola supaya PIN lama tetap bisa
    dipakai untuk menggantinya.
    """
    current_pin: str = Field(..., min_length=4, max_length=6)
    code: Optional[str] = Field(None, max_length=20, description="Kode 2FA atau kode cadangan kalau 2FA aktif")
    new_pin: str = Field(..., min_length=4, max_length=6, pattern=NEW_PIN_PATTERN)


class ApprovalPinRequest(BaseModel):
    """Body POST /auth/approval-pin: PIN persetujuan baru, dikonfirmasi dengan PIN masuk (dan kode 2FA)."""
    new_pin: str = Field(..., pattern=r"^[0-9]{6}$")
    current_pin: str = Field(..., min_length=4, max_length=6)
    code: Optional[str] = Field(None, min_length=6, max_length=8, description="TOTP 6 angka atau kode cadangan")


class GenericMessage(BaseModel):
    message: str


class SessionRenewed(GenericMessage):
    """
    Jawaban perubahan yang mengeluarkan sesi lain (ganti PIN, 2FA): token baru
    untuk sesi yang mengubah. Proxy Next memasangnya sebagai cookie dan tidak
    meneruskannya ke browser.
    """
    access_token: str
    token_type: str = "bearer"
    device_token: str


# ============================================================
# 2FA (Item #10)
# ============================================================

class TwoFactorSetupInitResponse(BaseModel):
    """Step 1: backend kirim secret + QR code ke user."""
    secret: str = Field(..., description="Base32 TOTP secret — JANGAN tampilkan ke user lain")
    otpauth_uri: str = Field(..., description="otpauth:// URI untuk authenticator app")
    qr_code_base64: str = Field(..., description="PNG QR code, base64-encoded (siap pakai di <img src>)")
    issuer: str
    account_name: str
    setup_token: str = Field(
        ..., description="JWT 10 menit (purpose 2fa_setup) berisi kunci ini; wajib dikirim ke /verify"
    )


class TwoFactorVerifyRequest(BaseModel):
    """
    Step 2: setup token dari /init, kode 6 angka dari aplikasi, dan PIN sekarang.
    Kunci hanya diambil dari setup token; `secret` kiriman browser diabaikan.
    """
    setup_token: str = Field(..., min_length=20)
    code: str = Field(..., min_length=6, max_length=6, pattern=r"^[0-9]{6}$")
    pin: str = Field(..., min_length=4, max_length=6)


class TwoFactorEnableResponse(SessionRenewed):
    backup_codes: list[str] = Field(..., description="Simpan baik-baik — 1x display only")


class TwoFactorDisableRequest(BaseModel):
    pin: str = Field(..., min_length=4, max_length=6)
    code: str = Field(..., min_length=6, max_length=8, description="TOTP 6-digit atau backup code 8-char")


class LoginChallengeResponse(BaseModel):
    """Response /auth/login saat 2FA enabled — bukan access_token, tapi challenge."""
    requires_2fa: bool = True
    challenge_token: str = Field(..., description="Short-lived JWT (5 menit) untuk dipakai di /auth/login/verify-2fa")
    message: str = "2FA code required. POST to /auth/login/verify-2fa with challenge_token + code."


class TwoFactorLoginRequest(BaseModel):
    challenge_token: str
    code: str = Field(..., min_length=6, max_length=8)

# ============================================================
# Mirror Mode (Mode Cermin) — server-side session
# ============================================================

class MirrorStartRequest(BaseModel):
    target_role: RoleEnum

class MirrorSessionResponse(BaseModel):
    id: UUID
    actor_user_id: UUID
    actor_role: str
    target_role: str
    started_at: datetime
    expires_at: datetime
