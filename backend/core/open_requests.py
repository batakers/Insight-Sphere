"""Batas permintaan yang terbuka bersamaan, dari diterima sampai jawabannya selesai dibaca (SPEC 4.12).

Batas per menit di `core.rate_limit` menghitung permintaan yang dimulai, jadi tidak membatasi yang
sengaja dibiarkan terbuka. Di sini satu akun hanya menjalankan beberapa sekaligus dan sisanya menunggu
giliran, jadi query yang lambat atau pembaca yang lambat hanya memperlambat akun itu sendiri.
Halaman terberat (Beranda) mengirim 9 permintaan sekaligus.

Isi permintaan yang tidak kunjung lengkap dan jawaban yang tidak dibaca juga dihentikan, supaya tempatnya kembali.
"""
import asyncio
from asyncio import Semaphore
from contextlib import ExitStack
from dataclasses import dataclass, field

from starlette.exceptions import HTTPException
from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from core.client_ip import rate_limit_key
from core.rate_limit import account_rate_limit_key

# Di bawah MAX_REQUEST_SESSIONS (core.database): akun lain selalu kebagian koneksi database.
MAX_RUNNING_PER_ACCOUNT = 8
MAX_OPEN_PER_ACCOUNT = 24
MAX_OPEN_REQUESTS = 200
MAX_OPEN_WITHOUT_SESSION = 100  # siapa pun bisa membukanya; sisanya selalu ada untuk yang sudah masuk
BODY_SECONDS = 10
MIN_BODY_BYTES_PER_SECOND = 20_000  # berkas impor 4 MB lewat jaringan HP yang lambat tetap sampai
SEND_SECONDS = 60  # untuk satu bagian jawaban, paling besar 64 KB


@dataclass
class _Account:
    open: int = 0
    turns: Semaphore = field(default_factory=lambda: Semaphore(MAX_RUNNING_PER_ACCOUNT))


def _refuse(status_code: int, code: str, message: str) -> JSONResponse:
    return JSONResponse({"detail": {"code": code, "message": message}}, status_code, {"Retry-After": "1"})


def _body_in_time(receive: Receive) -> Receive:
    """Isi permintaan harus lengkap dalam `BODY_SECONDS`, ditambah waktu untuk setiap bagian yang sudah sampai."""
    deadline: float | None = None
    complete = False

    async def receive_in_time() -> Message:
        nonlocal deadline, complete
        if complete:
            return await receive()  # yang ditunggu tinggal sambungannya terputus
        if deadline is None:
            deadline = asyncio.get_running_loop().time() + BODY_SECONDS
        try:
            async with asyncio.timeout_at(deadline):
                message = await receive()
        except TimeoutError:
            raise HTTPException(
                408, {"code": "KIRIMAN_TERLALU_LAMA", "message": "Kirimannya terlalu lama. Coba lagi."},
                {"Connection": "close"},
            ) from None
        complete = not message.get("more_body", False)
        deadline += len(message.get("body", b"")) / MIN_BODY_BYTES_PER_SECOND
        return message

    return receive_in_time


def _answer_in_time(send: Send, place: ExitStack) -> Send:
    """`place` ditutup begitu jawabannya selesai dikirim atau tidak dibaca. Pekerjaan sesudahnya tidak dihitung."""
    async def send_in_time(message: Message) -> None:
        nonlocal unread
        if unread:
            return
        try:
            async with asyncio.timeout(SEND_SECONDS):
                await send(message)
        except TimeoutError:
            unread = True  # sisanya tidak dikirim, dan uvicorn menutup sambungannya
        if unread or (message["type"] == "http.response.body" and not message.get("more_body", False)):
            place.close()

    unread = False
    return send_in_time


class OpenRequestLimitMiddleware:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app
        self.accounts: dict[str, _Account] = {}
        self.open = 0
        self.without_session = 0

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or scope["path"] == "/health":
            return await self.app(scope, receive, send)
        request = Request(scope)
        key = account_rate_limit_key(request)
        stranger = key == rate_limit_key(request)
        account = self.accounts.get(key) or _Account()
        if account.open >= MAX_OPEN_PER_ACCOUNT:
            refused = _refuse(429, "TERLALU_BANYAK_SEKALIGUS", "Terlalu banyak permintaan sekaligus. Coba lagi.")
            return await refused(scope, receive, send)
        if self.open >= MAX_OPEN_REQUESTS or (stranger and self.without_session >= MAX_OPEN_WITHOUT_SESSION):
            return await _refuse(503, "SERVER_PENUH", "Server sedang penuh. Coba lagi.")(scope, receive, send)
        self.accounts[key] = account
        account.open += 1
        self.open += 1
        self.without_session += stranger
        with ExitStack() as place:
            place.callback(self._leave, key, account, stranger)
            await account.turns.acquire()
            place.callback(account.turns.release)
            await self.app(scope, _body_in_time(receive), _answer_in_time(send, place))

    def _leave(self, key: str, account: _Account, stranger: bool) -> None:
        self.open -= 1
        self.without_session -= stranger
        account.open -= 1
        if not account.open:
            del self.accounts[key]
