"""Halaman Pengguna (SPEC 9): undangan lewat tautan, terakhir masuk, akun terkunci, reset PIN."""
from datetime import datetime, timedelta, timezone

import bcrypt
import pytest
from sqlalchemy import event

from core.config import settings
from core.email import EmailService
from domains.identity import service
from domains.identity.constants import LOGIN_UNLOCK_REASON
from domains.identity.models import LoginActivity, LoginStatus, PasswordReset, User, UserInvite
from domains.identity.schemas import RoleEnum, UserCreate
from domains.observability.models import AuditEvent
from tests.factories import add_branch
from tests.conftest_values import LOGIN_FAILURE_LIMIT

OLD_PIN = "482615"
NEW_PIN = "193745"


@pytest.fixture(autouse=True)
def _setup(monkeypatch):
    from domains.identity import router as identity_router

    monkeypatch.setattr(settings, "FRONTEND_URL", "https://toko.test")
    monkeypatch.setattr(
        service, "get_pin_hash",
        lambda pin: bcrypt.hashpw(pin.encode("utf-8"), bcrypt.gensalt(rounds=4)).decode("utf-8"),
    )
    identity_router.limiter.reset()
    yield
    identity_router.limiter.reset()


@pytest.fixture
def outbox(monkeypatch):
    sent = []
    monkeypatch.setattr(EmailService, "is_smtp_configured", staticmethod(lambda: True))
    monkeypatch.setattr(
        EmailService, "send",
        classmethod(lambda cls, to_email, subject, body_text, body_html=None: sent.append((to_email, body_text))),
    )
    return sent


def _make_user(db, username, role=RoleEnum.CASHIER, email=None):
    return service.create_user(
        db, UserCreate(username=username, pin=OLD_PIN, role=role, full_name=username.title(), email=email)
    )


def _activity(db, username, status, at, user=None, reason=None):
    db.add(
        LoginActivity(
            user_id=user.id if user else None,
            username_attempted=username,
            status=status,
            failure_reason=reason,
            timestamp=at,
        )
    )
    db.commit()


def _listed(client, username):
    response = client.get("/auth/users", params={"limit": 500})
    assert response.status_code == 200, response.text
    return next(row for row in response.json() if row["username"] == username)


# ---- Undangan (T2-20) ----

def test_invite_without_email_returns_a_link_and_sends_nothing(admin_client, db_session, outbox):
    add_branch(db_session, 7)
    db_session.commit()

    response = admin_client.post(
        "/auth/invite-user", json={"role": "cashier", "store_nbr": 7, "full_name": "Dewi"}
    )

    assert response.status_code == 201, response.text
    body = response.json()
    invite = db_session.query(UserInvite).one()
    assert invite.email is None
    assert body["email"] is None
    assert body["link"] == f"https://toko.test/accept-invite/{invite.token}"
    assert body["email_status"] == "none"
    assert outbox == []


def test_blank_email_is_treated_as_no_email(admin_client, db_session, outbox):
    response = admin_client.post(
        "/auth/invite-user", json={"email": "  ", "role": "owner", "full_name": "Raka", "current_pin": OLD_PIN}
    )

    assert response.status_code == 201, response.text
    assert db_session.query(UserInvite).one().email is None


def test_invite_with_email_is_also_sent_by_email(admin_client, outbox):
    response = admin_client.post(
        "/auth/invite-user",
        json={"email": "Dewi@Example.com", "role": "owner", "full_name": "Dewi", "current_pin": OLD_PIN},
    )

    assert response.status_code == 201, response.text
    body = response.json()
    assert body["email_status"] == "queued"
    assert [to for to, _ in outbox] == ["dewi@example.com"]
    assert body["link"] in outbox[0][1]
    assert "Anda" not in outbox[0][1]


def test_invite_says_when_email_cannot_be_sent_yet(admin_client, monkeypatch):
    monkeypatch.setattr(EmailService, "is_smtp_configured", staticmethod(lambda: False))

    response = admin_client.post(
        "/auth/invite-user", json={"email": "dewi@example.com", "role": "owner", "current_pin": OLD_PIN}
    )

    assert response.json()["email_status"] == "not_configured"


