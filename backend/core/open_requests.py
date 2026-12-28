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
from time import monotonic
from typing import Iterator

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
SEND_SECONDS = 60
MIN_BYTES_PER_SECOND = 10_000  # menambah waktu untuk yang tetap berjalan: jaringan HP yang lambat tidak terputus
PART_BYTES = 64 * 1024  # uvicorn menyimpan satu bagian jawaban utuh di memori sampai dibaca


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
        deadline += len(message.get("body", b"")) / MIN_BYTES_PER_SECOND
        return message

    return receive_in_time


class BodyInTimeMiddleware:
    """Dipasang paling dalam: di luar `BaseHTTPMiddleware`, penolakannya terbungkus dan menjadi galat 400."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        await self.app(scope, _body_in_time(receive) if scope["type"] == "http" else receive, send)


def _parts(message: Message) -> Iterator[Message]:
    body = message.get("body", b"")
    if message["type"] != "http.response.body" or len(body) <= PART_BYTES:
        yield message
        return
    for start in range(0, len(body), PART_BYTES):
        last = start + PART_BYTES >= len(body)
        more = not last or message.get("more_body", False)
        yield {**message, "body": body[start : start + PART_BYTES], "more_body": more}


def _answer_in_time(send: Send, place: ExitStack) -> Send:
    """`place` ditutup begitu jawabannya selesai dikirim atau tidak dibaca. Pekerjaan sesudahnya tidak dihitung."""
    left = float(SEND_SECONDS)  # waktu menunggu pembaca, bertambah setiap ada bagian yang dibaca
    unread = False

    async def send_in_time(message: Message) -> None:
        nonlocal left, unread
        if unread:
            return
        for part in _parts(message):
            started = monotonic()
            try:
                async with asyncio.timeout(left):
                    await send(part)
            except TimeoutError:
                unread = True  # sisanya tidak dikirim, dan uvicorn menutup sambungannya
                return place.close()
            read = len(part.get("body", b"")) / MIN_BYTES_PER_SECOND
            left = min(SEND_SECONDS, left - (monotonic() - started) + read)
        if message["type"] == "http.response.body" and not message.get("more_body", False):
            place.close()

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
            await self.app(scope, receive, _answer_in_time(send, place))

    def _leave(self, key: str, account: _Account, stranger: bool) -> None:
        self.open -= 1
        self.without_session -= stranger
        account.open -= 1
        if not account.open:
            del self.accounts[key]
