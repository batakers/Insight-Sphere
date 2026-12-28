from datetime import timedelta
from typing import List, Optional
from uuid import UUID, uuid4

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Path, Request, status, Query
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.orm import Session

from core.client_ip import client_ip, client_user_agent
from core.database import DB_SESSION
from core.exceptions import APIException, get_language
from core.rate_limit import account_rate_limit_key, limiter
from core.runtime_constants import PUBLIC_BODY_BYTES
from domains.identity import account_security, mirror_service, service, schemas
from domains.identity.constants import (
    ADMIN_OWNER_ROLES,
    APPROVAL_PIN_REAUTH_FAILED_REASON,
    APPROVER_ROLES,
    CONFIRM_FAILURE_REASONS,
    EMAIL_TAKEN_REASON,
    GRANT_REAUTH_FAILED_REASON,
    AWAITING_CODE_REASON,
    LOGIN_LOCKED_REASON,
    ROLE_ADMIN,
)
from domains.identity.demo import DEMO_ACCOUNTS, forbid_demo_account, is_demo_account
from domains.identity.models import LoginStatus, User
from domains.identity.pin_policy import pin_problem
from core.security import (
    ACCESS_TOKEN_TYPE,
    get_current_user,
    get_current_user_payload,
)

router = APIRouter(prefix="/auth", tags=["auth"])

# Token perangkat dari cookie browser, diteruskan server Next (account_security).
DEVICE_TOKEN_HEADER = "X-Ritma-Device-Token"


# ----------------------------------------------------------------
# Helper: ekstrak IP & User-Agent dari Request
# ----------------------------------------------------------------
def _extract_client_meta(request: Request) -> tuple[str, Optional[str]]:
    """IP & User-Agent untuk riwayat masuk dan audit.

    IP dari `core.client_ip.client_ip`: IP browser hanya kalau dikirim server Next
    dengan rahasia proxy yang benar, selain itu IP pengirim TCP. `X-Forwarded-For`
    dari permintaan tidak dipercaya.
    """
    return client_ip(request), client_user_agent(request)


def _login_locked_error(lang: str, wait: int) -> APIException:
    """429 saat username mencapai batas percobaan gagal; sama untuk akun ada atau tidak."""
    return APIException(
        status.HTTP_429_TOO_MANY_REQUESTS,
        "auth.too_many_attempts",
        lang=lang,
        headers={"Retry-After": str(wait)},
    )


def _begin_confirmation(
    db: Session, user: User, ip_address: Optional[str], user_agent: Optional[str], lang: str
) -> None:
    """Sebelum memeriksa PIN atau kode lagi di sesi yang sudah masuk: antrekan percobaannya, dan
    tolak (429) kalau sudah terlalu sering salah. Pemanggil yang mencatat PIN atau kode yang salah."""
    service.lock_login_attempts(db, user.username)
    db.refresh(user)  # PIN dan langkah TOTP terbaru setelah kunci (R9)
    wait = service.login_lock_wait(db, user.username, CONFIRM_FAILURE_REASONS)
    if wait:
        service.record_login_activity(
            db, username_attempted=user.username, status=LoginStatus.FAILED,
            user_id=user.id, ip_address=ip_address, user_agent=user_agent,
            failure_reason=LOGIN_LOCKED_REASON,
        )
        raise _login_locked_error(lang, wait)


def _require_admin_or_owner_user(current_user: User = Depends(get_current_user)) -> User:
    """Dependency: return User object, raise 403 jika role bukan admin/owner."""
    if current_user.role not in ADMIN_OWNER_ROLES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Requires owner or admin privileges",
        )
    return current_user


def _confirm_grant(
    db: Session, request: Request, actor: User, pin: Optional[str], code: Optional[str], lang: str
) -> None:
    """PIN (dan kode 2FA) sebelum hal yang menyangkut akun admin atau pemilik, supaya layar yang ditinggal
    terbuka tidak cukup untuk membuat atau mengambil alihnya. Yang salah dihitung di batas per username."""
    ip_address, user_agent = _extract_client_meta(request)
    _begin_confirmation(db, actor, ip_address, user_agent, lang)
    try:
        account_security.require_reauth(db, actor, pin, code)
    except account_security.ReauthFailed:
        service.record_login_activity(
            db, username_attempted=actor.username, status=LoginStatus.FAILED,
            user_id=actor.id, ip_address=ip_address, user_agent=user_agent,
            failure_reason=GRANT_REAUTH_FAILED_REASON,
        )
        raise service.grant_refused()


def _signed_in(user: User, request: Request, version: int) -> dict:
    """Token sesi, ditambah token perangkat supaya percobaan gagal dari sini dihitung sendiri.

    `version`: versi akun saat PIN atau kodenya diperiksa. Yang dibaca sesudah commit bisa sudah milik PIN baru dari
    Lupa PIN, dan sesi dari PIN lama lalu ikut hidup.
    """
    device = account_security.create_device_token(user, request.headers.get(DEVICE_TOKEN_HEADER), version)
    return {**_issue_access_token(user, version), "device_token": device}


