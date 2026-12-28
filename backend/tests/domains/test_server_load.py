"""Satu akun atau satu pengunjung tidak bisa menghentikan server untuk semua cabang (SPEC 4.12, T13-04, T14-01)."""
import asyncio
import json
import threading
import time

import httpx
import jwt
import pytest
from fastapi import APIRouter, BackgroundTasks, Body, Depends, FastAPI

from core import health_monitor
from core.config import settings
from core.database import DB_SESSION, MAX_REQUEST_SESSIONS, get_db
from core.heavy_work import HEAVY_WORK
from core.open_requests import (
    MAX_OPEN_PER_ACCOUNT, MAX_OPEN_REQUESTS, MAX_OPEN_WITHOUT_SESSION, MAX_RUNNING_PER_ACCOUNT, PART_BYTES,
    BodyInTimeMiddleware, OpenRequestLimitMiddleware,
)
from core.runtime_constants import PUBLIC_BODY_BYTES
from main import app


def _signed_in(name="kasir"):
    token = jwt.encode({"sub": name}, settings.SECRET_KEY, algorithm="HS256")
    return ((b"authorization", f"Bearer {token}".encode()),)


def _asgi(path="/settings/public", method="GET", headers=()):
    """Scope satu permintaan langsung ke aplikasi."""
    scope = {
        "type": "http", "asgi": {"version": "3.0"}, "http_version": "1.1", "method": method, "scheme": "http",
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
        release, waiting, one_more = await _open(_slow, MAX_OPEN_REQUESTS, _signed_in())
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


def test_visitors_without_a_session_leave_room_for_signed_in_accounts(monkeypatch):
    monkeypatch.setattr("core.open_requests.MAX_OPEN_PER_ACCOUNT", MAX_OPEN_REQUESTS * 2)

    async def run():
        release, waiting, one_more = await _open(_slow, MAX_OPEN_WITHOUT_SESSION)
        assert await one_more() == (503, "SERVER_PENUH")
        forged = ((b"authorization", b"Bearer bukan-sesi"),)
        assert await one_more(headers=forged) == (503, "SERVER_PENUH")
        assert await one_more(headers=_signed_in()) is None, "kasir yang sudah masuk tetap dilayani"
        release.set()
        await asyncio.gather(*waiting)
        release.clear()
        assert await one_more() is None, "jatahnya kembali"
        release.set()

    asyncio.run(run())
    assert MAX_OPEN_WITHOUT_SESSION < MAX_OPEN_REQUESTS


# ---- Isi permintaan dan jawaban yang lambat ----

def _echo():
    small = FastAPI()

    @small.post("/")
    def read(isi: dict = Body()):
        return isi

    small.add_middleware(BodyInTimeMiddleware)
    return small


def _send_slowly(parts, pause, target=None, path="/"):
    """Kirim isinya bagian demi bagian, lalu diam kalau tidak lengkap. Mengembalikan status dan header."""
    async def run():
        left, answer = list(parts), []

        async def receive():
            if not left:
                await asyncio.sleep(60)
            await asyncio.sleep(pause)
            body = left.pop(0)
            return {"type": "http.request", "body": body, "more_body": not body.endswith(b"}")}

        async def send(message):
            answer.append(message)

        scope = _asgi(path, "POST", [(b"content-type", b"application/json")])
        async with asyncio.timeout(5):
            await (target or _echo())(scope, receive, send)
        return answer[0]["status"], dict(answer[0]["headers"])

    return asyncio.run(run())


def test_a_body_that_never_ends_gives_its_place_back(monkeypatch):
    monkeypatch.setattr("core.open_requests.BODY_SECONDS", 0.1)

    for status, headers in (
        _send_slowly([b'{"a"'], 0),
        _send_slowly([b'{"email"'], 0, target=app, path="/auth/forgot-password"),  # lewat semua lapisan aplikasi
    ):
        assert (status, headers[b"connection"]) == (408, b"close")


def test_a_big_body_on_a_slow_connection_gets_more_time(monkeypatch):
    monkeypatch.setattr("core.open_requests.BODY_SECONDS", 0.2)
    monkeypatch.setattr("core.open_requests.MIN_BYTES_PER_SECOND", 100)
    big = [b'{"a": "', *[b"x" * 50] * 4, b'"}']

    assert _send_slowly(big, 0.08)[0] == 200, "0,48 detik, tetapi terus berjalan"
    assert _send_slowly([b'{"a": "', *[b"x"] * 4, b'"}'], 0.08)[0] == 408, "sama lamanya, hampir tanpa isi"


def test_an_answer_nobody_reads_gives_its_place_back(monkeypatch):
    monkeypatch.setattr("core.open_requests.SEND_SECONDS", 0.05)
    finished = []

    async def inner(scope, receive, send):
        for _ in range(3):
            await send({"type": "http.response.body", "body": b"x", "more_body": True})
        finished.append(True)

    async def stuck(message):
        await asyncio.sleep(60)

    async def run():
        limited = OpenRequestLimitMiddleware(inner)
        async with asyncio.timeout(2):
            await limited(_asgi(), _no_body, stuck)
        return limited.open

    assert (asyncio.run(run()), finished) == (0, [True])


def _answers(body, reads):
    """Kirim `body` sebagai satu jawaban; `reads(jumlah bagian)` menunggu di setiap bagian. Mengembalikan bagiannya."""
    parts = []

    async def inner(scope, receive, send):
        await send({"type": "http.response.start", "status": 200, "headers": []})
        await send({"type": "http.response.body", "body": body})

    async def send(message):
        if message["type"] == "http.response.body":
            await reads(len(parts))
            parts.append(message)

    async def run():
        limited = OpenRequestLimitMiddleware(inner)
        async with asyncio.timeout(3):
            await limited(_asgi(), _no_body, send)
        return limited.open

    assert asyncio.run(run()) == 0
    return parts


def test_a_big_answer_leaves_in_small_parts():
    """Uvicorn menyimpan satu bagian utuh di memori sampai dibaca, walau permintaannya sudah selesai dihitung."""
    async def at_once(number):
        return None

    body = bytes(range(256)) * 1_000
    parts = _answers(body, at_once)

    assert b"".join(part["body"] for part in parts) == body
    assert max(len(part["body"]) for part in parts) <= PART_BYTES < len(body)
    assert [part["more_body"] for part in parts] == [True] * (len(parts) - 1) + [False]
    assert [part["body"] for part in _answers(b"", at_once)] == [b""]


def test_an_answer_read_one_drop_at_a_time_is_stopped(monkeypatch):
    """Tiap bagian masih dalam batas waktunya, tetapi semuanya bersama-sama menahan giliran terlalu lama."""
    monkeypatch.setattr("core.open_requests.SEND_SECONDS", 0.2)
    monkeypatch.setattr("core.open_requests.MIN_BYTES_PER_SECOND", PART_BYTES * 100)

    async def drop(number):
        await asyncio.sleep(0.09)

    assert len(_answers(b"x" * PART_BYTES * 20, drop)) < 5


def test_work_after_the_answer_does_not_hold_the_turn():
    """Lupa PIN bekerja lebih lama untuk email yang ada; lamanya tidak boleh terlihat dari giliran berikutnya."""
    small, finished = FastAPI(), []

    async def later():
        await asyncio.sleep(0.5)
        finished.append(True)

    @small.get("/")
    def read(tasks: BackgroundTasks):
        tasks.add_task(later)

    limited = OpenRequestLimitMiddleware(small)

    async def run():
        async def ignore(message):
            return None

        first = [asyncio.create_task(limited(_asgi("/"), _no_body, ignore)) for _ in range(MAX_OPEN_PER_ACCOUNT)]
        await asyncio.sleep(0.3)
        held = (limited.open, len(limited.accounts), len(finished))
        await asyncio.gather(*first)
        return held

    assert asyncio.run(run()) == (0, 0, 0)
    assert len(finished) == MAX_OPEN_PER_ACCOUNT


# ---- Hitungan berat ----

def _routes(routes):
    for route in routes:
        if hasattr(route, "dependant"):
            yield route
        elif getattr(route, "original_router", None) is not None:
            yield from _routes(route.original_router.routes)


def _turns(dependant):
    """Giliran yang diambil satu endpoint, berurutan: hitungan berat atau koneksi database."""
    for part in dependant.dependencies:
        yield from _turns(part)
        if part.call in (HEAVY_WORK.dependency, get_db):
            yield part.call


def test_heavy_work_waits_before_it_holds_a_database_connection():
    """Kalau terbalik, yang menunggu giliran berat memegang semua koneksi, dan seluruh server macet."""
    turns = [(route.path, list(_turns(route.dependant))) for route in _routes(app.routes)]
    heavy = [(path, taken[0]) for path, taken in turns if HEAVY_WORK.dependency in taken]

    assert {"/reporting/export", "/restock", "/inventory/stock/matrix"} <= {path for path, _ in heavy}
    assert [path for path, first in heavy if first is not HEAVY_WORK.dependency] == []


def _shop_with_a_wrong_order(everyone_waits):
    """`/laporan` mengambil koneksi database sebelum giliran berat, `/restok` sebaliknya."""
    small = FastAPI()
    allowed = APIRouter(dependencies=[Depends(lambda db=DB_SESSION: None)])

    @allowed.get("/laporan", dependencies=[HEAVY_WORK])
    async def report():
        return None

    @small.get("/restok", dependencies=[HEAVY_WORK])
    async def restock(db=DB_SESSION):
        await everyone_waits.wait()

    @small.get("/kasir")
    async def till(db=DB_SESSION):
        return None

    def session():
        yield None

    small.include_router(allowed)
    small.dependency_overrides[get_db] = session
    return small


def test_a_wrong_order_ends_in_a_refusal_and_not_in_a_stop(monkeypatch):
    monkeypatch.setattr("core.heavy_work.WAIT_SECONDS", 1)

    async def run():
        everyone_waits = asyncio.Event()
        transport = httpx.ASGITransport(app=_shop_with_a_wrong_order(everyone_waits))
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as http:
            def ask(path, name):
                headers = {key.decode(): value.decode() for key, value in _signed_in(name)}
                return asyncio.create_task(http.get(path, headers=headers))

            others = [ask("/restok", "a")]
            await asyncio.sleep(0.1)
            others.append(ask("/restok", "b"))
            await asyncio.sleep(0.1)
            others += [ask("/laporan", f"c{number}") for number in range(MAX_REQUEST_SESSIONS)]
            await asyncio.sleep(0.1)
            everyone_waits.set()
            async with asyncio.timeout(5):
                till = await ask("/kasir", "kasir")
                return till.status_code, {answer.status_code for answer in await asyncio.gather(*others)}

    till, others = asyncio.run(run())

    assert till == 200
    assert others <= {200, 503}


def test_one_account_has_one_place_in_the_queue_for_heavy_work():
    small, order, running = FastAPI(), [], []

    @small.get("/{name}", dependencies=[HEAVY_WORK])
    async def work(name: str):
        order.append(name)
        running.append(name)
        assert len(running) == 1, "satu per satu untuk seluruh server"
        await everyone_waits.wait()
        running.remove(name)

    everyone_waits = asyncio.Event()

    async def run():
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=small), base_url="http://test") as http:
            tasks = []
            for name in ("ani", "ani", "ani", "ani", "budi"):
                headers = {key.decode(): value.decode() for key, value in _signed_in(name)}
                tasks.append(asyncio.create_task(http.get(f"/{name}", headers=headers)))
            await asyncio.sleep(0.1)
            everyone_waits.set()
            await asyncio.gather(*tasks)

    asyncio.run(run())

    assert order[:3] == ["ani", "budi", "ani"], "Budi tidak menunggu semua permintaan Ani"
    assert len(order) == 5


