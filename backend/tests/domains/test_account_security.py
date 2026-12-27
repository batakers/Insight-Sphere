"""Review keamanan R9: perubahan akun sendiri yang bisa dipakai pencuri sesi.

1. Mengganti email lewat `PATCH /auth/me` meminta PIN sekarang (dan kode 2FA
   kalau aktif), lalu mengabari alamat lama. Tanpa itu, pencuri sesi bisa
   mengganti email lalu memakai Lupa PIN.
2. Aktivasi 2FA memakai setup token bertanda tangan dari `init` (berisi kunci,
   10 menit) dan PIN. Kunci kiriman browser diabaikan.
3. Setiap access token membawa `ver` (= `users.token_version`). Ganti PIN, atur
   PIN baru dari tautan, serta menyalakan dan mematikan 2FA menaikkan versinya,
   jadi sesi lama ditolak 401. Yang mengubah dapat
   token baru di jawabannya.
4. Kode TOTP yang sudah dipakai tidak bisa dipakai lagi (langkah waktu terakhir
   disimpan di `users.last_totp_step`), dan kode cadangan hanya sekali pakai.
5. Validasi data diri: nama tidak boleh null, `position` dan `avatar_url`
   dibatasi, email disimpan huruf kecil dan unik tanpa beda huruf besar,
   PIN 4-6 angka di semua tempat PIN dibuat.
"""
from datetime import datetime, timedelta, timezone

import jwt
import pyotp
import pytest
from pydantic import ValidationError
from sqlalchemy.exc import IntegrityError

from core.config import settings
from core.email import EmailService
from core.security import ALGORITHM, SECRET_KEY
from domains.identity import account_security, service
from domains.identity.models import User
from domains.identity.schemas import InviteAccept, RoleEnum, UserCreate
from domains.identity.constants import CONFIRM_FAILURE_REASONS
from tests.conftest_values import LOGIN_FAILURE_LIMIT
from tests.factories import counted_failures

PIN = "482615"
NEW_PIN = "135790"
REAUTH_DETAIL = "Re-authentication failed"


@pytest.fixture(autouse=True)
def _reset_login_rate_limit():
    """Login dibatasi 5/menit per IP; test di sini memanggilnya berkali-kali."""
    from domains.identity import router as identity_router

    identity_router.limiter.reset()
    yield
    identity_router.limiter.reset()


@pytest.fixture()
def sent_mail(monkeypatch):
    """Email yang dikirim lewat jalur yang sama dengan Lupa PIN."""
    outbox = []

    def fake_send(to_email, subject, body_text, body_html=None):
        outbox.append({"to": to_email, "subject": subject, "text": body_text})
        return True

    monkeypatch.setattr(EmailService, "send", staticmethod(fake_send))
    return outbox


def _make_user(db_session, username, *, email=None, two_factor_secret=None):
    user = service.create_user(
        db_session,
        UserCreate(username=username, pin=PIN, role=RoleEnum.OWNER, full_name=username.title(), email=email),
    )
    if two_factor_secret:
        user.two_factor_secret = two_factor_secret
        user.two_factor_enabled = True
        db_session.commit()
    return user


def _bearer(token):
    return {"Authorization": f"Bearer {token}"}


def _login(client, username, pin=PIN):
    response = client.post("/auth/login", data={"username": username, "password": pin})
    assert response.status_code == 200, response.text
    return response.json()


def _verify_code(client, username, code):
    """Masuk dengan PIN, lalu langkah 2FA dengan `code`."""
    challenge = _login(client, username)["challenge_token"]
    return client.post("/auth/login/verify-2fa", json={"challenge_token": challenge, "code": code})


def _session(client, username):
    """Access token sungguhan dari /auth/login (akun tanpa 2FA)."""
    return _login(client, username)["access_token"]


FROZEN_NOW = datetime(2026, 12, 21, 3, 30, 10, tzinfo=timezone.utc)


@pytest.fixture(autouse=True)
def _frozen_totp_clock(monkeypatch):
    """TOTP dicek terhadap jam tetap, jadi pergantian langkah 30 detik tidak membuat test goyah."""
    monkeypatch.setattr(account_security, "_utcnow", lambda: FROZEN_NOW)