def _issue_access_token(user: User, version: Optional[int] = None) -> dict:
    access_token_expires = timedelta(minutes=service.ACCESS_TOKEN_EXPIRE_MINUTES)
    token_data = {
        "sub": user.username,
        "uid": str(user.id),
        "role": user.role,
        "store_nbr": user.store_nbr,
        # Bedakan dari challenge 2FA; dicek di core.security.get_current_user_payload.
        "type": ACCESS_TOKEN_TYPE,
        # Versi sesi: naik saat PIN, 2FA, peran, cabang, atau status berubah (account_security).
        "ver": account_security.token_version(user) if version is None else version,
        # Id sesi, supaya Keluar bisa mengakhirinya di server.
        "sid": str(uuid4()),
    }
    access_token = service.create_access_token(
        data=token_data, expires_delta=access_token_expires
    )
    return {"access_token": access_token, "token_type": "bearer"}


@router.post("/login", max_body_size=PUBLIC_BODY_BYTES)
@limiter.limit("5/minute")
def login_for_access_token(
    request: Request,
    form_data: OAuth2PasswordRequestForm = Depends(),
    db: Session = DB_SESSION,
    lang: str = Depends(get_language),
):
    """
    Login step 1: verify username + PIN.

    Response:
    - **2FA disabled**: `{access_token, token_type}` — siap dipakai.
    - **2FA enabled**: `{requires_2fa: true, challenge_token, message}` —
      lanjut POST ke `/auth/login/verify-2fa` dgn challenge_token + TOTP code.
    """
    ip_address, user_agent = _extract_client_meta(request)
    # Percobaan untuk username yang sama diproses satu per satu (Postgres), sampai
    # hasilnya tercatat; tanpa ini percobaan serentak lolos cek kunci bersamaan.
    service.lock_login_attempts(db, form_data.username)
    user = service.get_user_by_username(db, username=form_data.username)
    device_id = account_security.known_device_id(request.headers.get(DEVICE_TOKEN_HEADER), user)

    # Kasus 0: username ini sudah terlalu sering gagal (dari IP mana pun) → 429
    # sebelum PIN diperiksa. Jawabannya sama untuk username yang tidak ada.
    wait = service.login_lock_wait(db, form_data.username, device_id=device_id)
    if wait:
        service.record_login_activity(
            db, username_attempted=form_data.username, status=LoginStatus.FAILED,
            user_id=user.id if user else None, ip_address=ip_address, user_agent=user_agent,
            failure_reason=LOGIN_LOCKED_REASON, device_id=device_id,
        )
        raise _login_locked_error(lang, wait)

    # Kasus 1: user tidak ditemukan. bcrypt tetap dijalankan (hash tiruan) supaya
    # waktu jawab sama dengan PIN salah untuk akun yang ada.
    if not user:
        service.check_pin_against_dummy(form_data.password)
        service.record_login_activity(
            db, username_attempted=form_data.username, status=LoginStatus.FAILED,
            user_id=None, ip_address=ip_address, user_agent=user_agent,
            failure_reason="user_not_found",
        )
        raise APIException(
            status.HTTP_401_UNAUTHORIZED,
            "auth.invalid_credentials",
            lang=lang,
            headers={"WWW-Authenticate": "Bearer"},
        )

    # Kasus 2: PIN salah
    if not service.verify_pin(form_data.password, user.pin_hash):
        service.record_login_activity(
            db, username_attempted=form_data.username, status=LoginStatus.FAILED,
            user_id=user.id, ip_address=ip_address, user_agent=user_agent,
            failure_reason="invalid_pin", device_id=device_id,
        )
        raise APIException(
            status.HTTP_401_UNAUTHORIZED,
            "auth.invalid_credentials",
            lang=lang,
            headers={"WWW-Authenticate": "Bearer"},
        )

    # Kasus 2b: PIN benar tapi akun nonaktif atau dihapus → jawaban sama dengan
    # PIN salah, supaya status akun tidak bisa ditebak.
    if not service.is_user_active(user):
        service.record_login_activity(
            db, username_attempted=form_data.username, status=LoginStatus.FAILED,
            user_id=user.id, ip_address=ip_address, user_agent=user_agent,
            failure_reason="user_inactive", device_id=device_id,
        )
        raise APIException(
            status.HTTP_401_UNAUTHORIZED,
            "auth.invalid_credentials",
            lang=lang,
            headers={"WWW-Authenticate": "Bearer"},
        )

    # Akun lama: PIN-nya hanya bisa dinilai di sini, saat diketik. PIN akun demo memang terbuka.
    user.must_change_pin = not is_demo_account(db, user.username) and bool(pin_problem(user.role, form_data.password))

    # Kasus 3a: sukses + 2FA enabled → return challenge, BUKAN access token
    if user.two_factor_enabled:
        challenge = service.create_2fa_challenge_token(user)
        # Audit: PIN sukses tapi belum lengkap (akan ada SUCCESS row di /verify-2fa)
        service.record_login_activity(
            db, username_attempted=user.username, status=LoginStatus.FAILED,
            user_id=user.id, ip_address=ip_address, user_agent=user_agent,
            failure_reason=AWAITING_CODE_REASON,
        )
        return {
            "requires_2fa": True,
            "challenge_token": challenge,
            "message": "2FA code required. POST to /auth/login/verify-2fa with challenge_token + code.",
        }

    # Kasus 3b: sukses + 2FA disabled → langsung issue access token
    version = account_security.token_version(user)
    service.record_login_activity(
        db, username_attempted=user.username, status=LoginStatus.SUCCESS,
        user_id=user.id, ip_address=ip_address, user_agent=user_agent,
    )
    return _signed_in(user, request, version)


