"""Halaman Profil (R9): data diri, Ganti PIN, 2FA, dan riwayat masuk milik sendiri.

- `PATCH /auth/me` hanya mengubah nama, email, dan nomor HP (plus `position` dan
  `avatar_url` yang sudah ada). Peran, cabang, username, status, dan 2FA tidak
  ikut berubah walau dikirim.
- Email dan HP yang dikosongkan disimpan null, jadi dua akun tanpa email tidak
  bertabrakan di kolom `users.email` yang unik. Email harus berbentuk email,
  nama tidak boleh kosong, dan HP hanya angka, spasi, +, dan -.
- PIN baru di `/auth/change-password` harus 4-6 angka, sama seperti layar
  masuk yang hanya punya keyboard angka.
- Pesan error 2FA dan Ganti PIN dikunci di sini, karena frontend memetakan
  pesan ini ke kalimatnya sendiri (`src/app/lib/profil-view.ts`).
"""
from datetime import datetime, timedelta, timezone

import pyotp
import pytest

from domains.identity import service
from domains.identity.models import LoginActivity, LoginStatus
from domains.identity.schemas import RoleEnum, UserCreate
from tests.factories import add_branch

PIN = "482615"


@pytest.fixture(autouse=True)
def _reset_rate_limits():
    """PATCH /auth/me dan langkah PIN lain dibatasi 5/menit per IP (PR keamanan #23)."""
    from domains.identity import router as identity_router

    identity_router.limiter.reset()
    yield
    identity_router.limiter.reset()


def _make_user(db_session, username, *, role=RoleEnum.OWNER, store_nbr=None, email=None):
    if store_nbr is not None:
        add_branch(db_session, store_nbr)
    return service.create_user(
        db_session,
        UserCreate(
            username=username,
            pin=PIN,
            role=role,
            store_nbr=store_nbr,
            full_name=username.title(),
            email=email,
        ),
    )


def _auth(user):
    token = service.create_access_token(
        {"sub": user.username, "role": user.role, "store_nbr": user.store_nbr, "type": "access"},
        expires_delta=timedelta(minutes=30),
    )
    return {"Authorization": f"Bearer {token}"}


# ------------------------------------------------------------------
# Data diri: PATCH /auth/me
# ------------------------------------------------------------------

def test_self_profile_updates_name_email_and_phone(client, db_session):
    user = _make_user(db_session, "sari_profil")

    response = client.patch(
        "/auth/me",
        headers=_auth(user),
        json={
            "full_name": "  Sari Wulandari ",
            "email": "sari@example.com",
            "phone": "0812 3456 7731",
            # Changing the email needs the current PIN (security review R9).
            "current_pin": PIN,
        },
    )

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["full_name"] == "Sari Wulandari"
    assert body["email"] == "sari@example.com"
    assert body["phone"] == "0812 3456 7731"
    me = client.get("/auth/me", headers=_auth(user)).json()
    assert (me["full_name"], me["email"], me["phone"]) == ("Sari Wulandari", "sari@example.com", "0812 3456 7731")


def test_self_profile_only_changes_the_fields_sent(client, db_session):
    user = _make_user(db_session, "dewi_partial", email="dewi@example.com")

    response = client.patch("/auth/me", headers=_auth(user), json={"phone": "+62 812-1111-2222"})

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["phone"] == "+62 812-1111-2222"
    assert body["email"] == "dewi@example.com"
    assert body["full_name"] == "Dewi_Partial"


def test_self_profile_cannot_change_role_branch_username_status_or_2fa(client, db_session):
    user = _make_user(db_session, "kasir_self", role=RoleEnum.CASHIER, store_nbr=1)
    add_branch(db_session, 9)

    response = client.patch(
        "/auth/me",
        headers=_auth(user),
        json={
            "position": "Kasir Pagi",
            "role": "admin",
            "store_nbr": 9,
            "username": "boss",
            "is_active": False,
            "two_factor_enabled": True,
        },
    )

    assert response.status_code == 200, response.text
    db_session.refresh(user)
    assert user.position == "Kasir Pagi"
    assert (user.role, user.store_nbr, user.username) == ("cashier", 1, "kasir_self")
    assert user.is_active is True
    assert user.two_factor_enabled is False


def test_self_profile_blank_email_and_phone_are_stored_as_null(client, db_session):
    first = _make_user(db_session, "tanpa_email_a", email="a@example.com")
    second = _make_user(db_session, "tanpa_email_b", email="b@example.com")

    for user in (first, second):
        response = client.patch(
            "/auth/me", headers=_auth(user), json={"email": "  ", "phone": "", "current_pin": PIN}
        )
        assert response.status_code == 200, response.text
        assert response.json()["email"] is None
        assert response.json()["phone"] is None


@pytest.mark.parametrize("email", ["bukan-email", "sari@", "@example.com", "sari example.com"])
def test_self_profile_rejects_an_invalid_email(client, db_session, email):
    user = _make_user(db_session, "email_salah")

    response = client.patch("/auth/me", headers=_auth(user), json={"email": email})

    assert response.status_code == 422, response.text
    assert any("email" in item["loc"] for item in response.json()["detail"])