def _code_for_step(secret, step):
    return pyotp.TOTP(secret).generate_otp(step)


def _current_step(secret):
    return pyotp.TOTP(secret).timecode(FROZEN_NOW)


def _current_code(secret):
    return _code_for_step(secret, _current_step(secret))


# ------------------------------------------------------------------
# 1. Ganti email butuh PIN (dan kode 2FA), lalu alamat lama dikabari
# ------------------------------------------------------------------

def test_email_change_without_pin_is_rejected(client, db_session, sent_mail):
    user = _make_user(db_session, "email_tanpa_pin", email="lama@example.com")
    token = _session(client, user.username)

    response = client.patch("/auth/me", headers=_bearer(token), json={"email": "baru@example.com"})

    assert response.status_code == 401, response.text
    assert response.json()["detail"] == REAUTH_DETAIL
    db_session.refresh(user)
    assert user.email == "lama@example.com"
    assert sent_mail == []


def test_email_change_with_a_wrong_pin_gets_the_same_answer(client, db_session, sent_mail):
    user = _make_user(db_session, "email_pin_salah", email="lama2@example.com")
    token = _session(client, user.username)

    response = client.patch(
        "/auth/me", headers=_bearer(token), json={"email": "baru2@example.com", "current_pin": "9999"}
    )

    assert response.status_code == 401
    assert response.json()["detail"] == REAUTH_DETAIL
    db_session.refresh(user)
    assert user.email == "lama2@example.com"


def test_email_change_with_pin_saves_and_tells_the_old_address(client, db_session, sent_mail):
    user = _make_user(db_session, "email_ok", email="lama3@example.com")
    token = _session(client, user.username)

    response = client.patch(
        "/auth/me", headers=_bearer(token), json={"email": "Baru3@Example.com", "current_pin": PIN}
    )

    assert response.status_code == 200, response.text
    assert response.json()["email"] == "baru3@example.com"
    assert "current_pin" not in response.json()
    db_session.refresh(user)
    assert user.email == "baru3@example.com"
    assert [mail["to"] for mail in sent_mail] == ["lama3@example.com"]
    assert "email" in sent_mail[0]["text"].lower()
    # The new address is shown masked in the notice, never in full.
    assert "baru3@example.com" not in sent_mail[0]["text"]


def test_email_check_happens_after_the_pin(client, db_session, sent_mail):
    """Tanpa PIN, jawabannya 401 juga untuk email milik akun lain (tidak membocorkan email terdaftar)."""
    _make_user(db_session, "pemilik_alamat", email="terpakai@example.com")
    user = _make_user(db_session, "penebak_alamat", email="penebak@example.com")
    token = _session(client, user.username)

    without_pin = client.patch("/auth/me", headers=_bearer(token), json={"email": "terpakai@example.com"})
    with_pin = client.patch(
        "/auth/me", headers=_bearer(token), json={"email": "TERPAKAI@example.com", "current_pin": PIN}
    )

    assert without_pin.status_code == 401
    assert with_pin.status_code == 409


def test_setting_or_clearing_the_email_also_needs_the_pin(client, db_session, sent_mail):
    user = _make_user(db_session, "email_pertama")
    token = _session(client, user.username)

    assert client.patch("/auth/me", headers=_bearer(token), json={"email": "pertama@example.com"}).status_code == 401
    first = client.patch(
        "/auth/me", headers=_bearer(token), json={"email": "pertama@example.com", "current_pin": PIN}
    )
    assert first.status_code == 200, first.text
    assert sent_mail == [], "no old address to tell"

    assert client.patch("/auth/me", headers=_bearer(token), json={"email": None}).status_code == 401
    cleared = client.patch("/auth/me", headers=_bearer(token), json={"email": "", "current_pin": PIN})
    assert cleared.status_code == 200, cleared.text
    assert cleared.json()["email"] is None
    assert [mail["to"] for mail in sent_mail] == ["pertama@example.com"]


