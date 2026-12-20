import uuid

from domains.identity.schemas import RoleEnum, UserCreate
from domains.identity.service import create_user
from domains.identity.models import User
from tests.factories import add_branch


def test_get_me(admin_client):
    response = admin_client.get("/auth/me")
    assert response.status_code == 200
    data = response.json()
    assert data["username"] == "admin_test"
    assert data["role"] == "admin"


def test_refresh_token(admin_client):
    response = admin_client.post("/auth/refresh")
    assert response.status_code == 200
    data = response.json()
    assert "access_token" in data
    assert data["token_type"] == "bearer"


def test_login_history(admin_client):
    response = admin_client.get("/auth/login-history")
    assert response.status_code == 200
    assert isinstance(response.json(), list)


def test_login_with_real_user(client, db_session):
    user_payload = UserCreate(
        username="faiz",
        pin="1234",
        role=RoleEnum.ADMIN,
        full_name="Faiz",
    )
    create_user(db=db_session, user=user_payload)

    response = client.post(
        "/auth/login",
        data={"username": "faiz", "password": "1234"},
    )
    assert response.status_code == 200, response.text
    assert "access_token" in response.json()


def test_login_missing_fields(client):
    response = client.post("/auth/login", data={})
    assert response.status_code == 422


def test_login_invalid_credentials(client):
    response = client.post(
        "/auth/login",
        data={"username": "wrong@test.com", "password": "wrongpassword"},
    )
    assert response.status_code == 401
    assert "Username atau PIN salah" in response.json()["detail"]


def test_register_admin_edge_cases(client):
    response = client.post(
        "/auth/register-admin",
        json={
            "username": "invalid-admin",
            "pin": "123",
            "role": "admin",
            "email": "invalid-email",
            "full_name": "",
        },
    )
    assert response.status_code in [400, 422]


def test_unauthenticated_access_to_protected_routes(client):
    protected_routes = [
        "/auth/me",
        "/auth/login-history",
        "/auth/invitations",
    ]
    for route in protected_routes:
        res = client.get(route)
        assert res.status_code == 401


def test_invite_user_unauthorized(regular_client):
    payload = {
        "email": "test@example.com",
        "role": "cashier",
        "store_nbr": 1,
        "full_name": "Test Cashier",
    }
    response = regular_client.post("/auth/invite-user", json=payload)
    assert response.status_code == 403


def test_invite_user_admin(admin_client, db_session):
    add_branch(db_session, 1)
    db_session.commit()
    payload = {
        "email": f"test-{uuid.uuid4()}@example.com",
        "role": "cashier",
        "store_nbr": 1,
        "full_name": "Test Cashier",
    }
    response = admin_client.post("/auth/invite-user", json=payload)
    assert response.status_code == 201


def test_list_invitations(admin_client):
    response = admin_client.get("/auth/invitations")
    assert response.status_code == 200
    assert isinstance(response.json(), list)


def test_forgot_password(client):
    response = client.post(
        "/auth/forgot-password",
        json={"email": "nonexistent@example.com"},
    )
    assert response.status_code == 200


def test_2fa_setup_init(admin_client):
    response = admin_client.post("/auth/2fa/setup/init")
    assert response.status_code == 200
    data = response.json()
    assert "secret" in data
    assert "otpauth_uri" in data
    assert "qr_code_base64" in data


def test_change_password_invalid_pin(admin_client):
    payload = {
        "current_pin": "9999",
        "new_pin": "123456",
    }
    response = admin_client.post("/auth/change-password", json=payload)
    assert response.status_code == 401



def _invite(client, store_nbr):
    return client.post(
        "/auth/invite-user",
        json={"email": f"test-{uuid.uuid4()}@example.com", "role": "cashier", "store_nbr": store_nbr},
    )


def test_invite_user_rejects_unknown_or_inactive_branch(admin_client, db_session):
    add_branch(db_session, 7, is_active=False)
    db_session.commit()

    for store_nbr in (404, 7):
        response = _invite(admin_client, store_nbr)
        assert response.status_code == 400, response.text
        assert response.json()["detail"]["code"] == "CABANG_TIDAK_VALID"


