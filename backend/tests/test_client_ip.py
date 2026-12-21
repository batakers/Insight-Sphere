"""IP klien yang dipercaya backend (bug "Batas percobaan login dan IP di riwayat masuk").

Browser tidak pernah memanggil backend langsung; semua lewat route handler Next.
Backend hanya memakai IP browser yang dikirim server Next (`X-Ritma-Client-IP`)
kalau permintaan membawa rahasia proxy yang benar (`X-Ritma-Proxy-Secret`).
Selain itu dipakai IP pengirim TCP. `X-Forwarded-For` dari permintaan tidak
pernah dipercaya.
"""
import logging

import pytest
from starlette.requests import Request

from core import client_ip as client_ip_module
from core.client_ip import CLIENT_IP_HEADER, PROXY_SECRET_HEADER, client_ip, rate_limit_key
from core.config import settings

SECRET = "test-proxy-secret-0123456789abcdef"
PEER = "10.0.0.5"


def _request(headers=None, peer=PEER):
    raw = [(name.lower().encode("latin-1"), value.encode("latin-1")) for name, value in (headers or {}).items()]
    scope = {
        "type": "http",
        "method": "POST",
        "path": "/auth/login",
        "headers": raw,
        "client": (peer, 52000) if peer else None,
    }
    return Request(scope)


@pytest.fixture
def proxy_secret(monkeypatch):
    monkeypatch.setattr(settings, "PROXY_SHARED_SECRET", SECRET)
    return SECRET


@pytest.fixture
def no_proxy_secret(monkeypatch):
    monkeypatch.setattr(settings, "PROXY_SHARED_SECRET", "")


# ------------------------------------------------------------------
# client_ip()
# ------------------------------------------------------------------

def test_forwarded_client_ip_is_used_with_the_right_secret(proxy_secret):
    request = _request({PROXY_SECRET_HEADER: proxy_secret, CLIENT_IP_HEADER: "203.0.113.7"})

    assert client_ip(request) == "203.0.113.7"


def test_ipv6_client_ip_is_normalised(proxy_secret):
    request = _request({PROXY_SECRET_HEADER: proxy_secret, CLIENT_IP_HEADER: " 2001:DB8::0001 "})

    assert client_ip(request) == "2001:db8::1"


@pytest.mark.parametrize("presented", [None, "", "wrong-secret", SECRET + "x", SECRET[:-1]])
def test_wrong_or_missing_secret_ignores_the_forwarded_ip(proxy_secret, presented):
    headers = {CLIENT_IP_HEADER: "203.0.113.7"}
    if presented is not None:
        headers[PROXY_SECRET_HEADER] = presented

    assert client_ip(_request(headers)) == PEER


def test_without_a_configured_secret_the_peer_is_used(no_proxy_secret):
    # Lokal tanpa PROXY_SHARED_SECRET: rahasia kosong dari permintaan pun tidak cocok.
    for presented in ("", "anything"):
        request = _request({PROXY_SECRET_HEADER: presented, CLIENT_IP_HEADER: "203.0.113.7"})
        assert client_ip(request) == PEER


@pytest.mark.parametrize("configured", [False, True])
def test_forged_x_forwarded_for_is_ignored(monkeypatch, configured):
    monkeypatch.setattr(settings, "PROXY_SHARED_SECRET", SECRET if configured else "")
    request = _request({"X-Forwarded-For": "198.51.100.66, 10.0.0.1", "X-Real-IP": "198.51.100.67"})

    assert client_ip(request) == PEER


def test_x_forwarded_for_is_ignored_even_with_the_right_secret(proxy_secret):
    # Rahasia benar tapi tanpa X-Ritma-Client-IP: XFF tetap tidak dibaca.
    request = _request({PROXY_SECRET_HEADER: proxy_secret, "X-Forwarded-For": "198.51.100.66"})

    assert client_ip(request) == PEER


@pytest.mark.parametrize(
    "forwarded",
    ["", "   ", "not-an-ip", "203.0.113.7, 10.0.0.1", "999.1.1.1", "203.0.113.7:443", "fe80::1%eth0"],
)
def test_invalid_forwarded_ip_falls_back_to_the_peer(proxy_secret, forwarded):
    request = _request({PROXY_SECRET_HEADER: proxy_secret, CLIENT_IP_HEADER: forwarded})

    assert client_ip(request) == PEER


def test_request_without_a_peer_still_gets_a_key(no_proxy_secret):
    assert client_ip(_request(peer=None)) == "unknown"


def test_rate_limiter_keys_on_rate_limit_key():
    from core import rate_limit
    from domains.identity import router as identity_router

    assert rate_limit.limiter._key_func is rate_limit_key
    assert identity_router.limiter._key_func is rate_limit_key


