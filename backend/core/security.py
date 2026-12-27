from typing import List, Optional

import jwt
from fastapi import HTTPException, Request, Security, status, Depends
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from sqlalchemy.orm import Session
from core.database import DB_SESSION
from core.config import settings
from domains.identity.constants import ADMIN_OWNER_ROLES, STORE_SCOPED_ROLES

oauth2_scheme = HTTPBearer()
SECRET_KEY = settings.SECRET_KEY
ALGORITHM = "HS256"

# Klaim `type` di access token (sejak R3). Token lama tanpa klaim ini tetap
# diterima; token lain (challenge 2FA dengan `purpose`, atau `type` selain
# "access") bukan sesi.
ACCESS_TOKEN_TYPE = "access"


# Yang masih bisa dipakai akun yang PIN atau 2FA-nya belum dibereskan (SPEC 4.12).
OPEN_WHILE_SECURING = {
    ("GET", "/auth/me"),
    ("POST", "/auth/logout"),
    ("POST", "/auth/change-password"),
    ("POST", "/auth/2fa/setup/init"),
    ("POST", "/auth/2fa/setup/verify"),
}


def is_access_token_payload(payload: dict) -> bool:
    """True hanya untuk access token: tanpa `purpose`, dan `type` kosong atau "access"."""
    if "purpose" in payload:
        return False
    return payload.get("type", ACCESS_TOKEN_TYPE) == ACCESS_TOKEN_TYPE


def _credentials_error() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )


def read_session(db: Session, token: str) -> Optional[tuple]:
    """(payload, user) dari token sesi yang masih berlaku, atau None: token rusak atau bukan
    access token (mis. challenge atau setup 2FA), user-nya sudah tidak ada, nonaktif, atau
    dihapus, versinya lebih lama dari `users.token_version`, atau sudah keluar."""
    from domains.identity import account_security, repository, service

    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
    except jwt.PyJWTError:
        return None
    if not is_access_token_payload(payload):
        return None
    username = payload.get("username") or payload.get("sub")
    user = service.get_user_by_username(db, username=username) if username else None
    if user is None or not service.is_user_active(user):
        return None
    # Username bisa dipakai lagi setelah akunnya dihapus (data demo setiap malam), jadi sesi terikat
    # ke id akunnya. Token dari sebelum klaim ini ada tetap diterima sampai kedaluwarsa.
    if payload.get("uid", str(user.id)) != str(user.id):
        return None
    # Sesi dari sebelum PIN atau 2FA diganti (review keamanan R9). Token tanpa
    # `ver` dihitung versi 0.
    if not account_security.session_version_matches(payload, user):
        return None
    session_id = payload.get("sid")
    if session_id and repository.is_session_revoked(db, session_id):
        return None
    return payload, user


def get_current_user_payload(
    request: Request,
    credentials: HTTPAuthorizationCredentials = Security(oauth2_scheme),
    db: Session = DB_SESSION,
):
    """Payload sesi yang sah. Raise 401 kalau sesinya tidak berlaku (`read_session`).
    Raise 403 `AKUN_BELUM_AMAN` selama PIN wajib diganti atau 2FA admin belum nyala.

    Peran dan cabangnya selalu dari tabel users, bukan dari token (SPEC 4.12)."""
    from domains.identity import account_security

    session = read_session(db, credentials.credentials)
    if session is None:
        raise _credentials_error()
    payload, user = session
    if (request.method, request.url.path) not in OPEN_WHILE_SECURING and account_security.secure_steps(user):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"code": "AKUN_BELUM_AMAN", "message": "Ganti PIN atau nyalakan 2FA dulu."},
        )
    db.info["viewer"] = user.username  # dibaca `domains.identity.names`
    return {**payload, "role": user.role, "store_nbr": user.store_nbr}

def require_roles(allowed_roles: List[str]):
    def role_checker(payload: dict = Depends(get_current_user_payload)):
        user_role = payload.get("role")
        if user_role not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Operation not permitted for role: {user_role}"
            )
        return payload
    return role_checker

def require_owner_or_admin(payload: dict = Depends(get_current_user_payload)):
    user_role = payload.get("role")
    if user_role not in ADMIN_OWNER_ROLES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Requires owner or admin privileges"
        )
    return payload

def require_store_access(store_nbr: int, payload: dict):
    """Direct callable function to check store access (not a Depends factory)."""
    user_role = payload.get("role")
    user_store_nbr = payload.get("store_nbr")
    
    if user_role in ADMIN_OWNER_ROLES:
        return
        
    if user_store_nbr is not None and int(user_store_nbr) == store_nbr:
        return
        
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="Akses Ditolak. Anda hanya bisa mengakses data untuk cabang (store) Anda sendiri."
    )


def resolve_store_scope(store_nbr: Optional[int], payload: dict) -> Optional[int]:
    """
    Aturan toko untuk endpoint baca (pola `list_stock`): admin/owner bebas memilih toko
    (None = semua toko); role cabang memakai `store_nbr` di JWT bila query kosong;
    toko lain ditolak 403 oleh `require_store_access`. Mengembalikan store_nbr efektif.
    """
    if payload.get("role") in STORE_SCOPED_ROLES and store_nbr is None:
        own_store_nbr = payload.get("store_nbr")
        store_nbr = int(own_store_nbr) if own_store_nbr is not None else None
    require_store_access(store_nbr, payload)
    return store_nbr

def get_current_user(payload: dict = Depends(get_current_user_payload), db: Session = DB_SESSION):
    from domains.identity import service
    username = payload.get("username") or payload.get("sub")
    if not username:
        raise HTTPException(status_code=401, detail="Invalid auth credentials")
    user = service.get_user_by_username(db, username=username)
    if not user or not service.is_user_active(user):
        raise _credentials_error()
    return user