@router.post("/login/verify-2fa", response_model=schemas.Token, max_body_size=PUBLIC_BODY_BYTES)
@limiter.limit("10/minute")
def login_verify_2fa(
    payload: schemas.TwoFactorLoginRequest,
    request: Request,
    db: Session = DB_SESSION,
    lang: str = Depends(get_language),
):
    """Login step 2: tukar challenge_token + TOTP code → access_token.

    Kode salah ikut dihitung di batas percobaan gagal per username, jadi kode
    2FA tidak bisa ditebak dengan menyebar permintaan ke banyak IP.
    """
    ip_address, user_agent = _extract_client_meta(request)

    decoded = service.decode_2fa_challenge_token(payload.challenge_token)
    user = service.get_user_by_username(db, decoded["sub"])
    if user is not None:
        service.lock_login_attempts(db, user.username)
        # Baca ulang setelah kunci: langkah TOTP yang baru dipakai permintaan lain (R9), dan PIN yang baru diganti.
        db.refresh(user)
    # Akun dinonaktifkan setelah PIN benar: dijawab seperti challenge kedaluwarsa,
    # jadi layar masuk kembali ke langkah PIN (yang lalu menjawab "PIN salah").
    # Begitu juga kalau PIN-nya diganti setelah langkah pertama.
    if user is not None and not (
        service.is_user_active(user) and account_security.session_version_matches(decoded, user)
    ):
        raise HTTPException(status_code=401, detail="Invalid or expired challenge token")
    if not user or not user.two_factor_enabled:
        raise HTTPException(status_code=400, detail="2FA flow invalid")

    version = account_security.token_version(user)
    device_id = account_security.known_device_id(request.headers.get(DEVICE_TOKEN_HEADER), user)
    wait = service.login_lock_wait(db, user.username, device_id=device_id)
    if wait:
        service.record_login_activity(
            db, username_attempted=user.username, status=LoginStatus.FAILED,
            user_id=user.id, ip_address=ip_address, user_agent=user_agent,
            failure_reason=LOGIN_LOCKED_REASON, device_id=device_id,
        )
        raise _login_locked_error(lang, wait)

    if not service.verify_2fa_for_login(db, user, payload.code):
        service.record_login_activity(
            db, username_attempted=user.username, status=LoginStatus.FAILED,
            user_id=user.id, ip_address=ip_address, user_agent=user_agent,
            failure_reason="invalid_2fa_code", device_id=device_id,
        )
        raise HTTPException(status_code=401, detail="Invalid 2FA code")

    service.record_login_activity(
        db, username_attempted=user.username, status=LoginStatus.SUCCESS,
        user_id=user.id, ip_address=ip_address, user_agent=user_agent,
    )
    return _signed_in(user, request, version)


@router.post("/demo-login", response_model=schemas.Token, max_body_size=PUBLIC_BODY_BYTES)
@limiter.limit("20/minute")
def demo_login(payload: schemas.DemoLogin, request: Request, db: Session = DB_SESSION):
    """Masuk tanpa PIN sebagai salah satu akun demo (SPEC 4.14). Di database toko jawabannya 404."""
    username = DEMO_ACCOUNTS[payload.role]
    user = service.get_user_by_username(db, username=username) if is_demo_account(db, username) else None
    if user is None or not service.is_user_active(user):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not Found")
    ip_address, user_agent = _extract_client_meta(request)
    service.record_login_activity(
        db, username_attempted=user.username, status=LoginStatus.SUCCESS,
        user_id=user.id, ip_address=ip_address, user_agent=user_agent,
    )
    return _issue_access_token(user)