def test_invite_needs_a_name_when_there_is_no_email(admin_client):
    response = admin_client.post("/auth/invite-user", json={"role": "owner", "full_name": "  ", "current_pin": OLD_PIN})

    assert response.status_code == 422


@pytest.mark.parametrize("role", ["cashier", "inventory_manager"])
def test_store_staff_are_invited_to_a_branch(admin_client, db_session, role):
    response = admin_client.post("/auth/invite-user", json={"role": role, "full_name": "Dewi"})

    assert response.status_code == 400
    assert "requires store_nbr" in response.json()["detail"]
    assert db_session.query(UserInvite).count() == 0


def test_pending_invites_show_link_inviter_and_creation_time(admin_client, db_session):
    add_branch(db_session, 1)
    created = admin_client.post(
        "/auth/invite-user", json={"role": "cashier", "store_nbr": 1, "full_name": "Dewi"}
    ).json()

    [row] = admin_client.get("/auth/invitations").json()

    assert row["link"] == created["link"]
    assert row["inviter_name"]
    assert row["created_at"]


def test_pending_invites_do_not_query_per_row(admin_client, db_session):
    for index in range(4):
        admin_client.post(
            "/auth/invite-user", json={"role": "owner", "full_name": f"Orang {index}", "current_pin": OLD_PIN}
        )
    statements = []
    engine = db_session.get_bind()
    listener = lambda *args: statements.append(args[2])  # noqa: E731
    event.listen(engine, "before_cursor_execute", listener)
    try:
        assert len(admin_client.get("/auth/invitations").json()) == 4
    finally:
        event.remove(engine, "before_cursor_execute", listener)

    assert len([s for s in statements if "FROM users" in s]) <= 2


def test_two_people_can_join_without_email(admin_client, db_session):
    for name in ("dewi", "sari"):
        link = admin_client.post(
            "/auth/invite-user", json={"role": "owner", "full_name": name, "current_pin": OLD_PIN}
        ).json()["link"]
        token = link.rsplit("/", 1)[1]
        assert admin_client.get(f"/auth/invite-preview/{token}").json()["email"] is None
        accepted = admin_client.post(f"/auth/accept-invite/{token}", json={"username": name, "pin": NEW_PIN})
        assert accepted.status_code == 200, accepted.text

    assert db_session.query(User).filter(User.username.in_(["dewi", "sari"]), User.email.is_(None)).count() == 2


# ---- Terakhir masuk dan terkunci (T2-22) ----

def test_users_show_the_last_successful_login(admin_client, db_session):
    user = _make_user(db_session, "kasir_a")
    now = datetime.now(timezone.utc).replace(microsecond=0)
    _activity(db_session, "kasir_a", LoginStatus.SUCCESS, now - timedelta(days=2), user)
    _activity(db_session, "kasir_a", LoginStatus.SUCCESS, now - timedelta(days=1), user)
    _activity(db_session, "kasir_a", LoginStatus.FAILED, now, user, "invalid_pin")

    row = _listed(admin_client, "kasir_a")

    assert datetime.fromisoformat(row["last_login_at"]).date() == (now - timedelta(days=1)).date()
    assert row["login_locked"] is False


def test_user_who_never_signed_in_has_no_last_login(admin_client, db_session):
    user = _make_user(db_session, "kasir_b")
    # Buka kunci oleh admin bukan masuk.
    _activity(db_session, "kasir_b", LoginStatus.SUCCESS, datetime.now(timezone.utc), None, LOGIN_UNLOCK_REASON)

    assert user.id
    assert _listed(admin_client, "kasir_b")["last_login_at"] is None