def test_name_and_phone_need_no_pin(client, db_session, sent_mail):
    user = _make_user(db_session, "nama_saja", email="nama@example.com")
    token = _session(client, user.username)

    response = client.patch(
        "/auth/me",
        headers=_bearer(token),
        # Same email in other letter case is not a change.
        json={"full_name": "Nama Baru", "phone": "0812 3456 7731", "email": "NAMA@example.com"},
    )

    assert response.status_code == 200, response.text
    assert response.json()["full_name"] == "Nama Baru"
    assert sent_mail == []


def test_email_change_with_2fa_needs_a_fresh_code(client, db_session, sent_mail):
    secret = pyotp.random_base32()
    user = _make_user(db_session, "email_2fa", email="dua@example.com", two_factor_secret=secret)
    challenge = _login(client, user.username)["challenge_token"]
    step = _current_step(secret)
    login = client.post(
        "/auth/login/verify-2fa",
        json={"challenge_token": challenge, "code": _code_for_step(secret, step - 1)},
    )
    assert login.status_code == 200, login.text
    token = login.json()["access_token"]

    pin_only = client.patch(
        "/auth/me", headers=_bearer(token), json={"email": "dua.baru@example.com", "current_pin": PIN}
    )
    wrong_code = client.patch(
        "/auth/me",
        headers=_bearer(token),
        json={"email": "dua.baru@example.com", "current_pin": PIN, "code": "000000"},
    )
    replayed = client.patch(
        "/auth/me",
        headers=_bearer(token),
        json={"email": "dua.baru@example.com", "current_pin": PIN, "code": _code_for_step(secret, step - 1)},
    )
    fresh = client.patch(
        "/auth/me",
        headers=_bearer(token),
        json={"email": "dua.baru@example.com", "current_pin": PIN, "code": _code_for_step(secret, step)},
    )

    assert pin_only.status_code == 401
    assert wrong_code.status_code == 401
    assert replayed.status_code == 401, "the sign-in code cannot be used again"
    assert fresh.status_code == 200, fresh.text
    assert {pin_only.json()["detail"], wrong_code.json()["detail"], replayed.json()["detail"]} == {REAUTH_DETAIL}


# ------------------------------------------------------------------
# 2. Aktivasi 2FA: setup token dari init, PIN, dan kunci dari server
# ------------------------------------------------------------------

def test_setup_init_returns_a_setup_token_and_saves_nothing(client, db_session):
    user = _make_user(db_session, "init_saja")
    token = _session(client, user.username)

    response = client.post("/auth/2fa/setup/init", headers=_bearer(token))

    assert response.status_code == 200, response.text
    body = response.json()
    claims = jwt.decode(body["setup_token"], SECRET_KEY, algorithms=[ALGORITHM])
    assert claims["purpose"] == "2fa_setup"
    assert claims["sub"] == user.username
    assert claims["secret"] == body["secret"]
    assert 0 < claims["exp"] - claims["iat"] <= 10 * 60
    db_session.refresh(user)
    assert user.two_factor_enabled is False
    assert user.two_factor_secret is None


def test_verify_without_init_and_with_a_chosen_secret_is_rejected(client, db_session):
    user = _make_user(db_session, "tanpa_init")
    token = _session(client, user.username)
    attacker_secret = pyotp.random_base32()

    response = client.post(
        "/auth/2fa/setup/verify",
        headers=_bearer(token),
        json={"secret": attacker_secret, "code": _current_code(attacker_secret), "pin": PIN},
    )

    assert response.status_code == 422, response.text
    db_session.refresh(user)
    assert user.two_factor_enabled is False


def test_verify_ignores_a_secret_sent_by_the_browser(client, db_session):
    user = _make_user(db_session, "kunci_asing")
    token = _session(client, user.username)
    init = client.post("/auth/2fa/setup/init", headers=_bearer(token)).json()
    attacker_secret = pyotp.random_base32()

    foreign = client.post(
        "/auth/2fa/setup/verify",
        headers=_bearer(token),
        json={
            "setup_token": init["setup_token"],
            "secret": attacker_secret,
            "code": _current_code(attacker_secret),
            "pin": PIN,
        },
    )

    assert foreign.status_code == 400, foreign.text
    db_session.refresh(user)
    assert user.two_factor_enabled is False

    ok = client.post(
        "/auth/2fa/setup/verify",
        headers=_bearer(token),
        json={"setup_token": init["setup_token"], "code": _current_code(init["secret"]), "pin": PIN},
    )
    assert ok.status_code == 200, ok.text
    db_session.refresh(user)
    assert user.two_factor_secret == init["secret"]