@router.get("/me", response_model=schemas.MeResponse)
def read_users_me(current_user: User = Depends(get_current_user), db: Session = DB_SESSION):
    me = schemas.MeResponse.model_validate(current_user)
    return me.model_copy(
        update={
            "is_demo": is_demo_account(db, current_user.username),
            "secure_steps": account_security.secure_steps(current_user),
            "approval_pin": (
                None if current_user.role not in APPROVER_ROLES
                else "set" if current_user.approval_pin_hash else "missing"
            ),
        }
    )


@router.patch("/me", response_model=schemas.UserResponse, dependencies=[Depends(forbid_demo_account)])
@limiter.limit("5/minute")
def update_users_me(
    payload: schemas.SelfProfileUpdate,
    request: Request,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_current_user),
    db: Session = DB_SESSION,
    lang: str = Depends(get_language),
):
    """Data diri sendiri. Ganti email butuh PIN (dan kode 2FA, R9); PIN atau kode
    yang salah ikut dihitung di batas percobaan gagal per username."""
    old_email = current_user.email
    ip_address, user_agent = _extract_client_meta(request)
    if account_security.email_change_requested(current_user, payload):
        _begin_confirmation(db, current_user, ip_address, user_agent, lang)
    try:
        user = service.update_self_profile(db, current_user, payload)
    except (account_security.ReauthFailed, account_security.EmailTaken) as error:
        taken = isinstance(error, account_security.EmailTaken)
        service.record_login_activity(
            db, username_attempted=current_user.username, status=LoginStatus.FAILED,
            user_id=current_user.id, ip_address=ip_address, user_agent=user_agent,
            failure_reason=EMAIL_TAKEN_REASON if taken else account_security.EMAIL_REAUTH_FAILED_REASON,
        )
        raise
    # Email diganti (sudah dikonfirmasi dengan PIN): kabari alamat lama.
    if old_email and user.email != old_email and service.normalize_email(old_email) != user.email:
        background_tasks.add_task(account_security.send_email_changed_notice, old_email, user.email)
    return user

# ----------------------------------------------------------------
# Mirror Mode (Mode Cermin) — admin server-side session + audit log
# ----------------------------------------------------------------

@router.get("/mirror", response_model=schemas.MirrorSessionResponse | None)
def get_mirror_session(
    current_user: User = Depends(get_current_user),
    db: Session = DB_SESSION,
):
    """Return active mirror session untuk admin saat ini, atau null."""
    if current_user.role != ROLE_ADMIN:
        return None
    session = mirror_service.get_active_session(db, current_user)
    return mirror_service.serialize(session)

@router.post(
    "/mirror",
    response_model=schemas.MirrorSessionResponse,
    status_code=status.HTTP_201_CREATED,
)
@limiter.limit("10/minute")
def start_mirror_session(
    payload: schemas.MirrorStartRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = DB_SESSION,
):
    """Aktifkan Mode Cermin untuk admin (server-side). Diaudit."""
    ip, user_agent = _extract_client_meta(request)
    session = mirror_service.start_session(
        db,
        user=current_user,
        target_role=payload.target_role.value,
        ip_address=ip,
        user_agent=user_agent,
    )
    return mirror_service.serialize(session)

@router.delete("/mirror", status_code=status.HTTP_204_NO_CONTENT)
def stop_mirror_session(
    current_user: User = Depends(get_current_user),
    db: Session = DB_SESSION,
):
    """Akhiri sesi mirror aktif (idempotent)."""
    mirror_service.end_active_session(db, user=current_user)
    return None


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT, summary="Akhiri sesi ini di server")
def logout(payload: dict = Depends(get_current_user_payload), db: Session = DB_SESSION):
    service.end_session(db, payload)


@router.get(
    "/login-history",
    response_model=List[schemas.LoginActivityRead],
    summary="Riwayat login user yang sedang login (default 10 terakhir)",
)
def read_login_history(
    limit: int = Query(10, ge=1, le=100),
    failed: Optional[bool] = Query(
        None, description="true: yang gagal; false: yang masuk atau PIN-nya benar; kosong: semuanya."
    ),
    current_user: User = Depends(get_current_user),
    db: Session = DB_SESSION,
):
    if is_demo_account(db, current_user.username):
        return []  # akunnya dipakai bersama: isinya IP dan perangkat pengunjung lain
    return service.get_user_login_history(db, user_id=current_user.id, limit=limit, failed=failed)


@router.post(
    "/register-admin",
    max_body_size=PUBLIC_BODY_BYTES,
    response_model=schemas.UserResponse,
    summary="Buat admin pertama (PUBLIC, hanya selama belum ada user sama sekali)",
)
def register_admin(user: schemas.UserCreate, db: Session = DB_SESSION):
    """Bootstrap instalasi baru. Begitu ada satu user, endpoint ini menjawab 403.

    Sebelum perbaikan keamanan 21 Des siapa pun bisa membuat admin lewat sini.
    """
    if user.role.value != ROLE_ADMIN:
        raise HTTPException(status_code=400, detail="Use this endpoint only to create admin")
    return service.bootstrap_first_admin(db, user)