def test_locked_mark_matches_the_login_rule(admin_client, db_session):
    now = datetime.now(timezone.utc)
    for username, failures, minutes_ago in (
        ("terkunci", LOGIN_FAILURE_LIMIT, 5),
        ("hampir", LOGIN_FAILURE_LIMIT - 1, 5),
        ("sudah_lewat", LOGIN_FAILURE_LIMIT, 60),
        ("sudah_dibuka", LOGIN_FAILURE_LIMIT, 5),
    ):
        user = _make_user(db_session, username)
        for second in range(failures):
            at = now - timedelta(minutes=minutes_ago, seconds=second)
            _activity(db_session, username, LoginStatus.FAILED, at, user, "invalid_pin")
    _activity(db_session, "sudah_dibuka", LoginStatus.SUCCESS, now - timedelta(minutes=1), None, LOGIN_UNLOCK_REASON)

    for username in ("terkunci", "hampir", "sudah_lewat", "sudah_dibuka"):
        assert _listed(admin_client, username)["login_locked"] is bool(service.login_lock_wait(db_session, username))
    assert _listed(admin_client, "terkunci")["login_locked"] is True
    assert _listed(admin_client, "sudah_dibuka")["login_locked"] is False


# ---- Reset PIN pegawai tanpa email (T2-23) ----

def _reset(client, user):
    return client.post(f"/auth/users/{user.id}/reset-pin-link")


@pytest.mark.parametrize("role", ["admin", "owner"])
def test_admin_and_owner_get_a_reset_link_that_works_once(login_as, db_session, role):
    target = _make_user(db_session, "kasir_lupa")
    client = login_as(role)

    response = _reset(client, target)

    assert response.status_code == 201, response.text
    reset = db_session.query(PasswordReset).one()
    assert response.json()["link"] == f"https://toko.test/reset-password/{reset.token}"
    assert response.json()["expires_at"]
    token = reset.token
    assert client.post(f"/auth/reset-password/{token}", json={"new_pin": NEW_PIN}).status_code == 200
    db_session.refresh(target)
    assert service.verify_pin(NEW_PIN, target.pin_hash)
    assert client.post(f"/auth/reset-password/{token}", json={"new_pin": OLD_PIN}).status_code == 400


def test_reset_link_is_audited_without_its_token(admin_client, db_session):
    target = _make_user(db_session, "kasir_lupa")

    _reset(admin_client, target)

    audit = db_session.query(AuditEvent).filter(AuditEvent.event_type == "PIN_RESET_LINK").one()
    assert audit.event_data["actor_username"] == "admin_test"
    assert audit.event_data["target_username"] == "kasir_lupa"
    assert db_session.query(PasswordReset).one().token not in str(audit.event_data)


def test_new_reset_link_replaces_the_old_one(admin_client, db_session):
    target = _make_user(db_session, "kasir_lupa")
    first = _reset(admin_client, target).json()["link"].rsplit("/", 1)[1]
    _reset(admin_client, target)

    assert admin_client.post(f"/auth/reset-password/{first}", json={"new_pin": NEW_PIN}).status_code == 400


@pytest.mark.parametrize("role", [RoleEnum.ADMIN, RoleEnum.OWNER])
def test_reset_link_is_only_for_store_staff(admin_client, db_session, role):
    target = _make_user(db_session, "bukan_pegawai", role=role)

    response = _reset(admin_client, target)

    assert response.status_code == 403
    assert response.json()["detail"]["code"] == "NOT_STORE_STAFF"
    assert db_session.query(PasswordReset).count() == 0


def test_staff_with_email_reset_their_own_pin(admin_client, db_session):
    target = _make_user(db_session, "punya_email", email="kasir@example.com")

    response = _reset(admin_client, target)

    assert response.status_code == 409
    assert response.json()["detail"]["code"] == "USER_HAS_EMAIL"


def test_inactive_staff_get_no_reset_link(admin_client, db_session):
    target = _make_user(db_session, "nonaktif")
    target.is_active = False
    db_session.commit()

    response = _reset(admin_client, target)

    assert response.status_code == 409
    assert response.json()["detail"]["code"] == "USER_INACTIVE"


@pytest.mark.parametrize("role", ["cashier", "inventory_manager"])
def test_staff_cannot_make_reset_links(login_as, db_session, role):
    add_branch(db_session, 7)
    db_session.commit()
    target = _make_user(db_session, "kasir_lupa")

    assert _reset(login_as(role, 7), target).status_code == 403


