"""Batas permintaan yang terbuka bersamaan, dari diterima sampai jawabannya selesai dibaca (SPEC 4.12).

Batas per menit di `core.rate_limit` menghitung permintaan yang dimulai, jadi tidak membatasi yang
sengaja dibiarkan terbuka. Di sini satu akun hanya menjalankan beberapa sekaligus dan sisanya menunggu
giliran, jadi query yang lambat atau pembaca yang lambat hanya memperlambat akun itu sendiri.
Halaman terberat (Beranda) mengirim 9 permintaan sekaligus.
"""
from asyncio import Semaphore
from dataclasses import dataclass, field

from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send

from core.rate_limit import account_rate_limit_key

# Di bawah MAX_REQUEST_SESSIONS (core.database): akun lain selalu kebagian koneksi database.
MAX_RUNNING_PER_ACCOUNT = 8
MAX_OPEN_PER_ACCOUNT = 24
MAX_OPEN_REQUESTS = 200


@dataclass
class _Account:
    open: int = 0
    turns: Semaphore = field(default_factory=lambda: Semaphore(MAX_RUNNING_PER_ACCOUNT))


def _refuse(status_code: int, code: str, message: str) -> JSONResponse:
    return JSONResponse({"detail": {"code": code, "message": message}}, status_code, {"Retry-After": "1"})


class OpenRequestLimitMiddleware:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app
        self.accounts: dict[str, _Account] = {}
        self.open = 0

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or scope["path"] == "/health":
            return await self.app(scope, receive, send)
        key = account_rate_limit_key(Request(scope))
        account = self.accounts.get(key) or _Account()
        if account.open >= MAX_OPEN_PER_ACCOUNT:
            refused = _refuse(429, "TERLALU_BANYAK_SEKALIGUS", "Terlalu banyak permintaan sekaligus. Coba lagi.")
            return await refused(scope, receive, send)
        if self.open >= MAX_OPEN_REQUESTS:
            return await _refuse(503, "SERVER_PENUH", "Server sedang penuh. Coba lagi.")(scope, receive, send)
        self.accounts[key] = account
        account.open += 1
        self.open += 1
        try:
            async with account.turns:
                await self.app(scope, receive, send)
        finally:
            self.open -= 1
            account.open -= 1
            if not account.open:
                del self.accounts[key]