# ============================================================
# USER INVITATION (Item #7)
# ============================================================

@router.post(
    "/invite-user",
    dependencies=[Depends(forbid_demo_account)],
    response_model=schemas.InviteRead,
    status_code=status.HTTP_201_CREATED,
    summary="Buat undangan; jawabannya berisi tautannya, dan email dikirim kalau ada (admin/owner only)",
)
@limiter.limit("10/minute", key_func=account_rate_limit_key)
def invite_user(
    payload: schemas.InviteCreate,
    request: Request,
    background_tasks: BackgroundTasks,
    db: Session = DB_SESSION,
    inviter: User = Depends(_require_admin_or_owner_user),
    lang: str = Depends(get_language),
):
    """Undangan admin atau pemilik meminta PIN pengundangnya (dan kode 2FA)."""
    service.require_admin_for_admin_role(inviter.role, payload.role.value)
    if payload.role.value in ADMIN_OWNER_ROLES:
        _confirm_grant(db, request, inviter, payload.current_pin, payload.code, lang)

    invite = service.create_invite(
        db,
        email=payload.email,
        role=payload.role.value,
        invited_by=inviter.id,
        store_nbr=payload.store_nbr,
        full_name=payload.full_name,
    )
    # Kirim email async via BackgroundTasks (no Celery dependency for MVP)
    if invite.email:
        background_tasks.add_task(
            service.send_invitation_email,
            invite.email, invite.token, invite.full_name,
        )
    return service.invite_details(invite)


@router.get(
    "/invitations",
    response_model=List[schemas.InviteRead],
    summary="List undangan pending (admin/owner only)",
)
def list_invitations(
    limit: int = Query(100, ge=1, le=500),
    db: Session = DB_SESSION,
    actor: User = Depends(_require_admin_or_owner_user),
):
    if is_demo_account(db, actor.username):
        return []  # tautannya bisa dipakai siapa saja untuk membuat akun sungguhan
    invites = service.list_pending_invites(db, limit=limit, viewer_role=actor.role)
    return [service.listed_invite(invite) for invite in invites]


@router.post(
    "/invitations/{invite_id}/link",
    dependencies=[Depends(forbid_demo_account)],
    response_model=schemas.InviteLink,
    summary="Tautan undangan pemilik atau admin yang masih menunggu, setelah PIN sendiri (admin/owner only)",
)
@limiter.limit("10/minute", key_func=account_rate_limit_key)
def show_invitation_link(
    payload: schemas.PinConfirmation,
    request: Request,
    invite_id: UUID = Path(...),
    db: Session = DB_SESSION,
    actor: User = Depends(_require_admin_or_owner_user),
    lang: str = Depends(get_language),
):
    invite = service.find_invite(db, invite_id, actor_role=actor.role)
    _confirm_grant(db, request, actor, payload.current_pin, payload.code, lang)
    return {"link": service.invite_link(invite.token), "expires_at": invite.expires_at}


@router.delete(
    "/invitations/{invite_id}",
    dependencies=[Depends(forbid_demo_account)],
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Cabut undangan yang belum di-accept (admin/owner only)",
)
def revoke_invitation(
    invite_id: UUID = Path(...),
    db: Session = DB_SESSION,
    actor: User = Depends(_require_admin_or_owner_user),
):
    service.revoke_invite(db, invite_id, actor_role=actor.role)
    return None


@router.get(
    "/invite-preview/{token}",
    response_model=schemas.InvitePreview,
    summary="Preview detail undangan sebelum diterima (PUBLIC, no auth)",
)
def preview_invite(
    token: str = Path(..., min_length=10),
    db: Session = DB_SESSION,
):
    """Return metadata undangan (peran, cabang, batas waktu, pengundang) tanpa data sensitif."""
    return service.get_invite_preview(db, token)


@router.post(
    "/accept-invite/{token}",
    max_body_size=PUBLIC_BODY_BYTES,
    response_model=schemas.UserResponse,
    summary="Accept undangan & buat akun (PUBLIC, no auth)",
)
def accept_invitation(
    payload: schemas.InviteAccept,
    token: str = Path(..., min_length=10),
    db: Session = DB_SESSION,
):
    return service.accept_invite(
        db, token=token, username=payload.username, pin=payload.pin,
    )


# ============================================================
# PASSWORD RESET (Item #8)
# ============================================================

def _request_pin_reset(db: Session, email: str) -> None:
    """Jalan setelah jawaban terkirim, jadi koneksinya dikembalikan sendiri di sini."""
    try:
        service.request_pin_reset(db, email)
    finally:
        db.close()


