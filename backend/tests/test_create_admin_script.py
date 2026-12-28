"""`scripts/create_admin.py`: username dari argumen, PIN lewat getpass, promote hanya dengan --promote.

Dulu skrip ini memakai username dan PIN 4 angka yang ditulis di kode, dan diam-diam
menjadikan user yang sudah ada sebagai admin.
"""
import bcrypt
import pytest

from domains.identity import service
from domains.identity.constants import ROLE_ADMIN
from domains.identity.models import User
from domains.observability.models import AuditEvent
from scripts import create_admin

PIN = "482615"


@pytest.fixture(autouse=True)
def _cheap_hash(monkeypatch):
    monkeypatch.setattr(
        service,
        "get_pin_hash",
        lambda pin: bcrypt.hashpw(pin.encode("utf-8"), bcrypt.gensalt(rounds=4)).decode("utf-8"),
    )


def _prompt(*answers):
    replies = iter(answers)
    asked = []

    def prompt(question):
        asked.append(question)
        return next(replies)

    prompt.asked = asked
    return prompt


def test_username_is_a_required_argument(capsys):
    with pytest.raises(SystemExit):
        create_admin.parse_args([])
    with pytest.raises(SystemExit):
        create_admin.parse_args(["   "])

    args = create_admin.parse_args(["pemilik_toko"])
    assert args.username == "pemilik_toko"
    assert args.promote is False
    assert create_admin.parse_args(["pemilik_toko", "--promote"]).promote is True


def test_pin_is_asked_twice_and_returned():
    prompt = _prompt(PIN, PIN)

    assert create_admin.read_pin(prompt) == PIN
    assert len(prompt.asked) == 2


@pytest.mark.parametrize("pin", ["4826", "4826157", "4826a5", "", " 482615"])
def test_pin_must_be_six_digits(pin):
    with pytest.raises(create_admin.AdminScriptError, match="6 angka"):
        create_admin.read_pin(_prompt(pin, pin))


def test_pins_must_match():
    with pytest.raises(create_admin.AdminScriptError, match="tidak sama"):
        create_admin.read_pin(_prompt(PIN, "482616"))


def test_creates_a_new_admin(db_session):
    outcome = create_admin.create_or_promote(db_session, username="admin_baru", pin=PIN, promote=False)

    user = db_session.query(User).filter(User.username == "admin_baru").one()
    assert outcome == "created"
    assert user.role == ROLE_ADMIN
    assert service.verify_pin(PIN, user.pin_hash)


def test_new_admin_username_is_lower_case_and_has_no_spaces(db_session):
    create_admin.create_or_promote(db_session, username="Admin_Baru", pin=PIN, promote=False)
    assert db_session.query(User.username).all() == [("admin_baru",)]

    with pytest.raises(create_admin.AdminScriptError, match="spasi"):
        create_admin.create_or_promote(db_session, username="admin toko", pin=PIN, promote=False)


def test_existing_user_is_not_promoted_without_the_flag(db_session):
    db_session.add(User(username="kasir_lama", pin_hash=service.get_pin_hash("1111"), role="cashier", full_name="x"))
    db_session.commit()

    with pytest.raises(create_admin.AdminScriptError, match="--promote"):
        create_admin.create_or_promote(db_session, username="kasir_lama", pin=PIN, promote=False)

    user = db_session.query(User).filter(User.username == "kasir_lama").one()
    assert user.role == "cashier"
    assert service.verify_pin("1111", user.pin_hash)


def test_existing_user_is_promoted_with_the_flag(db_session):
    db_session.add(User(username="pemilik_lama", pin_hash=service.get_pin_hash("1111"), role="owner", full_name="x"))
    db_session.commit()

    outcome = create_admin.create_or_promote(db_session, username="pemilik_lama", pin=PIN, promote=True)

    user = db_session.query(User).filter(User.username == "pemilik_lama").one()
    assert outcome == "promoted"
    assert user.role == ROLE_ADMIN
    assert service.verify_pin(PIN, user.pin_hash)


@pytest.mark.parametrize("typed, stored", [(None, None), ("Baru@Example.com ", "baru@example.com")])
def test_promoting_replaces_the_old_email_and_is_recorded(db_session, monkeypatch, typed, stored):
    told = []
    monkeypatch.setattr(create_admin.account_security, "send_email_changed_notice", lambda *args: told.append(args))
    db_session.add(User(
        username="kasir_lama", pin_hash=service.get_pin_hash("1111"), role="cashier", full_name="x",
        email="diisi-orang-lain@example.com",
    ))
    db_session.commit()

    create_admin.create_or_promote(db_session, username="kasir_lama", pin=PIN, promote=True, email=typed)

    assert db_session.query(User).filter_by(username="kasir_lama").one().email == stored
    event = db_session.query(AuditEvent).filter_by(event_type="USER_CHANGED").one().event_data
    assert (event["actor_user_id"], event["actor_username"]) == (None, "scripts/create_admin.py")
    assert event["changes"]["role"] == {"old": "cashier", "new": "admin"}
    assert "email" in event["changes"]
    assert told == [("diisi-orang-lain@example.com", stored)]


def test_promoting_refuses_an_email_of_another_account(db_session):
    for name in ("kasir_lama", "lain"):
        db_session.add(User(
            username=name, pin_hash=service.get_pin_hash("1111"), role="cashier", full_name="x",
            email=f"{name}@example.com",
        ))
    db_session.commit()

    with pytest.raises(create_admin.AdminScriptError):
        create_admin.create_or_promote(
            db_session, username="kasir_lama", pin=PIN, promote=True, email="LAIN@example.com"
        )

    assert db_session.query(User).filter_by(username="kasir_lama").one().role == "cashier"


class _Borrowed:
    """Sesi test yang dipinjamkan ke main(): rollback/close tidak menyentuh transaksi fixture."""

    def __init__(self, session):
        self._session = session

    def __getattr__(self, name):
        return getattr(self._session, name)

    def rollback(self):
        pass

    def close(self):
        pass


def test_main_never_prints_the_pin(db_session, capsys):
    borrowed = lambda: _Borrowed(db_session)  # noqa: E731
    ok = create_admin.main(["admin_cetak"], prompt=_prompt(PIN, PIN), session_factory=borrowed)
    refused = create_admin.main(["admin_cetak"], prompt=_prompt(PIN, PIN), session_factory=borrowed)

    output = capsys.readouterr()
    assert ok == 0
    assert refused == 1
    assert PIN not in output.out + output.err
    assert "--promote" in output.err


def test_script_has_no_hardcoded_credentials():
    source = create_admin.__file__
    text = open(source, encoding="utf-8").read()

    assert "getpass" in text
    assert '"1234"' not in text and "'1234'" not in text
    assert 'admin_username = "' not in text