def test_update_user_rejects_unknown_branch(admin_client, db_session):
    add_branch(db_session, 1)
    cashier = User(username="kasir_pindah", email="pindah@test.com", role="cashier", store_nbr=1, pin_hash="x")
    db_session.add(cashier)
    db_session.commit()

    response = admin_client.patch(f"/auth/users/{cashier.id}", json={"store_nbr": 404})

    assert response.status_code == 400, response.text
    assert response.json()["detail"]["code"] == "CABANG_TIDAK_VALID"



def test_update_user_rejects_inactive_branch(admin_client, db_session):
    add_branch(db_session, 1)
    add_branch(db_session, 8, is_active=False)
    cashier = User(username="kasir_nonaktif", email="nonaktif@test.com", role="cashier", store_nbr=1, pin_hash="x")
    db_session.add(cashier)
    db_session.commit()

    response = admin_client.patch(f"/auth/users/{cashier.id}", json={"store_nbr": 8})

    assert response.status_code == 400, response.text


def test_accept_invite_rejects_branch_deactivated_after_invite(admin_client, client, db_session, monkeypatch):
    from datetime import datetime, timezone

    from domains.identity import service as identity_service
    from domains.identity.models import UserInvite

    # SQLite mengembalikan datetime tanpa zona waktu; samakan agar cek kedaluwarsa bisa jalan.
    monkeypatch.setattr(identity_service, "_utcnow", lambda: datetime.now(timezone.utc).replace(tzinfo=None))

    branch = add_branch(db_session, 5)
    db_session.commit()
    assert _invite(admin_client, 5).status_code == 201
    token = db_session.query(UserInvite.token).filter(UserInvite.store_nbr == 5).scalar()
    branch.is_active = False
    db_session.commit()

    response = client.post(f"/auth/accept-invite/{token}", json={"username": "kasir_baru5", "pin": "1234"})

    assert response.status_code == 400, response.text
    assert response.json()["detail"]["code"] == "CABANG_TIDAK_VALID"


def _invite_token(db_session, email):
    from domains.identity.models import UserInvite

    return db_session.query(UserInvite.token).filter(UserInvite.email == email).scalar()


def test_invite_preview_includes_branch_name(admin_client, client, db_session):
    # R3: layar Terima undangan menampilkan nama cabang, bukan nomornya.
    add_branch(db_session, 5, name="Bekasi Timur")
    db_session.commit()
    email = f"dewi-{uuid.uuid4()}@example.com"
    created = admin_client.post(
        "/auth/invite-user",
        json={"email": email, "role": "cashier", "store_nbr": 5, "full_name": "Dewi"},
    )
    assert created.status_code == 201, created.text

    response = client.get(f"/auth/invite-preview/{_invite_token(db_session, email)}")

    assert response.status_code == 200, response.text
    data = response.json()
    assert data["branch_name"] == "Bekasi Timur"
    assert data["store_nbr"] == 5
    assert data["role"] == "cashier"
    assert data["full_name"] == "Dewi"
    assert data["inviter_name"] == "Admin Test"
    assert data["expires_at"]


def test_invite_preview_branch_name_is_null_without_branch(admin_client, client, db_session):
    email = f"tanpa-cabang-{uuid.uuid4()}@example.com"
    created = admin_client.post("/auth/invite-user", json={"email": email, "role": "owner"})
    assert created.status_code == 201, created.text

    response = client.get(f"/auth/invite-preview/{_invite_token(db_session, email)}")

    assert response.status_code == 200, response.text
    assert response.json()["store_nbr"] is None
    assert response.json()["branch_name"] is None


def test_invite_preview_hides_name_of_soft_deleted_branch(admin_client, client, db_session):
    from datetime import datetime, timezone

    branch = add_branch(db_session, 6, name="Cabang Lama")
    db_session.commit()
    email = f"lama-{uuid.uuid4()}@example.com"
    assert admin_client.post(
        "/auth/invite-user", json={"email": email, "role": "cashier", "store_nbr": 6}
    ).status_code == 201
    branch.deleted_at = datetime.now(timezone.utc)
    db_session.commit()

    response = client.get(f"/auth/invite-preview/{_invite_token(db_session, email)}")

    assert response.status_code == 200, response.text
    assert response.json()["branch_name"] is None
