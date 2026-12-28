"""Hitungan yang memuat seluruh barang atau laporan ke memori berjalan satu per satu (SPEC 4.12).

Pada batasnya (10.000 barang di 10 cabang) satu tabel stok butuh sekitar 200 MB, dan server demo hanya
punya 512 MB. Yang menunggu giliran belum memegang koneksi database dan tidak memakai thread.
"""
from asyncio import Semaphore, timeout
from contextlib import AsyncExitStack
from weakref import WeakValueDictionary

from fastapi import Depends, HTTPException, Request

from core.rate_limit import account_rate_limit_key

WAIT_SECONDS = 30  # browser juga berhenti menunggu tabel stok setelah 30 detik
_SERVER = "server"
_turns: WeakValueDictionary[str, Semaphore] = WeakValueDictionary()  # hilang sendiri setelah tidak ada yang memakai


def server_busy() -> HTTPException:
    return HTTPException(
        503, {"code": "SERVER_PENUH", "message": "Server sedang penuh. Coba lagi."}, {"Retry-After": "5"}
    )


async def _one_at_a_time(request: Request):
    """Giliran akunnya sendiri dulu, baru giliran server: satu akun di satu alamat hanya punya satu tempat."""
    async with AsyncExitStack() as held:
        try:
            async with timeout(WAIT_SECONDS):
                for name in (account_rate_limit_key(request), _SERVER):
                    turn = _turns.get(name)
                    if turn is None:
                        turn = _turns[name] = Semaphore(1)
                    await held.enter_async_context(turn)
        except TimeoutError:
            raise server_busy() from None
        yield


# Satu objek untuk semua endpoint. Dipasang lewat `dependencies=[...]` di endpoint, bukan di router, dan sebelum
# apa pun yang membaca database: yang menunggu di sini sambil memegang koneksi bisa menghentikan seluruh server.
HEAVY_WORK = Depends(_one_at_a_time, scope="function")