def test_self_profile_rejects_the_email_of_another_account(client, db_session):
    _make_user(db_session, "pemilik_email", email="dipakai@example.com")
    user = _make_user(db_session, "peminjam_email")

    response = client.patch(
        "/auth/me", headers=_auth(user), json={"email": "dipakai@example.com", "current_pin": PIN}
    )

    assert response.status_code == 409, response.text


@pytest.mark.parametrize("name", ["", "   ", "x" * 101])
def test_self_profile_rejects_a_blank_or_too_long_name(client, db_session, name):
    user = _make_user(db_session, "nama_kosong")

    response = client.patch("/auth/me", headers=_auth(user), json={"full_name": name})

    assert response.status_code == 422, response.text
    assert any("full_name" in item["loc"] for item in response.json()["detail"])


@pytest.mark.parametrize("phone", ["abc", "0812<script>", "1" * 21, "12345"])
def test_self_profile_rejects_an_invalid_phone(client, db_session, phone):
    user = _make_user(db_session, "hp_salah")

    response = client.patch("/auth/me", headers=_auth(user), json={"phone": phone})

    assert response.status_code == 422, response.text
    assert any("phone" in item["loc"] for item in response.json()["detail"])


# ------------------------------------------------------------------
# Ganti PIN: POST /auth/change-password
# ------------------------------------------------------------------

def test_change_pin_saves_the_new_pin(client, db_session):
    user = _make_user(db_session, "ganti_pin_ok")

    response = client.post(
        "/auth/change-password", headers=_auth(user), json={"current_pin": PIN, "new_pin": "135790"}
    )

    assert response.status_code == 200, response.text
    db_session.refresh(user)
    assert service.verify_pin("135790", user.pin_hash)
    assert not service.verify_pin(PIN, user.pin_hash)


@pytest.mark.parametrize("new_pin", ["abcd", "12a4", "12 34", "123"])
def test_change_pin_rejects_a_new_pin_that_is_not_4_to_6_digits(client, db_session, new_pin):
    user = _make_user(db_session, "ganti_pin_huruf")

    response = client.post(
        "/auth/change-password", headers=_auth(user), json={"current_pin": PIN, "new_pin": new_pin}
    )

    assert response.status_code == 422, response.text
    db_session.refresh(user)
    assert service.verify_pin(PIN, user.pin_hash)


def test_change_pin_errors_keep_their_messages(client, db_session):
    user = _make_user(db_session, "ganti_pin_salah")

    wrong = client.post(
        "/auth/change-password", headers=_auth(user), json={"current_pin": "9999", "new_pin": "135790"}
    )
    same = client.post(
        "/auth/change-password", headers=_auth(user), json={"current_pin": PIN, "new_pin": PIN}
    )

    assert wrong.status_code == 401
    assert "PIN" in wrong.json()["detail"]
    assert same.status_code == 400
    assert "PIN" in same.json()["detail"]


# ------------------------------------------------------------------
# Verifikasi 2 langkah: aktifkan, lalu matikan
# ------------------------------------------------------------------

def test_two_factor_activation_and_deactivation(client, db_session):
    user = _make_user(db_session, "dua_langkah")
    headers = _auth(user)

    init = client.post("/auth/2fa/setup/init", headers=headers)
    assert init.status_code == 200, init.text
    secret = init.json()["secret"]
    setup_token = init.json()["setup_token"]
    assert init.json()["qr_code_base64"]
    # Belum aktif sampai kodenya diverifikasi.
    assert client.get("/auth/me", headers=headers).json()["two_factor_enabled"] is False

    wrong = client.post(
        "/auth/2fa/setup/verify", headers=headers, json={"setup_token": setup_token, "code": "000000", "pin": PIN}
    )
    assert wrong.status_code == 400
    assert "Invalid 2FA code" in wrong.json()["detail"]

    verify = client.post(
        "/auth/2fa/setup/verify",
        headers=headers,
        json={"setup_token": setup_token, "code": pyotp.TOTP(secret).now(), "pin": PIN},
    )
    assert verify.status_code == 200, verify.text
    backup_codes = verify.json()["backup_codes"]
    assert len(backup_codes) == 10
    assert all(len(code) == 8 for code in backup_codes)
    # The session that turned 2FA on gets a new token; the old one is signed out.
    assert client.get("/auth/me", headers=headers).status_code == 401
    headers = {"Authorization": f"Bearer {verify.json()['access_token']}"}
    assert client.get("/auth/me", headers=headers).json()["two_factor_enabled"] is True

    again = client.post("/auth/2fa/setup/init", headers=headers)
    assert again.status_code == 400
    assert "already enabled" in again.json()["detail"]

    wrong_pin = client.post("/auth/2fa/disable", headers=headers, json={"pin": "9999", "code": backup_codes[0]})
    assert wrong_pin.status_code == 401

    wrong_code = client.post("/auth/2fa/disable", headers=headers, json={"pin": PIN, "code": "00000000"})
    assert wrong_code.status_code == 401

    disable = client.post("/auth/2fa/disable", headers=headers, json={"pin": PIN, "code": backup_codes[0]})
    assert disable.status_code == 200, disable.text
    headers = {"Authorization": f"Bearer {disable.json()['access_token']}"}
    assert client.get("/auth/me", headers=headers).json()["two_factor_enabled"] is False

    not_enabled = client.post("/auth/2fa/disable", headers=headers, json={"pin": PIN, "code": backup_codes[1]})
    assert not_enabled.status_code == 400
    assert "not enabled" in not_enabled.json()["detail"]


