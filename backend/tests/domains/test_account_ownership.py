"""Undangan, email akun, dan tautan reset PIN tidak bisa dipakai mengambil alih akun (SPEC 4.12, T12-04)."""
from datetime import timedelta

import pytest

from core.config import settings
from core.email import EmailService
from core.rate_limit import limiter
from domains.identity import service
from domains.identity.models import LoginActivity, PasswordReset, User, UserInvite
from domains.identity.schemas import RoleEnum, UserCreate, UserUpdate
from domains.observability.models import AuditEvent
from tests.conftest_values import LOGIN_FAILURE_LIMIT, TEST_PIN
from tests.factories import add_branch

NEW_PIN = "193745"


@pytest.fixture(autouse=True)
def _branch(db_session):
    add_branch(db_session, 1)


@pytest.fixture
def outbox(monkeypatch):
    sent = []
    monkeypatch.setattr(EmailService, "is_smtp_configured", staticmethod(lambda: True))
    monkeypatch.setattr(
        EmailService, "send",
        classmethod(lambda cls, to, subject, text, html=None: sent.append((to, subject, text, html))),
    )
    return sent


def _user(db, username, role=RoleEnum.CASHIER, store_nbr=None, email=None):
    if role in (RoleEnum.CASHIER, RoleEnum.INVENTORY_MANAGER):
        store_nbr = 1
    return service.create_user(
        db,
        UserCreate(username=username, pin=NEW_PIN, role=role, store_nbr=store_nbr, full_name=username, email=email),
    )


def _invite(db, inviter, role="owner", name="Undangan"):
    return service.create_invite(
        db, email=None, role=role, invited_by=inviter.id, full_name=name, store_nbr=1 if role == "cashier" else None,
    )


def _accept(client, invite, username="akun_baru"):
    return client.post(f"/auth/accept-invite/{invite.token}", json={"username": username, "pin": NEW_PIN})


# ---- Undangan ----

@pytest.mark.parametrize(
    "change", [{"is_active": False}, {"role": "cashier", "store_nbr": 1}], ids=["dinonaktifkan", "diturunkan"]
)
def test_invites_end_with_the_rights_of_their_inviter(client, db_session, change):
    admin = _user(db_session, "admin_uji", RoleEnum.ADMIN)
    inviter = _user(db_session, "pemilik", RoleEnum.OWNER)
    token = _invite(db_session, inviter).token

    service.update_user(db_session, inviter.id, UserUpdate(**change), actor=admin)

    assert client.get(f"/auth/invite-preview/{token}").status_code == 404
    accepted = client.post(f"/auth/accept-invite/{token}", json={"username": "akun_baru", "pin": NEW_PIN})
    assert accepted.status_code == 404
    assert db_session.query(User).filter_by(username="akun_baru").count() == 0


def test_an_invite_is_refused_when_its_inviter_may_no_longer_give_that_role(client, db_session):
    """Lapisan kedua: hak pengundang berubah lewat jalur lain."""
    inviter = _user(db_session, "admin_uji", RoleEnum.ADMIN)
    as_admin, as_owner = _invite(db_session, inviter, "admin"), _invite(db_session, inviter, "owner")
    inviter.role = "owner"
    db_session.commit()

    assert _accept(client, as_admin).status_code == 400
    assert client.get(f"/auth/invite-preview/{as_admin.token}").status_code == 400
    assert _accept(client, as_owner).status_code == 200


def test_inviting_an_owner_asks_for_the_pin_again(login_as, db_session):
    owner = login_as("owner")
    body = {"role": "owner", "full_name": "Dewi"}

    for attempt in ({}, {"current_pin": "0000"}):
        refused = owner.post("/auth/invite-user", json={**body, **attempt})
        assert refused.status_code == 403, refused.text
        assert refused.json()["detail"]["code"] == "KONFIRMASI_GAGAL"
    assert db_session.query(UserInvite).count() == 0
    assert {row.failure_reason for row in db_session.query(LoginActivity)} == {"grant_reauth_failed"}

    assert owner.post("/auth/invite-user", json={**body, "current_pin": TEST_PIN}).status_code == 201
    # Pegawai toko tetap bisa diundang tanpa PIN.
    assert owner.post(
        "/auth/invite-user", json={"role": "cashier", "store_nbr": 1, "full_name": "Sari"}
    ).status_code == 201


def test_guessing_the_pin_there_locks_the_account(login_as, db_session):
    owner = login_as("owner")

    def guess():
        limiter.reset()
        return owner.post("/auth/invite-user", json={"role": "owner", "full_name": "X", "current_pin": "0000"})

    assert [guess().status_code for _ in range(LOGIN_FAILURE_LIMIT + 1)] == [403] * LOGIN_FAILURE_LIMIT + [429]