@router.post(
    "/forgot-password",
    max_body_size=PUBLIC_BODY_BYTES,
    response_model=schemas.GenericMessage,
    summary="Request reset PIN via email (PUBLIC, no auth)",
)
@limiter.limit("3/minute")
def forgot_password(
    payload: schemas.ForgotPasswordRequest,
    request: Request,
    background_tasks: BackgroundTasks,
    db: Session = DB_SESSION,
):
    """
    Selalu return success message (anti user-enumeration).
    Akunnya baru dicari setelah jawaban terkirim, dan email dikirim hanya jika akunnya ada.
    """
    background_tasks.add_task(_request_pin_reset, db, payload.email)
    return {"message": "Jika email terdaftar, link reset telah dikirim."}


@router.post(
    "/reset-password/{token}",
    max_body_size=PUBLIC_BODY_BYTES,
    response_model=schemas.GenericMessage,
    summary="Set PIN baru via reset token (PUBLIC, no auth)",
)
def reset_password(
    payload: schemas.ResetPasswordRequest,
    token: str = Path(..., min_length=10),
    db: Session = DB_SESSION,
):
    service.consume_password_reset(db, token=token, new_pin=payload.new_pin)
    return {"message": "PIN berhasil diatur ulang. Silakan login dengan PIN baru."}


@router.post(
    "/change-password",
    dependencies=[Depends(forbid_demo_account)],
    response_model=schemas.SessionRenewed,
    summary="Ubah PIN sendiri (authenticated)",
)
@limiter.limit("5/minute")
def change_password(
    payload: schemas.ChangePasswordRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = DB_SESSION,
    lang: str = Depends(get_language),
):
    """PIN (atau kode, kalau 2FA aktif) yang salah di sini ikut dihitung di batas percobaan gagal per username."""
    ip_address, user_agent = _extract_client_meta(request)
    _begin_confirmation(db, current_user, ip_address, user_agent, lang)
    try:
        account_security.require_reauth(db, current_user, payload.current_pin, payload.code)
    except account_security.ReauthFailed:
        service.record_login_activity(
            db, username_attempted=current_user.username, status=LoginStatus.FAILED,
            user_id=current_user.id, ip_address=ip_address, user_agent=user_agent,
            failure_reason="change_password_invalid_pin",
        )
        raise APIException(status.HTTP_401_UNAUTHORIZED, "auth.pin_incorrect", lang=lang)
    if payload.current_pin == payload.new_pin:
        raise APIException(status.HTTP_400_BAD_REQUEST, "auth.pin_must_differ", lang=lang)
    version = service.update_user_pin(db, current_user, payload.new_pin)
    # Sesi lain keluar; sesi yang mengganti PIN mendapat token versi baru.
    return {"message": "PIN berhasil diubah.", **_signed_in(current_user, request, version)}


@router.post(
    "/approval-pin",
    dependencies=[Depends(forbid_demo_account)],
    response_model=schemas.GenericMessage,
    summary="Buat atau ganti PIN persetujuan sendiri (admin, pemilik, manajer stok)",
)
@limiter.limit("5/minute")
def set_approval_pin(
    payload: schemas.ApprovalPinRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = DB_SESSION,
    lang: str = Depends(get_language),
):
    """PIN ini hanya berlaku di layar kasir (SPEC 4.1). PIN masuk yang salah dihitung seperti di Profil lainnya."""
    if current_user.role not in APPROVER_ROLES:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "This role cannot approve anything.")
    ip_address, user_agent = _extract_client_meta(request)
    _begin_confirmation(db, current_user, ip_address, user_agent, lang)
    try:
        account_security.require_reauth(db, current_user, payload.current_pin, payload.code)
    except account_security.ReauthFailed:
        service.record_login_activity(
            db, username_attempted=current_user.username, status=LoginStatus.FAILED,
            user_id=current_user.id, ip_address=ip_address, user_agent=user_agent,
            failure_reason=APPROVAL_PIN_REAUTH_FAILED_REASON,
        )
        raise
    service.set_approval_pin(db, current_user, payload.new_pin)
    return {"message": "PIN persetujuan disimpan."}


# ============================================================
# 2FA SETUP / DISABLE (Item #10)
# ============================================================

@router.post(
    "/2fa/setup/init",
    dependencies=[Depends(forbid_demo_account)],
    response_model=schemas.TwoFactorSetupInitResponse,
    summary="Step 1: generate TOTP secret + QR code (belum aktif sampai diverifikasi)",
)
def two_factor_setup_init(
    current_user: User = Depends(get_current_user),
):
    return service.setup_2fa_init(current_user)