def test_reset_link_for_unknown_user_is_404(admin_client):
    response = admin_client.post("/auth/users/00000000-0000-0000-0000-000000000001/reset-pin-link")

    assert response.status_code == 404


# ---- Peran admin hanya diurus admin (SPEC 4.12) ----


def _invites(db):
    db.expire_all()
    return db.query(UserInvite).all()


def test_an_owner_cannot_invite_an_admin(login_as, db_session, outbox):
    response = login_as("owner").post(
        "/auth/invite-user", json={"role": "admin", "full_name": "Raka", "email": "raka@example.com"}
    )

    assert response.status_code == 403, response.text
    assert response.json()["detail"]["code"] == "ADMIN_ONLY"
    assert _invites(db_session) == []
    assert outbox == []


def test_an_admin_can_invite_an_admin(login_as):
    response = login_as("admin").post(
        "/auth/invite-user", json={"role": "admin", "full_name": "Raka", "current_pin": OLD_PIN}
    )

    assert response.status_code == 201, response.text


def test_an_owner_can_still_invite_and_change_staff(login_as, db_session):
    add_branch(db_session, 1)
    target = _make_user(db_session, "sari")
    owner = login_as("owner")

    invited = owner.post("/auth/invite-user", json={"role": "cashier", "store_nbr": 1, "full_name": "Dewi"})
    changed = owner.patch(f"/auth/users/{target.id}", json={"role": "inventory_manager", "store_nbr": 1})

    assert invited.status_code == 201, invited.text
    assert changed.status_code == 200, changed.text
    assert changed.json()["role"] == "inventory_manager"


def test_an_owner_cannot_promote_someone_to_admin(login_as, db_session):
    target = _make_user(db_session, "sari")

    response = login_as("owner").patch(f"/auth/users/{target.id}", json={"role": "admin"})

    assert response.status_code == 403, response.text
    db_session.refresh(target)
    assert target.role == "cashier"


@pytest.mark.parametrize(
    "change",
    [{"email": "pemilik@example.com"}, {"role": "cashier", "store_nbr": 1}, {"is_active": False}, {"full_name": "X"}],
    ids=["email", "role", "is_active", "full_name"],
)
def test_an_owner_cannot_change_an_admin_account(login_as, db_session, change):
    """Email yang diganti cukup untuk mengambil alih akunnya lewat "Lupa PIN"."""
    add_branch(db_session, 1)
    target = _make_user(db_session, "bos", role=RoleEnum.ADMIN, email="bos@example.com")

    response = login_as("owner").patch(f"/auth/users/{target.id}", json=change)

    assert response.status_code == 403, response.text
    db_session.refresh(target)
    assert (target.email, target.role, target.is_active, target.full_name) == (
        "bos@example.com", "admin", True, "Bos",
    )


def test_an_owner_cannot_deactivate_an_admin(login_as, db_session):
    target = _make_user(db_session, "bos", role=RoleEnum.ADMIN)

    response = login_as("owner").delete(f"/auth/users/{target.id}")

    assert response.status_code == 403, response.text
    db_session.refresh(target)
    assert target.is_active is True


def test_an_owner_does_not_see_or_revoke_admin_invites(login_as, db_session):
    """Tautan undangan admin yang belum dipakai sama dengan peran admin itu sendiri."""
    admin = login_as("admin")
    for role, name in (("admin", "Raka"), ("owner", "Dewi")):
        body = {"role": role, "full_name": name, "current_pin": OLD_PIN}
        assert admin.post("/auth/invite-user", json=body).status_code == 201
    assert {row["role"] for row in admin.get("/auth/invitations").json()} == {"admin", "owner"}
    admin_invite = db_session.query(UserInvite).filter_by(role="admin").one()

    owner = login_as("owner")

    assert [row["role"] for row in owner.get("/auth/invitations").json()] == ["owner"]
    assert owner.delete(f"/auth/invitations/{admin_invite.id}").status_code == 403
    assert len(_invites(db_session)) == 2