def test_inviting_and_changing_accounts_have_a_limit_per_account(login_as, db_session):
    target = _user(db_session, "kasir")
    owner = login_as("owner")
    staff = {"role": "cashier", "store_nbr": 1, "full_name": "Sari"}

    invited = [owner.post("/auth/invite-user", json=staff).status_code for _ in range(11)]
    changed = [
        owner.patch(f"/auth/users/{target.id}", json={"position": f"Kasir {n}"}).status_code for n in range(31)
    ]

    assert invited == [201] * 10 + [429]
    assert changed == [200] * 30 + [429]


def test_promoting_to_owner_asks_for_the_pin_again(login_as, db_session):
    target = _user(db_session, "kasir")
    admin = login_as("admin")

    assert admin.patch(f"/auth/users/{target.id}", json={"role": "owner", "store_nbr": None}).status_code == 403
    promoted = admin.patch(
        f"/auth/users/{target.id}", json={"role": "owner", "store_nbr": None, "current_pin": TEST_PIN}
    )
    assert promoted.status_code == 200, promoted.text


def _promote(login_as, target, role="owner"):
    limiter.reset()
    return login_as("admin").patch(
        f"/auth/users/{target.id}", json={"role": role, "store_nbr": None, "current_pin": TEST_PIN}
    )


@pytest.mark.parametrize("role", ["owner", "admin"])
@pytest.mark.parametrize("before", [RoleEnum.CASHIER, RoleEnum.INVENTORY_MANAGER])
def test_the_old_pin_ends_when_staff_become_owner_or_admin(client, login_as, db_session, before, role):
    """Orang yang pernah melihat PIN kasir tidak bisa mendahului pemiliknya masuk sebagai pemilik toko."""
    target = _user(db_session, "sari", before)
    target.approval_pin_hash = service.get_pin_hash("739164")
    db_session.commit()

    promoted = _promote(login_as, target, role)

    assert promoted.status_code == 200, promoted.text
    link = promoted.json()["pin_link"]
    assert client.post("/auth/login", data={"username": "sari", "password": NEW_PIN}).status_code == 401
    db_session.refresh(target)
    assert target.approval_pin_hash is None

    token = link["link"].rsplit("/", 1)[1]
    assert client.post(f"/auth/reset-password/{token}", json={"new_pin": "915273"}).status_code == 200
    assert client.post("/auth/login", data={"username": "sari", "password": "915273"}).status_code == 200


def test_other_changes_keep_the_pin(client, login_as, db_session):
    target = _user(db_session, "sari")

    changed = login_as("admin").patch(f"/auth/users/{target.id}", json={"role": "inventory_manager"})

    assert (changed.status_code, changed.json()["pin_link"]) == (200, None)
    assert client.post("/auth/login", data={"username": "sari", "password": NEW_PIN}).status_code == 200


def test_an_expired_first_link_can_be_replaced_by_an_admin(login_as, db_session):
    target, boss = _user(db_session, "sari"), _user(db_session, "bos", RoleEnum.ADMIN)
    service.update_user(db_session, target.id, UserUpdate(role="owner", store_nbr=None), actor=boss)
    path = f"/auth/users/{target.id}/reset-pin-link"

    assert login_as("owner").post(path).status_code == 403
    admin = login_as("admin")
    again = admin.post(path)
    assert again.status_code == 201, again.text

    service.consume_password_reset(db_session, again.json()["link"].rsplit("/", 1)[1], "915273")
    assert admin.post(path).status_code == 403, "setelah PIN-nya dibuat, lewat Lupa PIN lagi"


# ---- Email dan peran akun lain ----

@pytest.mark.parametrize(
    "change", [{"email": "palsu@example.com"}, {"email": None}, {"role": "cashier", "store_nbr": 1}]
)
def test_only_an_admin_changes_the_email_or_role_of_an_owner(login_as, db_session, change):
    target = _user(db_session, "pemilik_lain", RoleEnum.OWNER, email="asli@example.com")

    owner = login_as("owner")

    refused = owner.patch(f"/auth/users/{target.id}", json=change)

    assert refused.status_code == 403, refused.text
    assert refused.json()["detail"]["code"] == "ADMIN_ONLY"
    assert owner.patch(f"/auth/users/{target.id}", json={"phone": "0812 3456 7890"}).status_code == 200


def test_changing_someones_email_is_audited_and_tells_the_old_address(login_as, db_session, outbox):
    target = _user(db_session, "kasir", email="lama@example.com")
    reset = service.create_password_reset(db_session, target)

    changed = login_as("admin").patch(f"/auth/users/{target.id}", json={"email": "baru@example.com"})

    assert changed.status_code == 200, changed.text
    assert [to for to, *_ in outbox] == ["lama@example.com"]
    audit = db_session.query(AuditEvent).filter_by(event_type="USER_CHANGED").one()
    assert audit.event_data["target_username"] == "kasir"
    assert audit.event_data["actor_role"] == "admin"
    assert set(audit.event_data["changes"]) == {"email"}
    assert "baru@example.com" not in str(audit.event_data), "alamatnya disamarkan"
    db_session.refresh(reset)
    assert reset.used is True