@pytest.mark.parametrize("method, path", [
    ("GET", "/reporting/templates"), ("GET", "/reporting/dashboard-stats"), ("GET", "/reporting/sales-overview"),
    ("GET", "/reporting/history"), ("POST", "/reporting/export"),
])
def test_every_report_refuses_a_cashier(login_as, method, path):
    body = {"export_type": "SALES", "export_format": "CSV", "period": "week"} if method == "POST" else None

    assert login_as("cashier").request(method, path, json=body).status_code == 403


# ---- Pemeriksa server ----

class _Database:
    """Sesi database palsu yang menghitung pemeriksaan yang berjalan."""
    def __init__(self, seconds=0.0, broken=False):
        self.seconds, self.broken, self.asked = seconds, broken, 0

    def __call__(self):
        return self

    def __enter__(self):
        return self

    def __exit__(self, *_):
        return None

    def execute(self, *_):
        self.asked += 1
        time.sleep(self.seconds)
        if self.broken:
            raise RuntimeError("connection to db.internal failed for user toko")


@pytest.fixture
def health_database(monkeypatch):
    def use(**values):
        fake = _Database(**values)
        monkeypatch.setattr(health_monitor, "RequestSession", fake)
        monkeypatch.setattr(health_monitor, "database_state", health_monitor.DatabaseState())
        return fake

    return use


def test_many_health_checks_ask_the_database_once(client, health_database):
    fake = health_database(seconds=0.05)

    async def crowd():
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as http:
            return await asyncio.gather(*(http.get("/health") for _ in range(100)))

    answers = asyncio.run(crowd())

    assert {answer.status_code for answer in answers} == {200}
    assert fake.asked == 1
    assert client.get("/health").json() == {"api": "healthy", "database": "connected"}
    assert fake.asked == 1, "hasil terakhir masih berlaku"


def test_a_health_check_that_hangs_is_not_reported_as_connected(client, health_database, monkeypatch):
    health_database()
    assert client.get("/health").json()["database"] == "connected"

    state = health_monitor.database_state
    state.checking, state.checked_at = True, health_monitor.monotonic() - health_monitor.CHECK_SECONDS

    assert client.get("/health").json()["database"] == "disconnected"


def test_the_health_check_looks_again_after_a_while(client, health_database, monkeypatch):
    monkeypatch.setattr(health_monitor, "CHECK_SECONDS", 0)
    fake = health_database()
    assert client.get("/health").json()["database"] == "connected"

    fake.broken = True

    assert client.get("/health").json() == {"api": "healthy", "database": "disconnected"}
    assert fake.asked == 2