def test_verify_needs_the_current_pin(client, db_session):
    user = _make_user(db_session, "aktif_tanpa_pin")
    token = _session(client, user.username)
    init = client.post("/auth/2fa/setup/init", headers=_bearer(token)).json()
    code = _current_code(init["secret"])

    missing = client.post(
        "/auth/2fa/setup/verify", headers=_bearer(token), json={"setup_token": init["setup_token"], "code": code}
    )
    wrong = client.post(
        "/auth/2fa/setup/verify",
        headers=_bearer(token),
        json={"setup_token": init["setup_token"], "code": code, "pin": "9999"},
    )

    assert missing.status_code == 422
    assert wrong.status_code == 401
    assert wrong.json()["detail"] == "PIN incorrect"
    db_session.refresh(user)
    assert user.two_factor_enabled is False


def test_verify_rejects_an_expired_setup_token(client, db_session):
    user = _make_user(db_session, "token_kedaluwarsa")
    token = _session(client, user.username)
    secret = pyotp.random_base32()
    expired = account_security.create_2fa_setup_token(user, secret, expires_delta=timedelta(seconds=-1))

    response = client.post(
        "/auth/2fa/setup/verify",
        headers=_bearer(token),
        json={"setup_token": expired, "code": _current_code(secret), "pin": PIN},
    )

    assert response.status_code == 400
    assert "setup" in response.json()["detail"].lower()
    db_session.refresh(user)
    assert user.two_factor_enabled is False


def test_verify_rejects_a_setup_token_of_another_user(client, db_session):
    victim = _make_user(db_session, "korban_setup")
    attacker = _make_user(db_session, "pencuri_setup")
    attacker_token = _session(client, attacker.username)
    init = client.post("/auth/2fa/setup/init", headers=_bearer(attacker_token)).json()
    victim_token = _session(client, victim.username)

    response = client.post(
        "/auth/2fa/setup/verify",
        headers=_bearer(victim_token),
        json={"setup_token": init["setup_token"], "code": _current_code(init["secret"]), "pin": PIN},
    )

    assert response.status_code == 400
    db_session.refresh(victim)
    assert victim.two_factor_enabled is False


@pytest.mark.parametrize("kind", ["challenge", "access"])
def test_verify_rejects_other_tokens_as_a_setup_token(client, db_session, kind):
    user = _make_user(db_session, f"bukan_setup_{kind}")
    token = _session(client, user.username)
    other = service.create_2fa_challenge_token(user) if kind == "challenge" else token

    response = client.post(
        "/auth/2fa/setup/verify",
        headers=_bearer(token),
        json={"setup_token": other, "code": "123456", "pin": PIN},
    )

    assert response.status_code == 400


def test_setup_token_is_not_a_session(client, db_session):
    user = _make_user(db_session, "setup_bukan_sesi")
    token = _session(client, user.username)
    setup_token = client.post("/auth/2fa/setup/init", headers=_bearer(token)).json()["setup_token"]

    assert client.get("/auth/me", headers=_bearer(setup_token)).status_code == 401


# ------------------------------------------------------------------
# 3. Sesi lama ikut keluar setelah PIN atau 2FA berubah
# ------------------------------------------------------------------

def test_access_tokens_carry_the_token_version(client, db_session):
    user = _make_user(db_session, "versi_token")
    claims = jwt.decode(_session(client, user.username), options={"verify_signature": False})
    assert claims["ver"] == 0