@router.post(
    "/2fa/setup/verify",
    dependencies=[Depends(forbid_demo_account)],
    response_model=schemas.TwoFactorEnableResponse,
    summary="Step 2: verify TOTP code & enable 2FA. Return backup codes (1x display).",
)
@limiter.limit("5/minute")
def two_factor_setup_verify(
    payload: schemas.TwoFactorVerifyRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = DB_SESSION,
    lang: str = Depends(get_language),
):
    """Kunci hanya dari setup token, ditambah PIN (R9). PIN salah ikut dihitung
    di batas percobaan gagal per username."""
    ip_address, user_agent = _extract_client_meta(request)
    _begin_confirmation(db, current_user, ip_address, user_agent, lang)
    try:
        backup_codes, version = service.setup_2fa_verify(
            db, current_user, setup_token=payload.setup_token, code=payload.code, pin=payload.pin,
        )
    except account_security.SetupPinIncorrect:
        service.record_login_activity(
            db, username_attempted=current_user.username, status=LoginStatus.FAILED,
            user_id=current_user.id, ip_address=ip_address, user_agent=user_agent,
            failure_reason=account_security.SETUP_PIN_FAILED_REASON,
        )
        raise
    return {
        "message": "2FA enabled. Simpan backup codes berikut di tempat aman — tidak ditampilkan ulang.",
        "backup_codes": backup_codes,
        **_signed_in(current_user, request, version),
    }


@router.post(
    "/2fa/disable",
    dependencies=[Depends(forbid_demo_account)],
    response_model=schemas.SessionRenewed,
    summary="Disable 2FA (wajib verify PIN + valid TOTP/backup code)",
)
@limiter.limit("5/minute")
def two_factor_disable(
    payload: schemas.TwoFactorDisableRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = DB_SESSION,
    lang: str = Depends(get_language),
):
    """PIN atau kode salah dijawab sama dan ikut dihitung di batas per username."""
    ip_address, user_agent = _extract_client_meta(request)
    _begin_confirmation(db, current_user, ip_address, user_agent, lang)
    version = service.disable_2fa(db, current_user, pin=payload.pin, code=payload.code)
    if version is None:
        service.record_login_activity(
            db, username_attempted=current_user.username, status=LoginStatus.FAILED,
            user_id=current_user.id, ip_address=ip_address, user_agent=user_agent,
            failure_reason="2fa_disable_failed",
        )
        raise APIException(status.HTTP_401_UNAUTHORIZED, "auth.pin_or_2fa_invalid", lang=lang)
    # Sesi lain keluar; sesi yang mematikan 2FA mendapat token versi baru (R9).
    return {"message": "2FA berhasil dinonaktifkan.", **_signed_in(current_user, request, version)}


# ============================================================
# USER MANAGEMENT (ADR-005) — admin/owner only
# ============================================================

@router.get(
    "/users",
    response_model=List[schemas.UserListItem],
    summary="List semua users dengan filter (admin/owner only)",
)
def list_users_endpoint(
    is_active: Optional[bool] = Query(None, description="Filter status aktif"),
    role: Optional[schemas.RoleEnum] = Query(None, description="Filter by role"),
    store_nbr: Optional[int] = Query(None, description="Filter by store number"),
    search: Optional[str] = Query(
        None, min_length=1, max_length=100, description="Cari username atau full_name (case-insensitive)"
    ),
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=500),
    db: Session = DB_SESSION,
    actor: User = Depends(_require_admin_or_owner_user),
):
    """
    List users dengan filter opsional + pagination.
    Sorted by `created_at` desc (newest first).

    Default `is_active=None` → return semua users termasuk yang sudah soft-deleted.
    UI sebaiknya default pass `is_active=true` kecuali ada toggle "tampilkan nonaktif".
    Akun demo hanya melihat sesama akun demo (SPEC 4.14).
    """
    role_str = role.value if role else None
    users = service.list_users(
        db,
        is_active=is_active,
        role=role_str,
        store_nbr=store_nbr,
        search=search,
        skip=skip,
        limit=limit,
        usernames=DEMO_ACCOUNTS.values() if is_demo_account(db, actor.username) else None,
    )
    return service.with_login_state(db, users)


