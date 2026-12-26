"""Read-only enforcement saat Admin sedang Mode Cermin.

Default: ketika admin punya `mirror_sessions` aktif, semua HTTP write
(POST/PUT/PATCH/DELETE) diblokir dengan 403 supaya Admin tidak melakukan
mutasi atas nama role lain. Hanya endpoint berikut yang tetap diizinkan
agar admin bisa mengakhiri sesi atau mempertahankan auth lifecycle:

  - `/auth/mirror`  (start/stop sesi cermin)
  - `/auth/logout`  (logout cookie)
  - `/auth/refresh` (rotate token)

Untuk mengizinkan write tertentu (opt-in), tambahkan path-nya di
`MIRROR_WRITABLE_PATHS`. Pilihan ini sengaja eksplisit agar review
governance mudah.
"""

from __future__ import annotations

from typing import Iterable

import jwt
from fastapi import Request
from fastapi.concurrency import run_in_threadpool
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import JSONResponse, Response

from core.client_ip import client_ip, client_user_agent
from core.config import settings
from core.database import SessionLocal, get_db
from core.log_filter import hide_tokens
from core.security import read_session
from domains.identity import mirror_service
from domains.identity.constants import ROLE_ADMIN

WRITE_METHODS: frozenset[str] = frozenset({"POST", "PUT", "PATCH", "DELETE"})

MIRROR_ALWAYS_ALLOWED_PATHS: tuple[str, ...] = (
    "/auth/mirror",
    "/auth/logout",
    "/auth/refresh",
)

MIRROR_WRITABLE_PATHS: tuple[str, ...] = ()
"""Path tambahan yang explicit opt-in writable saat mirror aktif."""

MIRROR_READ_ONLY_DETAIL = (
    "Mode Cermin aktif: write request diblokir. "
    "Keluarkan Mode Cermin untuk melakukan perubahan."
)
MIRROR_READ_ONLY_CODE = "MIRROR_READ_ONLY"


def _is_allowed(path: str, allowed: Iterable[str]) -> bool:
    return any(path == prefix or path.startswith(prefix + "/") for prefix in allowed)


def _extract_client_meta(request: Request) -> tuple[str, str | None]:
    """IP tepercaya (`core.client_ip`) & User-Agent. X-Forwarded-For tidak dipercaya."""
    return client_ip(request), client_user_agent(request)


class MirrorReadOnlyMiddleware(BaseHTTPMiddleware):
    """Blokir mutasi server kalau admin sedang impersonate role lain."""

    async def dispatch(self, request: Request, call_next):  # type: ignore[override]
        if request.method not in WRITE_METHODS:
            return await call_next(request)

        path = request.url.path
        if _is_allowed(path, MIRROR_ALWAYS_ALLOWED_PATHS):
            return await call_next(request)
        if _is_allowed(path, MIRROR_WRITABLE_PATHS):
            return await call_next(request)

        auth_header = request.headers.get("authorization") or ""
        if not auth_header.lower().startswith("bearer "):
            return await call_next(request)

        token = auth_header.split(" ", 1)[1].strip()
        if not _claims_admin(token):
            return await call_next(request)

        # Di thread lain, dan koneksinya sudah kembali sebelum permintaannya jalan: kalau tidak,
        # beberapa permintaan lambat menghabiskan koneksi dan menghentikan seluruh server.
        target_role = await run_in_threadpool(_blocked_by_mirror, request, token)
        if target_role is None:
            return await call_next(request)
        return JSONResponse(
            status_code=403,
            content={
                "detail": MIRROR_READ_ONLY_DETAIL,
                "code": MIRROR_READ_ONLY_CODE,
                "target_role": target_role,
            },
        )


def _claims_admin(token: str) -> bool:
    """Saringan murah tanpa database: selain admin tidak punya Mode Cermin."""
    try:
        payload = jwt.decode(token, settings.SECRET_KEY, algorithms=["HS256"])
    except jwt.PyJWTError:
        return False
    return payload.get("role") == ROLE_ADMIN


def _blocked_by_mirror(request: Request, token: str) -> str | None:
    """Peran yang sedang dicerminkan admin ini, setelah upayanya dicatat. None: boleh lanjut."""
    db, close = _open_db_session(request)
    try:
        signed_in = read_session(db, token)
        if signed_in is None:
            return None  # sesi yang sudah berakhir ditolak 401 oleh endpoint-nya
        _, user = signed_in
        session = mirror_service.get_active_session(db, user)
        if session is None:
            return None
        ip_address, user_agent = _extract_client_meta(request)
        mirror_service.record_block_audit(
            db,
            user=user,
            session=session,
            method=request.method,
            path=hide_tokens(request.url.path),
            ip_address=ip_address,
            user_agent=user_agent,
        )
        return session.target_role
    finally:
        close()


__all__ = [
    "MIRROR_ALWAYS_ALLOWED_PATHS",
    "MIRROR_READ_ONLY_CODE",
    "MIRROR_READ_ONLY_DETAIL",
    "MIRROR_WRITABLE_PATHS",
    "MirrorReadOnlyMiddleware",
]


# Keep imports referenced for static analyzers (Response is used in subclassing
# semantics by mypy in some configs).
_ = Response

def _open_db_session(request: Request):
    """Pakai dependency override dari TestClient kalau tersedia."""
    override = request.app.dependency_overrides.get(get_db)
    if override is not None:
        gen = override()
        try:
            session = next(gen)
        except StopIteration:
            session = SessionLocal()
            return session, session.close

        def _close():
            try:
                next(gen)
            except StopIteration:
                return

        return session, _close
    session = SessionLocal()
    return session, session.close