def test_changing_the_pin_signs_out_other_sessions(client, db_session):
    user = _make_user(db_session, "ganti_pin_sesi")
    old = _session(client, user.username)
    other_device = _session(client, user.username)

    response = client.post(
        "/auth/change-password", headers=_bearer(old), json={"current_pin": PIN, "new_pin": NEW_PIN}
    )

    assert response.status_code == 200, response.text
    renewed = response.json()["access_token"]
    assert jwt.decode(renewed, options={"verify_signature": False})["ver"] == 1
    for stale in (old, other_device):
        assert client.get("/auth/me", headers=_bearer(stale)).status_code == 401
    assert client.get("/auth/me", headers=_bearer(renewed)).status_code == 200


def test_changing_the_pin_needs_the_code_when_2fa_is_on(client, db_session):
    """Tanpa ini, pencuri sesi yang tahu PIN-nya bisa mengosongkan hitungan kode yang salah berkali-kali."""
    secret = pyotp.random_base32()
    user = _make_user(db_session, "ganti_pin_2fa", two_factor_secret=secret)
    signed_in = _verify_code(client, user.username, _code_for_step(secret, _current_step(secret) - 1))
    token = signed_in.json()["access_token"]
    body = {"current_pin": PIN, "new_pin": NEW_PIN}

    def change(**code):
        return client.post("/auth/change-password", headers=_bearer(token), json={**body, **code})

    assert [change().status_code, change(code="000000").status_code] == [401, 401]
    assert counted_failures(db_session, user.username, CONFIRM_FAILURE_REASONS) == 2
    assert change(code=_current_code(secret)).status_code == 200


def test_resetting_the_pin_by_link_signs_out_every_session(client, db_session):
    user = _make_user(db_session, "reset_pin_sesi", email="reset@example.com")
    old = _session(client, user.username)
    reset = service.create_password_reset(db_session, user)

    response = client.post(f"/auth/reset-password/{reset.token}", json={"new_pin": NEW_PIN})

    assert response.status_code == 200, response.text
    assert client.get("/auth/me", headers=_bearer(old)).status_code == 401


def test_turning_2fa_on_and_off_signs_out_other_sessions(client, db_session):
    user = _make_user(db_session, "dua_langkah_sesi")
    old = _session(client, user.username)
    other_device = _session(client, user.username)
    init = client.post("/auth/2fa/setup/init", headers=_bearer(old)).json()
    step = _current_step(init["secret"])

    enable = client.post(
        "/auth/2fa/setup/verify",
        headers=_bearer(old),
        json={"setup_token": init["setup_token"], "code": _code_for_step(init["secret"], step - 1), "pin": PIN},
    )

    assert enable.status_code == 200, enable.text
    after_enable = enable.json()["access_token"]
    assert client.get("/auth/me", headers=_bearer(old)).status_code == 401
    assert client.get("/auth/me", headers=_bearer(other_device)).status_code == 401
    assert client.get("/auth/me", headers=_bearer(after_enable)).status_code == 200

    disable = client.post(
        "/auth/2fa/disable",
        headers=_bearer(after_enable),
        json={"pin": PIN, "code": _code_for_step(init["secret"], step)},
    )

    assert disable.status_code == 200, disable.text
    after_disable = disable.json()["access_token"]
    assert client.get("/auth/me", headers=_bearer(after_enable)).status_code == 401
    assert client.get("/auth/me", headers=_bearer(after_disable)).status_code == 200


def test_tokens_without_a_version_count_as_version_0(client, db_session):
    user = _make_user(db_session, "token_lama")
    legacy = service.create_access_token(
        {"sub": user.username, "role": user.role, "store_nbr": None, "type": "access"},
        expires_delta=timedelta(minutes=30),
    )
    assert client.get("/auth/me", headers=_bearer(legacy)).status_code == 200

    user.token_version = 1
    db_session.commit()

    assert client.get("/auth/me", headers=_bearer(legacy)).status_code == 401


# ------------------------------------------------------------------
# 4. Kode TOTP dan kode cadangan sekali pakai
# ------------------------------------------------------------------

def test_a_sign_in_code_cannot_be_used_twice(client, db_session):
    secret = pyotp.random_base32()
    user = _make_user(db_session, "kode_ulang", two_factor_secret=secret)
    code = _current_code(secret)

    first = _verify_code(client, user.username, code)
    second = _verify_code(client, user.username, code)

    assert first.status_code == 200, first.text
    assert second.status_code == 401