# ------------------------------------------------------------------
# Riwayat masuk: hanya milik sendiri, terbaru dulu
# ------------------------------------------------------------------

def test_login_history_lists_only_own_entries_newest_first(client, db_session):
    user = _make_user(db_session, "riwayat_saya")
    other = _make_user(db_session, "riwayat_orang")
    start = datetime(2026, 12, 15, 0, 55, tzinfo=timezone.utc)
    rows = [
        (user, LoginStatus.SUCCESS, None, 0),
        (user, LoginStatus.FAILED, "invalid_pin", 1),
        (other, LoginStatus.SUCCESS, None, 2),
        (user, LoginStatus.FAILED, "awaiting_2fa", 3),
        (user, LoginStatus.FAILED, "invalid_2fa_code", 4),
        (user, LoginStatus.SUCCESS, None, 5),
        (user, LoginStatus.FAILED, "user_inactive", 6),
    ]
    for owner, status, reason, day in rows:
        db_session.add(
            LoginActivity(
                user_id=owner.id,
                username_attempted=owner.username,
                ip_address="103.147.12.9",
                user_agent="Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0 Safari/537.36",
                status=status,
                failure_reason=reason,
                timestamp=start + timedelta(days=day),
            )
        )
    db_session.commit()

    response = client.get("/auth/login-history?limit=5", headers=_auth(user))

    assert response.status_code == 200, response.text
    entries = response.json()
    assert [entry["failure_reason"] for entry in entries] == [
        "user_inactive",
        None,
        "invalid_2fa_code",
        "awaiting_2fa",
        "invalid_pin",
    ]
    assert {entry["username_attempted"] for entry in entries} == {"riwayat_saya"}
    assert entries[0]["ip_address"] == "103.147.12.9"
    assert "Chrome" in entries[0]["user_agent"]


def _history(client, user, failed):
    response = client.get(f"/auth/login-history?limit=5&failed={failed}", headers=_auth(user))
    assert response.status_code == 200, response.text
    return [(entry["ip_address"], entry["failure_reason"]) for entry in response.json()]


def _record(db_session, user, *rows):
    """(menit, IP, alasan gagal atau None untuk masuk)."""
    start = datetime(2026, 12, 15, 0, 0, tzinfo=timezone.utc)
    db_session.add_all([
        LoginActivity(
            user_id=user.id, username_attempted=user.username, ip_address=ip, user_agent="Chrome",
            status=LoginStatus.FAILED if reason else LoginStatus.SUCCESS, failure_reason=reason,
            timestamp=start + timedelta(minutes=minute),
        )
        for minute, ip, reason in rows
    ])
    db_session.commit()


def test_failed_tries_do_not_push_a_sign_in_off_the_list(client, db_session):
    user = _make_user(db_session, "riwayat_banjir")
    _record(db_session, user, (0, "10.0.0.9", None), *[(n, "10.0.0.8", "invalid_pin") for n in range(1, 21)])

    assert _history(client, user, "false") == [("10.0.0.9", None)]
    assert _history(client, user, "true") == [("10.0.0.8", "invalid_pin")] * 5


def test_a_right_pin_without_the_code_stays_in_sight(client, db_session):
    user = _make_user(db_session, "riwayat_kode")
    _record(
        db_session, user,
        (0, "10.0.0.7", "awaiting_2fa"), (1, "10.0.0.7", None),  # masuk biasa: PIN, lalu kode
        (10, "10.0.0.6", "awaiting_2fa"),  # orang lain tahu PIN-nya, tetapi tidak punya kodenya
        (20, "10.0.0.7", "awaiting_2fa"), (40, "10.0.0.7", None),  # kodenya sudah kedaluwarsa saat itu
    )

    assert _history(client, user, "false") == [
        ("10.0.0.7", None), ("10.0.0.7", "awaiting_2fa"), ("10.0.0.6", "awaiting_2fa"), ("10.0.0.7", None),
    ]
    assert _history(client, user, "true") == []


def test_somebody_elses_right_pin_is_not_hidden_by_your_own_sign_in(client, db_session):
    user = _make_user(db_session, "riwayat_bersamaan")
    _record(
        db_session, user,
        (0, "10.0.0.7", "awaiting_2fa"), (1, "10.0.0.6", "awaiting_2fa"), (2, "10.0.0.7", None),
    )

    assert _history(client, user, "false") == [("10.0.0.7", None), ("10.0.0.6", "awaiting_2fa")]


def test_login_history_needs_a_session(client):
    assert client.get("/auth/login-history").status_code == 401