def test_your_own_email_changes_only_in_profil(login_as, db_session):
    admin = login_as("admin")
    me = db_session.query(User).filter_by(username="admin_None_reader").one()

    refused = admin.patch(f"/auth/users/{me.id}", json={"email": "baru@example.com"})

    assert refused.status_code == 400
    assert refused.json()["detail"]["code"] == "GANTI_LEWAT_PROFIL"


@pytest.mark.parametrize("field", ["is_active", "role"])
def test_status_and_role_cannot_be_emptied(login_as, db_session, field):
    target = _user(db_session, "kasir")

    assert login_as("admin").patch(f"/auth/users/{target.id}", json={field: None}).status_code == 422


def test_an_owner_cannot_open_the_lock_of_an_admin(login_as, db_session):
    target = _user(db_session, "bos", RoleEnum.ADMIN)

    refused = login_as("owner").post(f"/auth/users/{target.id}/unlock-login")

    assert refused.status_code == 403
    assert login_as("admin").post(f"/auth/users/{target.id}/unlock-login").status_code == 200


def test_only_an_admin_opens_the_lock_of_an_owner(login_as, db_session):
    target = _user(db_session, "pemilik_lain", RoleEnum.OWNER)

    refused = login_as("owner").post(f"/auth/users/{target.id}/unlock-login")

    assert (refused.status_code, refused.json()["detail"]["code"]) == (403, "ADMIN_ONLY")
    assert login_as("admin").post(f"/auth/users/{target.id}/unlock-login").status_code == 200


@pytest.mark.parametrize("role", ["owner", "admin"])
def test_nobody_opens_their_own_lock(login_as, db_session, role):
    """Kalau bisa, pemegang sesi yang ditinggal terbuka bisa menebak PIN tanpa batas."""
    session = login_as(role)
    me = db_session.query(User).filter_by(username=f"{role}_None_reader").one()

    def guess(pin):
        limiter.reset()
        body = {"role": "owner", "full_name": "X", "current_pin": pin}
        return session.post("/auth/invite-user", json=body).status_code

    assert [guess("0000") for _ in range(LOGIN_FAILURE_LIMIT + 1)][-1] == 429
    refused = session.post(f"/auth/users/{me.id}/unlock-login")

    assert (refused.status_code, refused.json()["detail"]["code"]) == (403, "KUNCI_SENDIRI")
    assert guess(TEST_PIN) == 429


# ---- Tautan reset PIN ----

@pytest.mark.parametrize("how", ["pin", "email", "peran", "nonaktif"])
def test_reset_links_end_when_the_account_changes(client, db_session, how):
    admin = _user(db_session, "admin_uji", RoleEnum.ADMIN)
    target = _user(db_session, "kasir", email="lama@example.com")
    reset = service.create_password_reset(db_session, target)

    if how == "pin":
        service.update_user_pin(db_session, target, "915273")
    elif how == "nonaktif":
        service.soft_delete_user(db_session, target.id, actor=admin)
    else:
        change = {"email": "baru@example.com"} if how == "email" else {"role": "inventory_manager"}
        service.update_user(db_session, target.id, UserUpdate(**change), actor=admin)

    assert client.post(f"/auth/reset-password/{reset.token}", json={"new_pin": NEW_PIN}).status_code == 400
    assert db_session.query(PasswordReset).filter(PasswordReset.used.is_(False)).count() == 0


# ---- Yang terlihat orang luar ----

def test_names_in_emails_are_plain_text(outbox):
    service.send_invitation_email("dewi@example.com", "token", '<a href="https://jahat.example">Dewi</a>')

    html = outbox[0][3]
    assert "<a href=\"https://jahat.example\">" not in html
    assert "&lt;a href=" in html


def test_trying_registered_emails_in_profil_counts_as_failed_attempts(login_as, db_session):
    _user(db_session, "pemilik", RoleEnum.OWNER, email="bos@example.com")
    cashier = login_as("cashier", 2)

    taken = cashier.patch("/auth/me", json={"email": "bos@example.com", "current_pin": TEST_PIN})

    assert taken.status_code == 409
    assert db_session.query(LoginActivity).one().failure_reason == "email_taken"


@pytest.mark.parametrize("env", ["staging", "production"])
def test_the_first_admin_of_a_live_server_comes_from_the_script(client, db_session, monkeypatch, env):
    monkeypatch.setattr(settings, "APP_ENV", env)

    response = client.post(
        "/auth/register-admin", json={"username": "admin", "pin": NEW_PIN, "role": "admin", "full_name": "A"}
    )

    assert response.status_code == 404
    assert db_session.query(User).count() == 0


def test_expired_invites_are_still_refused(client, db_session):
    invite = _invite(db_session, _user(db_session, "pemilik", RoleEnum.OWNER))
    invite.expires_at = service._utcnow() - timedelta(minutes=1)
    db_session.commit()

    assert _accept(client, invite).status_code == 400
