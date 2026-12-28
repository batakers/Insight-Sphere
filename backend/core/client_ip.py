"""Satu cara tepercaya untuk mengetahui IP klien.

Browser tidak pernah memanggil backend langsung: semua permintaan lewat route
handler Next (`frontend/app/api/*`). Bagi backend, pengirim TCP-nya selalu server
Next, jadi IP browser hanya bisa diketahui dari header yang dikirim server Next.

Aturannya:

- IP browser dari `X-Ritma-Client-IP` hanya dipakai kalau permintaan juga membawa
  rahasia bersama yang benar di `X-Ritma-Proxy-Secret`
  (`settings.PROXY_SHARED_SECRET`, dibandingkan dengan `hmac.compare_digest`),
  dan nilainya alamat IP yang sah.
- Selain itu dipakai IP pengirim TCP (`request.client.host`).
- `X-Forwarded-For` dan `X-Real-IP` dari permintaan tidak pernah dibaca di sini:
  siapa saja bisa mengisinya.
- Tanpa rahasia (default lokal), atau rahasia kurang dari 32 karakter, selalu
  dipakai IP pengirim TCP. Backend tetap menyala; di staging/production
  `report_proxy_secret_status()` mencatat satu pesan CRITICAL saat start.
- Alamat IPv4-mapped (`::ffff:a.b.c.d`) dilipat ke IPv4.

`client_ip()` dipakai untuk riwayat masuk dan audit Mode Cermin (alamat lengkap).
`rate_limit_key()` dipakai rate limiter: sama, tetapi IPv6 dikelompokkan per /64,
karena satu pelanggan biasanya memegang satu /64 utuh.

Permintaan yang membawa `X-Ritma-Proxy-Secret` yang tidak cocok dicatat sebagai
peringatan, paling banyak sekali per `MISMATCH_WARNING_INTERVAL_SECONDS`. Nilai
rahasianya tidak pernah dicatat.

Catatan: uvicorn sendiri (`--proxy-headers`, aktif secara default) menimpa
`request.client` dari `X-Forwarded-For` hanya untuk pengirim di
`FORWARDED_ALLOW_IPS` (default `127.0.0.1,::1`). Jangan set nilai itu ke `*`.
"""

from __future__ import annotations

import hmac
import ipaddress
import logging
import threading
import time

from starlette.requests import Request

from core.config import PRODUCTION_ENV_VALUES, settings
from core.log_filter import hide_tokens

logger = logging.getLogger(__name__)

CLIENT_IP_HEADER = "X-Ritma-Client-IP"
PROXY_SECRET_HEADER = "X-Ritma-Proxy-Secret"
UNKNOWN_CLIENT = "unknown"
MISMATCH_WARNING_INTERVAL_SECONDS = 60
PROXY_SECRET_MIN_LENGTH = 32
IPV6_RATE_LIMIT_PREFIX = 64

# Kolom `login_activities.ip_address` muat 45 karakter (IPv6 terpanjang).
_MAX_IP_LENGTH = 45
MAX_USER_AGENT_LENGTH = 512

_monotonic = time.monotonic
_last_mismatch_warning: float | None = None
_warning_guard = threading.Lock()


def _parse_ip(value: str | None) -> ipaddress.IPv4Address | ipaddress.IPv6Address | None:
    candidate = (value or "").strip()
    if not candidate or "%" in candidate:  # tanpa zona IPv6 (fe80::1%eth0)
        return None
    try:
        address = ipaddress.ip_address(candidate)
    except ValueError:
        return None
    if isinstance(address, ipaddress.IPv6Address) and address.ipv4_mapped is not None:
        return address.ipv4_mapped
    return address if len(str(address)) <= _MAX_IP_LENGTH else None


def _peer_ip(request: Request) -> str:
    host = request.client.host if request.client and request.client.host else None
    if not host:
        return UNKNOWN_CLIENT
    parsed = _parse_ip(host)
    return str(parsed) if parsed else host