@router.patch(
    "/users/{user_id}",
    dependencies=[Depends(forbid_demo_account)],
    response_model=schemas.UserUpdated,
    summary="Update field user (admin/owner only). PIN tidak bisa diubah di sini.",
)
@limiter.limit("30/minute", key_func=account_rate_limit_key)
def update_user_endpoint(
    payload: schemas.UserUpdate,
    request: Request,
    background_tasks: BackgroundTasks,
    user_id: UUID = Path(..., description="UUID user yang akan di-update"),
    db: Session = DB_SESSION,
    actor: User = Depends(_require_admin_or_owner_user),
    lang: str = Depends(get_language),
):
    """
    Partial update user. Hanya field yang dikirim yang berubah.

    Guardrails:
    - User tidak boleh mengubah role-nya sendiri (mencegah lock-out).
    - User tidak boleh deactivate akun-nya sendiri.
    - Role `cashier` / `inventory_manager` wajib punya `store_nbr`.
    - Email yang di-update harus unik.
    - Pemilik tidak bisa memberi peran admin, mengubah akun admin, atau mengubah email dan
      peran pemilik lain (403 `ADMIN_ONLY`).
    - Mengubah peran atau email, dan mengaktifkan kembali, akun admin atau pemilik meminta PIN
      sendiri (dan kode 2FA). Begitu juga menjadikan seseorang admin atau pemilik.
    - Kasir atau manajer stok yang menjadi admin atau pemilik kehilangan PIN lamanya; `pin_link` di
      jawaban ini adalah tautan sekali pakai untuk membuat PIN barunya.
    - Email yang diganti dikabarkan ke alamat lama.
    """
    target = service.get_user_by_id(db, user_id)
    old_email = target.email if target else None
    old_role = target.role if target else None
    confirmed = target is not None and service.needs_confirmation(actor, target, payload)
    if confirmed:
        _confirm_grant(db, request, actor, payload.current_pin, payload.code, lang)
    user = service.update_user(db, user_id=user_id, payload=payload, actor=actor, confirmed=confirmed)
    if old_email and user.email != old_email:
        background_tasks.add_task(account_security.send_email_changed_notice, old_email, user.email)
    answer = schemas.UserUpdated.model_validate(user)
    if confirmed and service.gains_full_access(old_role, user.role):
        answer.pin_link = service.pin_link(service.create_password_reset(db, user, issued_by=actor))
    return answer


@router.delete(
    "/users/{user_id}",
    dependencies=[Depends(forbid_demo_account)],
    response_model=schemas.UserResponse,
    summary="Soft-delete user (set is_active=False). Idempotent.",
)
def soft_delete_user_endpoint(
    user_id: UUID = Path(..., description="UUID user yang akan di-nonaktifkan"),
    db: Session = DB_SESSION,
    actor: User = Depends(_require_admin_or_owner_user),
):
    """
    Soft-delete user — preserve FK ke `login_activities`, `transactions`, `stock_movements`.

    Untuk reactivate user yang sudah soft-deleted, pakai `PATCH /auth/users/{id}` dengan
    body `{"is_active": true}`.

    Guardrails:
    - Tidak boleh soft-delete diri sendiri.
    - Pemilik tidak bisa menonaktifkan akun admin (403 `ADMIN_ONLY`).
    - Idempotent: user yang sudah inactive → no-op, return user apa adanya.
    """
    return service.soft_delete_user(db, user_id=user_id, actor=actor)


@router.post(
    "/users/{user_id}/unlock-login",
    dependencies=[Depends(forbid_demo_account)],
    response_model=schemas.GenericMessage,
    summary="Buka kunci percobaan masuk seorang pengguna (admin/owner only). Diaudit.",
)
@limiter.limit("10/minute")
def unlock_login_endpoint(
    request: Request,
    user_id: UUID = Path(..., description="UUID user yang kuncinya dibuka"),
    db: Session = DB_SESSION,
    actor: User = Depends(_require_admin_or_owner_user),
):
    """Kosongkan hitungan percobaan gagal (mis. akun dikunci orang lain dengan PIN salah).
    """
    target = service.get_user_by_id(db, user_id)
    if target is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    ip_address, user_agent = _extract_client_meta(request)
    service.unlock_login(db, actor=actor, target=target, ip_address=ip_address, user_agent=user_agent)
    return {"message": "Kunci masuk dibuka."}


@router.post(
    "/users/{user_id}/reset-pin-link",
    dependencies=[Depends(forbid_demo_account)],
    response_model=schemas.PinResetLink,
    status_code=status.HTTP_201_CREATED,
    summary="Tautan reset PIN untuk pegawai tanpa email (admin/owner only). Diaudit.",
)
def create_pin_reset_link_endpoint(
    request: Request,
    payload: Optional[schemas.PinConfirmation] = None,
    user_id: UUID = Path(..., description="UUID pegawai yang PIN-nya direset"),
    db: Session = DB_SESSION,
    actor: User = Depends(_require_admin_or_owner_user),
    lang: str = Depends(get_language),
):
    """Untuk pemilik atau admin yang belum membuat PIN pertamanya, tautannya meminta PIN sendiri."""
    target = service.get_user_by_id(db, user_id)
    if target is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    service.require_pin_link_allowed(actor, target)
    confirmed = target.role in ADMIN_OWNER_ROLES
    if confirmed:
        payload = payload or schemas.PinConfirmation()
        _confirm_grant(db, request, actor, payload.current_pin, payload.code, lang)
    ip_address, user_agent = _extract_client_meta(request)
    reset = service.create_pin_reset_link(
        db, actor=actor, target=target, confirmed=confirmed, ip_address=ip_address, user_agent=user_agent,
    )
    return service.pin_link(reset)