# ------------------------------------------------------------------
# Normalisasi IP: IPv4-mapped dilipat, IPv6 dikunci per /64
# ------------------------------------------------------------------

def test_ipv4_mapped_forwarded_ip_is_folded_to_ipv4(proxy_secret):
    request = _request({PROXY_SECRET_HEADER: proxy_secret, CLIENT_IP_HEADER: "::ffff:203.0.113.7"})

    assert client_ip(request) == "203.0.113.7"
    assert rate_limit_key(request) == "203.0.113.7"


def test_ipv4_mapped_peer_is_folded_to_ipv4(no_proxy_secret):
    assert client_ip(_request(peer="::ffff:10.0.0.5")) == "10.0.0.5"


def test_ipv6_keeps_the_full_address_for_audit_but_keys_by_64(proxy_secret):
    a = _request({PROXY_SECRET_HEADER: proxy_secret, CLIENT_IP_HEADER: "2001:db8:1:2:aaaa::1"})
    b = _request({PROXY_SECRET_HEADER: proxy_secret, CLIENT_IP_HEADER: "2001:db8:1:2:bbbb::2"})
    c = _request({PROXY_SECRET_HEADER: proxy_secret, CLIENT_IP_HEADER: "2001:db8:1:3::1"})

    assert client_ip(a) == "2001:db8:1:2:aaaa::1"
    assert rate_limit_key(a) == rate_limit_key(b) == "2001:db8:1:2::/64"
    assert rate_limit_key(c) == "2001:db8:1:3::/64"


def test_ipv6_peer_is_keyed_by_64(no_proxy_secret):
    assert rate_limit_key(_request(peer="2001:db8:9:9::42")) == "2001:db8:9:9::/64"


def test_non_ip_peer_is_kept_as_the_key(no_proxy_secret):
    assert rate_limit_key(_request(peer="testclient")) == "testclient"
    assert rate_limit_key(_request(peer=None)) == "unknown"


# ------------------------------------------------------------------
# Rahasia proxy yang salah dicatat (dibatasi), nilainya tidak pernah
# ------------------------------------------------------------------

@pytest.fixture
def fake_clock(monkeypatch):
    now = {"t": 1000.0}
    monkeypatch.setattr(client_ip_module, "_monotonic", lambda: now["t"])
    monkeypatch.setattr(client_ip_module, "_last_mismatch_warning", None)
    return now


@pytest.mark.parametrize("configured", [True, False])
def test_mismatched_proxy_secret_logs_one_warning_per_interval(monkeypatch, caplog, fake_clock, configured):
    monkeypatch.setattr(settings, "PROXY_SHARED_SECRET", SECRET if configured else "")
    forged = "forged-value-should-not-be-logged"
    request = _request({PROXY_SECRET_HEADER: forged, CLIENT_IP_HEADER: "203.0.113.7"})

    with caplog.at_level(logging.WARNING, logger="core.client_ip"):
        for _ in range(5):
            assert client_ip(request) == PEER
        fake_clock["t"] += client_ip_module.MISMATCH_WARNING_INTERVAL_SECONDS + 1
        client_ip(request)

    warnings = [r for r in caplog.records if r.name == "core.client_ip" and r.levelno == logging.WARNING]
    assert len(warnings) == 2
    assert all(forged not in r.getMessage() and SECRET not in r.getMessage() for r in warnings)
    assert PEER in warnings[0].getMessage()


def test_right_or_absent_secret_logs_nothing(proxy_secret, caplog, fake_clock):
    with caplog.at_level(logging.WARNING, logger="core.client_ip"):
        client_ip(_request({PROXY_SECRET_HEADER: proxy_secret, CLIENT_IP_HEADER: "203.0.113.7"}))
        client_ip(_request({CLIENT_IP_HEADER: "203.0.113.7"}))

    assert [r for r in caplog.records if r.name == "core.client_ip"] == []


# ------------------------------------------------------------------
# Batas per IP di /auth/login (5/menit) lewat endpoint
# ------------------------------------------------------------------

@pytest.fixture
def fresh_login_limit(monkeypatch):
    from domains.identity import router as identity_router
    from domains.identity import service

    # Username tak dikenal tetap memeriksa bcrypt (hash tiruan); pakai yang murah.
    monkeypatch.setattr(service, "_dummy_pin_hash", lambda: "$2b$04$" + "a" * 53)
    identity_router.limiter.reset()
    yield
    identity_router.limiter.reset()


def _attempt(client, n, headers):
    # Username berbeda tiap kali supaya batas per username tidak ikut terpicu.
    return client.post(
        "/auth/login",
        data={"username": f"bucket_probe_{n}", "password": "0000"},
        headers=headers,
    )