def _usable_secret() -> str:
    """`PROXY_SHARED_SECRET` kalau panjangnya cukup; rahasia pendek dianggap tidak ada."""
    secret = settings.PROXY_SHARED_SECRET or ""
    return secret if len(secret) >= PROXY_SECRET_MIN_LENGTH else ""


def proxy_secret_configured() -> bool:
    """Backend bisa memakai IP browser dari server Next (rahasia ada dan cukup panjang)."""
    return bool(_usable_secret())


def report_proxy_secret_status() -> bool:
    """Dipanggil sekali saat start. Return `proxy_secret_configured()`.

    Staging/production tanpa rahasia yang bisa dipakai: satu pesan CRITICAL (nama
    variabel saja, tidak pernah nilainya). Backend tetap menyala dengan IP pengirim.
    """
    if proxy_secret_configured():
        return True
    is_production = settings.APP_ENV.strip().lower() in PRODUCTION_ENV_VALUES
    present = bool(settings.PROXY_SHARED_SECRET)
    if is_production:
        logger.critical(
            "PROXY_SHARED_SECRET is %s: the browser IP sent by the Next server is ignored, so every "
            "user shares one per-IP sign-in limit (the per-username lock still applies). Set the same "
            "value of at least %s characters on the backend and the Next server.",
            "shorter than the minimum and is ignored" if present else "not set",
            PROXY_SECRET_MIN_LENGTH,
        )
    elif present:
        logger.warning(
            "PROXY_SHARED_SECRET is shorter than %s characters and is ignored.",
            PROXY_SECRET_MIN_LENGTH,
        )
    return False


def _warn_mismatch(request: Request) -> None:
    global _last_mismatch_warning
    now = _monotonic()
    with _warning_guard:
        if (
            _last_mismatch_warning is not None
            and now - _last_mismatch_warning < MISMATCH_WARNING_INTERVAL_SECONDS
        ):
            return
        _last_mismatch_warning = now
    logger.warning(
        "Request from %s to %s carried %s that does not match PROXY_SHARED_SECRET "
        "(backend %s); the forwarded client IP was ignored. Check that the backend and "
        "the Next server use the same value. Further warnings are muted for %ss.",
        _peer_ip(request),
        hide_tokens(request.url.path),
        PROXY_SECRET_HEADER,
        "has a secret" if proxy_secret_configured() else "has no usable secret",
        MISMATCH_WARNING_INTERVAL_SECONDS,
    )


def _from_trusted_proxy(request: Request) -> bool:
    presented = request.headers.get(PROXY_SECRET_HEADER)
    if presented is None:
        return False
    secret = _usable_secret()
    if secret and hmac.compare_digest(presented.encode("utf-8"), secret.encode("utf-8")):
        return True
    _warn_mismatch(request)
    return False


def _client_address(request: Request) -> ipaddress.IPv4Address | ipaddress.IPv6Address | str:
    if _from_trusted_proxy(request):
        forwarded = _parse_ip(request.headers.get(CLIENT_IP_HEADER))
        if forwarded:
            return forwarded
    peer = _peer_ip(request)
    return _parse_ip(peer) or peer


def client_user_agent(request: Request) -> str | None:
    """User-Agent untuk riwayat masuk dan audit, dipotong karena isinya bebas dari pengirim."""
    return request.headers.get("user-agent", "")[:MAX_USER_AGENT_LENGTH] or None


def client_ip(request: Request) -> str:
    """IP klien yang dipercaya, lengkap (untuk riwayat masuk dan audit)."""
    return str(_client_address(request))


def rate_limit_key(request: Request) -> str:
    """Kunci rate limit: IP tepercaya, dengan IPv6 dikelompokkan per /64."""
    address = _client_address(request)
    if isinstance(address, ipaddress.IPv6Address):
        return str(ipaddress.ip_network(f"{address}/{IPV6_RATE_LIMIT_PREFIX}", strict=False))
    return str(address)


__all__ = [
    "CLIENT_IP_HEADER",
    "PROXY_SECRET_HEADER",
    "PROXY_SECRET_MIN_LENGTH",
    "UNKNOWN_CLIENT",
    "client_ip",
    "proxy_secret_configured",
    "rate_limit_key",
    "report_proxy_secret_status",
]
