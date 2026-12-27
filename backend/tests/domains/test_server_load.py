"""Satu akun atau satu pengunjung tidak bisa menghentikan server untuk semua cabang (SPEC 4.12, T13-04)."""
import asyncio
import json
import threading
import time

import httpx
import pytest
from fastapi import FastAPI

from core.database import DB_SESSION, MAX_REQUEST_SESSIONS, get_db
from core.open_requests import (
    MAX_OPEN_PER_ACCOUNT, MAX_OPEN_REQUESTS, MAX_RUNNING_PER_ACCOUNT, OpenRequestLimitMiddleware,
)
from core.runtime_constants import PUBLIC_BODY_BYTES
from main import app


def _asgi(path="/settings/public", target=app, headers=()):
    """Satu permintaan GET langsung ke aplikasi; mengembalikan (scope, daftar pesan jawabannya)."""
    scope = {
        "type": "http", "asgi": {"version": "3.0"}, "http_version": "1.1", "method": "GET", "scheme": "http",
        "path": path, "raw_path": path.encode(), "query_string": b"", "headers": list(headers),
        "client": ("127.0.0.1", 1), "server": ("test", 80),
    }
    return scope


async def _no_body():
    return {"type": "http.request", "body": b"", "more_body": False}


def test_the_database_connection_is_returned_before_the_answer_is_sent(client, db_session):
    """Pembaca yang lambat menahan jawabannya, bukan koneksi database."""
    events = []

    def session():
        yield db_session
        events.append("koneksi kembali")

    async def send(message):
        events.append(message["type"])

    app.dependency_overrides[get_db] = session
    asyncio.run(app(_asgi(), _no_body, send))

    assert events[:2] == ["koneksi kembali", "http.response.start"]


def test_requests_wait_for_a_session_without_using_the_whole_pool():
    small = FastAPI()
    lock, now, most = threading.Lock(), 0, 0

    def session():
        nonlocal now, most
        with lock:
            now += 1
            most = max(most, now)
        try:
            yield None
        finally:
            with lock:
                now -= 1

    @small.get("/")
    def read(db=DB_SESSION):
        time.sleep(0.02)

    async def crowd():
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=small), base_url="http://test") as http:
            return await asyncio.gather(*(http.get("/") for _ in range(MAX_REQUEST_SESSIONS * 3)))

    small.dependency_overrides[get_db] = session
    answers = asyncio.run(crowd())

    assert {answer.status_code for answer in answers} == {200}
    assert most == MAX_REQUEST_SESSIONS


async def _open(limited, count, headers=()):
    """`count` permintaan yang tidak pernah selesai dibaca, lalu satu lagi. Mengembalikan jawaban yang terakhir."""
    release = asyncio.Event()
    app_ = limited(release)

    async def ignore(message):
        return None

    waiting = [asyncio.create_task(app_(_asgi("/x", headers=headers), _no_body, ignore)) for _ in range(count)]
    await asyncio.sleep(0.01)
    sent = []

    async def keep(message):
        sent.append(message)

    async def one_more(path="/x", headers=headers):
        sent.clear()
        task = asyncio.create_task(app_(_asgi(path, headers=headers), _no_body, keep))
        await asyncio.sleep(0.01)
        if not task.done():
            return None  # diterima, dan masih jalan
        return sent[0]["status"], json.loads(sent[1]["body"])["detail"]["code"]

    return release, waiting, one_more


def _slow(release):
    async def inner(scope, receive, send):
        await release.wait()

    return OpenRequestLimitMiddleware(inner)


def test_one_account_cannot_keep_too_many_requests_open():
    async def run():
        release, waiting, one_more = await _open(_slow, MAX_OPEN_PER_ACCOUNT)
        assert await one_more() == (429, "TERLALU_BANYAK_SEKALIGUS")
        assert await one_more("/health") is None, "pemeriksa server tidak ikut dibatasi"
        release.set()
        await asyncio.gather(*waiting)
        release.clear()
        assert await one_more() is None, "jatahnya kembali setelah permintaannya selesai"
        release.set()

    asyncio.run(run())


def test_one_account_waits_for_its_own_turn_and_leaves_room_for_others():
    """Kalau satu akun bisa memakai semua koneksi database, query lambatnya menghentikan semua cabang."""
    running = []

    async def run():
        release = asyncio.Event()

        async def inner(scope, receive, send):
            running.append(scope["client"][0])
            await release.wait()

        limited = OpenRequestLimitMiddleware(inner)
        mine = [asyncio.create_task(limited(_asgi(), _no_body, None)) for _ in range(MAX_OPEN_PER_ACCOUNT)]
        other = asyncio.create_task(limited({**_asgi(), "client": ("10.0.0.9", 1)}, _no_body, None))
        await asyncio.sleep(0.01)
        now = list(running)
        release.set()
        await asyncio.gather(*mine, other)
        return now

    now = asyncio.run(run())

    assert now.count("127.0.0.1") == MAX_RUNNING_PER_ACCOUNT < MAX_REQUEST_SESSIONS
    assert now.count("10.0.0.9") == 1
    assert len(running) == MAX_OPEN_PER_ACCOUNT + 1, "sisanya jalan setelah gilirannya"


def test_the_whole_server_has_a_limit_too(monkeypatch):
    monkeypatch.setattr("core.open_requests.MAX_OPEN_PER_ACCOUNT", MAX_OPEN_REQUESTS * 2)

    async def run():
        release, waiting, one_more = await _open(_slow, MAX_OPEN_REQUESTS)
        assert await one_more() == (503, "SERVER_PENUH")
        release.set()
        await asyncio.gather(*waiting)

    asyncio.run(run())


@pytest.mark.parametrize(
    "path",
    [
        "/auth/login", "/auth/login/verify-2fa", "/auth/demo-login", "/auth/register-admin",
        "/auth/accept-invite/tautan-undangan", "/auth/forgot-password", "/auth/reset-password/tautan-reset",
    ],
)
def test_pages_without_a_sign_in_only_take_small_bodies(client, path):
    body = json.dumps({"x": [0] * PUBLIC_BODY_BYTES})

    assert client.post(path, content=body, headers={"content-type": "application/json"}).status_code == 413


def test_a_refused_body_is_not_repeated_in_the_answer(admin_client):
    body = {"items": [{"catatan": "x" * 1_000}] * 200}

    refused = admin_client.post("/transactions/", json=body)

    assert refused.status_code == 422
    assert len(refused.json()["detail"]) == 20
    assert len(refused.content) < 5_000
    assert set(refused.json()["detail"][0]) == {"type", "loc", "msg"}