def test_an_older_code_than_the_last_one_is_rejected(client, db_session):
    secret = pyotp.random_base32()
    user = _make_user(db_session, "kode_lama", two_factor_secret=secret)
    step = _current_step(secret)
    user.last_totp_step = step
    db_session.commit()

    older = _verify_code(client, user.username, _code_for_step(secret, step - 1))

    assert older.status_code == 401


def test_a_sign_in_code_cannot_turn_2fa_off(client, db_session):
    secret = pyotp.random_base32()
    user = _make_user(db_session, "kode_untuk_matikan", two_factor_secret=secret)
    code = _current_code(secret)
    login = _verify_code(client, user.username, code)
    token = login.json()["access_token"]

    response = client.post("/auth/2fa/disable", headers=_bearer(token), json={"pin": PIN, "code": code})

    assert response.status_code == 401
    db_session.refresh(user)
    assert user.two_factor_enabled is True


def test_a_backup_code_works_once(client, db_session):
    secret = pyotp.random_base32()
    user = _make_user(db_session, "cadangan_sekali", two_factor_secret=secret)
    user.backup_codes = service._hash_backup_codes(["A1B2C3D4", "E5F6A7B8"])
    db_session.commit()

    first = client.post(
        "/auth/login/verify-2fa",
        json={"challenge_token": _login(client, user.username)["challenge_token"], "code": "A1B2C3D4"},
    )
    second = client.post(
        "/auth/login/verify-2fa",
        json={"challenge_token": _login(client, user.username)["challenge_token"], "code": "A1B2C3D4"},
    )
    other = client.post(
        "/auth/login/verify-2fa",
        json={"challenge_token": _login(client, user.username)["challenge_token"], "code": "E5F6A7B8"},
    )

    assert first.status_code == 200, first.text
    assert second.status_code == 401
    assert other.status_code == 200


# ------------------------------------------------------------------
# 5. Validasi data diri dan PIN
# ------------------------------------------------------------------

def test_full_name_cannot_be_null(client, db_session):
    user = _make_user(db_session, "nama_null")
    response = client.patch("/auth/me", headers=_bearer(_session(client, user.username)), json={"full_name": None})
    assert response.status_code == 422
    assert any("full_name" in item["loc"] for item in response.json()["detail"])


def test_position_has_a_length_limit(client, db_session):
    user = _make_user(db_session, "jabatan_panjang")
    response = client.patch(
        "/auth/me", headers=_bearer(_session(client, user.username)), json={"position": "x" * 101}
    )
    assert response.status_code == 422


@pytest.mark.parametrize(
    "avatar_url,ok",
    [
        ("https://cdn.example.com/foto.png", True),
        ("data:image/png;base64,iVBORw0KGgo=", True),
        ("data:image/jpeg;base64,/9j/4AAQSkZJRg==", True),
        ("", True),
        ("http://cdn.example.com/foto.png", False),
        ("javascript:alert(1)", False),
        ("data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=", False),
        ("data:text/html;base64,PGgxPg==", False),
        ("data:image/png;base64," + "A" * 300_000, False),
        ("https://cdn.example.com/" + "a" * 500, False),
        ("https://lain.example.com/foto.png", False),
    ],
    ids=[
        "https", "png", "jpeg", "empty", "http", "javascript", "svg", "html", "png-too-big", "https-too-long",
        "other-host",
    ],
)
def test_avatar_url_accepts_only_an_allowed_host_or_a_small_image(client, db_session, monkeypatch, avatar_url, ok):
    monkeypatch.setattr(settings, "IMAGE_HOSTS", "cdn.example.com")
    user = _make_user(db_session, "foto_profil")
    response = client.patch(
        "/auth/me", headers=_bearer(_session(client, user.username)), json={"avatar_url": avatar_url}
    )
    assert (response.status_code == 200) is ok, response.text