def test_two_client_ips_through_the_proxy_get_separate_buckets(client, proxy_secret, fresh_login_limit):
    via_proxy = lambda ip: {PROXY_SECRET_HEADER: proxy_secret, CLIENT_IP_HEADER: ip}  # noqa: E731

    statuses_a = [_attempt(client, n, via_proxy("203.0.113.10")).status_code for n in range(6)]
    first_b = _attempt(client, 100, via_proxy("203.0.113.11")).status_code

    assert statuses_a[:5] == [401] * 5
    assert statuses_a[5] == 429
    assert first_b == 401, "IP lain tidak boleh ikut terblokir"


@pytest.mark.parametrize(
    "spoof",
    [
        lambda ip: {CLIENT_IP_HEADER: ip},
        lambda ip: {PROXY_SECRET_HEADER: "wrong-secret", CLIENT_IP_HEADER: ip},
        lambda ip: {"X-Forwarded-For": ip},
        lambda ip: {"X-Real-IP": ip},
    ],
    ids=["no-secret", "wrong-secret", "x-forwarded-for", "x-real-ip"],
)
def test_spoofed_client_ips_share_the_peer_bucket(client, proxy_secret, fresh_login_limit, spoof):
    statuses = [_attempt(client, n, spoof(f"203.0.113.{20 + n}")).status_code for n in range(6)]

    assert statuses[:5] == [401] * 5
    assert statuses[5] == 429, "IP palsu tidak boleh membuka bucket baru"


def test_ipv6_clients_in_one_64_share_a_bucket(client, proxy_secret, fresh_login_limit):
    via_proxy = lambda ip: {PROXY_SECRET_HEADER: proxy_secret, CLIENT_IP_HEADER: ip}  # noqa: E731

    statuses = [_attempt(client, n, via_proxy(f"2001:db8:5:6::{n + 1:x}")).status_code for n in range(6)]
    other_64 = _attempt(client, 200, via_proxy("2001:db8:5:7::1")).status_code

    assert statuses[:5] == [401] * 5
    assert statuses[5] == 429, "alamat lain di /64 yang sama tidak boleh membuka bucket baru"
    assert other_64 == 401


# ------------------------------------------------------------------
# Rahasia pendek diabaikan; backend tetap menyala tanpa rahasia
# ------------------------------------------------------------------

SHORT_SECRET = "s" * 31
LONG_SECRET = "L" * 32


def test_short_secret_is_ignored_even_when_presented_exactly(monkeypatch):
    monkeypatch.setattr(settings, "PROXY_SHARED_SECRET", SHORT_SECRET)
    request = _request({PROXY_SECRET_HEADER: SHORT_SECRET, CLIENT_IP_HEADER: "203.0.113.7"})

    assert client_ip_module.proxy_secret_configured() is False
    assert client_ip(request) == PEER


def test_secret_of_32_characters_is_used(monkeypatch):
    monkeypatch.setattr(settings, "PROXY_SHARED_SECRET", LONG_SECRET)
    request = _request({PROXY_SECRET_HEADER: LONG_SECRET, CLIENT_IP_HEADER: "203.0.113.7"})

    assert client_ip_module.proxy_secret_configured() is True
    assert client_ip(request) == "203.0.113.7"


def _start_app_and_collect_critical(caplog):
    from fastapi.testclient import TestClient
    from main import app

    with caplog.at_level(logging.INFO, logger="core.client_ip"):
        with TestClient(app) as started:
            assert started.get("/").status_code == 200
    return [r for r in caplog.records if r.name == "core.client_ip" and r.levelno == logging.CRITICAL]


@pytest.mark.parametrize("app_env", ["production", "staging"])
@pytest.mark.parametrize("secret", ["", SHORT_SECRET], ids=["missing", "short"])
def test_production_without_a_usable_secret_starts_and_logs_critical_once(monkeypatch, caplog, app_env, secret):
    monkeypatch.setattr(settings, "APP_ENV", app_env)
    monkeypatch.setattr(settings, "PROXY_SHARED_SECRET", secret)

    critical = _start_app_and_collect_critical(caplog)

    assert len(critical) == 1
    message = critical[0].getMessage()
    assert "PROXY_SHARED_SECRET" in message
    if secret:
        assert secret not in message


def test_production_with_a_long_secret_logs_no_critical(monkeypatch, caplog):
    monkeypatch.setattr(settings, "APP_ENV", "production")
    monkeypatch.setattr(settings, "PROXY_SHARED_SECRET", LONG_SECRET)

    assert _start_app_and_collect_critical(caplog) == []


def test_development_without_a_secret_logs_no_critical(monkeypatch, caplog):
    monkeypatch.setattr(settings, "APP_ENV", "development")
    monkeypatch.setattr(settings, "PROXY_SHARED_SECRET", "")

    assert _start_app_and_collect_critical(caplog) == []
