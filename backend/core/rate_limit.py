"""Rate limiter setup terpusat (slowapi).

Limit dipasang **eksplisit per endpoint** sensitif lewat decorator
`@limiter.limit("...")`; angkanya ada di SPEC 4.12. Dihitung per endpoint, bukan
per alamat: `/transactions/by-number/{number}` punya satu jatah untuk semua nomor.

Kunci limit adalah `core.client_ip.rate_limit_key`: IP browser yang dikirim
server Next (hanya dengan rahasia proxy yang benar), atau IP pengirim TCP; IPv6
dikelompokkan per /64. Tanpa
`PROXY_SHARED_SECRET` semua permintaan dari server Next berbagi satu kunci;
batas gagal per username di `/auth/login` tetap berlaku (lihat
`domains.identity.service.login_lock_wait`).

Tidak ada `default_limits` global supaya endpoint non-decorated (CRUD
inventory, sales, dst.) tidak ikut kena 5/min — itu menyebabkan 429 false
positive di pytest dan operasi normal.

Enable/disable runtime: `RATE_LIMIT_ENABLED=0` di env mematikan limiter
sepenuhnya — berguna saat pytest atau debugging lokal.
"""

from __future__ import annotations

import os

import jwt
from fastapi import Request
from slowapi import Limiter

from core.client_ip import rate_limit_key
from core.config import settings

DEFAULT_RATE = "5/minute"


def _enabled() -> bool:
    return os.getenv("RATE_LIMIT_ENABLED", "1") not in {"0", "false", "False"}


# Limit dipasang eksplisit per endpoint via decorator @limiter.limit('...').
# Tidak ada default_limits global — endpoint non-decorated tidak kena limit
# supaya operasi normal (CRUD inventory/sales) tidak 429.
limiter = Limiter(
    key_func=rate_limit_key,
    key_style="endpoint",
    enabled=_enabled(),
)



def account_rate_limit_key(request: Request) -> str:
    """IP dan akun, untuk endpoint setelah login.

    Satu toko berbagi satu alamat internet, jadi pegawainya tidak saling menghabiskan jatah.
    Token yang tidak sah dihitung ke IP-nya saja; endpoint-nya sendiri yang menolaknya.
    """
    address = rate_limit_key(request)
    scheme, _, token = request.headers.get("authorization", "").partition(" ")
    if scheme.lower() != "bearer":
        return address
    try:
        return f"{address}|{jwt.decode(token, settings.SECRET_KEY, algorithms=['HS256']).get('sub')}"
    except jwt.PyJWTError:
        return address


__all__ = ["DEFAULT_RATE", "account_rate_limit_key", "limiter"]