def test_emails_are_stored_lowercase_and_found_in_any_case(client, db_session, sent_mail):
    user = _make_user(db_session, "email_besar")
    token = _session(client, user.username)
    saved = client.patch(
        "/auth/me", headers=_bearer(token), json={"email": "Sari.Wulan@Example.COM", "current_pin": PIN}
    )
    assert saved.status_code == 200, saved.text
    assert saved.json()["email"] == "sari.wulan@example.com"

    forgot = client.post("/auth/forgot-password", json={"email": "SARI.WULAN@example.com"})

    assert forgot.status_code == 200
    assert [mail["to"] for mail in sent_mail] == ["sari.wulan@example.com"]
    assert service.get_user_by_email(db_session, "SaRi.WuLaN@example.com").id == user.id


def test_created_users_and_invites_store_lowercase_email(db_session):
    created = service.create_user(
        db_session, UserCreate(username="dibuat_besar", pin=PIN, role=RoleEnum.ADMIN, email="Dibuat@Example.com")
    )
    inviter = _make_user(db_session, "pengundang_besar")
    invite = service.create_invite(
        db_session, email="Diundang@Example.com", role="owner", invited_by=inviter.id
    )
    assert created.email == "dibuat@example.com"
    assert invite.email == "diundang@example.com"


def test_two_accounts_cannot_share_an_email_in_another_case(db_session):
    db_session.add(User(username="kembar_a", pin_hash="x", role="admin", email="kembar@example.com"))
    db_session.commit()
    db_session.add(User(username="kembar_b", pin_hash="x", role="admin", email="KEMBAR@example.com"))
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()


@pytest.mark.parametrize("index,pin", list(enumerate(["abcd", "12a4", "١٢٣٤", "12 34"])))
def test_every_new_pin_is_4_to_6_digits(client, db_session, index, pin):
    with pytest.raises(ValidationError):
        UserCreate(username="pin_huruf", pin=pin, role=RoleEnum.CASHIER)
    with pytest.raises(ValidationError):
        InviteAccept(username="pin_huruf", pin=pin)
    user = _make_user(db_session, f"reset_huruf_{index}", email=f"reset{index}@example.com")
    reset = service.create_password_reset(db_session, user)
    response = client.post(f"/auth/reset-password/{reset.token}", json={"new_pin": pin})
    assert response.status_code == 422


# ------------------------------------------------------------------
# 6. Batas percobaan per username (PR keamanan #23) juga untuk PIN di R9
# ------------------------------------------------------------------

PROXY_SECRET = "test-proxy-secret-0123456789abcdef"
_proxy_ips = iter(range(1, 10_000))


@pytest.fixture()
def via_proxy(monkeypatch):
    """Tiap permintaan dari IP klien berbeda (lewat rahasia proxy), jadi hanya kunci per username yang berlaku."""
    from core.client_ip import CLIENT_IP_HEADER, PROXY_SECRET_HEADER
    from core.config import settings

    monkeypatch.setattr(settings, "PROXY_SHARED_SECRET", PROXY_SECRET)

    def headers(token=None):
        n = next(_proxy_ips)
        result = {PROXY_SECRET_HEADER: PROXY_SECRET, CLIENT_IP_HEADER: f"198.19.{n // 250}.{n % 250 + 1}"}
        if token:
            result.update(_bearer(token))
        return result

    return headers


def _reasons(db_session, user):
    from domains.identity.models import LoginActivity

    return [row.failure_reason for row in db_session.query(LoginActivity).filter_by(user_id=user.id)]


def test_wrong_pins_for_an_email_change_count_toward_the_lock(client, db_session, via_proxy, sent_mail):
    user = _make_user(db_session, "kunci_email", email="kunci@example.com")
    token = _session(client, user.username)
    body = {"email": "kunci.baru@example.com", "current_pin": "0000"}

    for _ in range(LOGIN_FAILURE_LIMIT):
        response = client.patch("/auth/me", json=body, headers=via_proxy(token))
        assert response.status_code == 401

    assert _reasons(db_session, user).count("email_reauth_failed") == LOGIN_FAILURE_LIMIT
    assert counted_failures(db_session, user.username, CONFIRM_FAILURE_REASONS) == LOGIN_FAILURE_LIMIT
    locked = client.patch("/auth/me", json={**body, "current_pin": PIN}, headers=via_proxy(token))
    assert locked.status_code == 429
    db_session.refresh(user)
    assert user.email == "kunci@example.com"
    # Name and phone changes need no PIN, so the lock does not block them.
    assert client.patch("/auth/me", json={"full_name": "Tetap Bisa"}, headers=via_proxy(token)).status_code == 200


def test_email_change_is_rate_limited_per_ip(client, db_session, sent_mail):
    user = _make_user(db_session, "email_cepat", email="cepat@example.com")
    token = _session(client, user.username)
    body = {"email": "cepat.baru@example.com", "current_pin": "0000"}

    statuses = [client.patch("/auth/me", json=body, headers=_bearer(token)).status_code for _ in range(6)]

    assert statuses == [401] * 5 + [429]


def test_wrong_pins_at_2fa_setup_count_toward_the_lock(client, db_session, via_proxy):
    user = _make_user(db_session, "kunci_setup")
    token = _session(client, user.username)
    init = client.post("/auth/2fa/setup/init", headers=_bearer(token)).json()
    body = {"setup_token": init["setup_token"], "code": _current_code(init["secret"]), "pin": "0000"}

    for _ in range(LOGIN_FAILURE_LIMIT):
        assert client.post("/auth/2fa/setup/verify", json=body, headers=via_proxy(token)).status_code == 401

    assert _reasons(db_session, user).count("2fa_setup_failed") == LOGIN_FAILURE_LIMIT
    locked = client.post("/auth/2fa/setup/verify", json={**body, "pin": PIN}, headers=via_proxy(token))
    assert locked.status_code == 429
    db_session.refresh(user)
    assert user.two_factor_enabled is False


def test_a_wrong_code_at_2fa_setup_does_not_count(client, db_session, via_proxy):
    """Salah ketik kode saat aktivasi tidak membuat akun terkunci; hanya PIN yang dihitung."""
    user = _make_user(db_session, "kode_setup_salah")
    token = _session(client, user.username)
    init = client.post("/auth/2fa/setup/init", headers=_bearer(token)).json()

    response = client.post(
        "/auth/2fa/setup/verify",
        json={"setup_token": init["setup_token"], "code": "000000", "pin": PIN},
        headers=via_proxy(token),
    )

    assert response.status_code == 400
    assert "2fa_setup_failed" not in _reasons(db_session, user)
    assert counted_failures(db_session, user.username, CONFIRM_FAILURE_REASONS) == 0


def test_2fa_setup_is_rate_limited_per_ip(client, db_session):
    user = _make_user(db_session, "setup_cepat")
    token = _session(client, user.username)
    init = client.post("/auth/2fa/setup/init", headers=_bearer(token)).json()
    body = {"setup_token": init["setup_token"], "code": _current_code(init["secret"]), "pin": "0000"}

    statuses = [client.post("/auth/2fa/setup/verify", json=body, headers=_bearer(token)).status_code for _ in range(6)]

    assert statuses == [401] * 5 + [429]


def test_disabling_2fa_keeps_the_generic_answer_and_renews_the_session(client, db_session, via_proxy):
    secret = pyotp.random_base32()
    user = _make_user(db_session, "matikan_umum", two_factor_secret=secret)
    step = _current_step(secret)
    login = _verify_code(client, user.username, _code_for_step(secret, step - 1))
    token = login.json()["access_token"]

    wrong_pin = client.post(
        "/auth/2fa/disable", json={"pin": "0000", "code": _code_for_step(secret, step)}, headers=via_proxy(token)
    )
    replayed = client.post(
        "/auth/2fa/disable", json={"pin": PIN, "code": _code_for_step(secret, step - 1)}, headers=via_proxy(token)
    )
    ok = client.post(
        "/auth/2fa/disable", json={"pin": PIN, "code": _code_for_step(secret, step)}, headers=via_proxy(token)
    )

    assert wrong_pin.status_code == replayed.status_code == 401
    assert wrong_pin.json() == replayed.json(), "one generic answer for a wrong PIN and a used code"
    assert ok.status_code == 200, ok.text
    assert client.get("/auth/me", headers=_bearer(token)).status_code == 401
    assert client.get("/auth/me", headers=_bearer(ok.json()["access_token"])).status_code == 200
