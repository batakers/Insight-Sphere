"""Pengaturan toko dan struk (SPEC 4.15, T4-07): satu set untuk semua cabang."""
import pytest

from core.security import get_current_user_payload
from domains.observability.models import AuditEvent
from main import app

URL = "/settings"


def _body(**values):
    return {
        "store_name": "Lisna Fotocopy Digital",
        "receipt_name": "Lisna Fotocopy",
        "receipt_thanks": "Terima kasih, Kak!",
        "receipt_show_cashier": True,
        "receipt_auto_print": False,
        **values,
    }


def test_before_anyone_saves_the_defaults_apply(login_as):
    settings = login_as("cashier", 1).get(URL).json()

    assert settings == {
        "store_name": "", "receipt_name": "", "receipt_thanks": "",
        "receipt_show_cashier": True, "receipt_auto_print": False,
        "updated_at": None, "updated_by_name": None,
    }


def test_owner_saves_and_every_role_reads_the_same_settings(login_as, db_session):
    owner = login_as("owner")

    saved = owner.put(URL, json=_body(store_name="  Lisna Fotocopy Digital ", receipt_show_cashier=False))

    assert saved.status_code == 200, saved.text
    assert (saved.json()["store_name"], saved.json()["updated_by_name"]) == ("Lisna Fotocopy Digital", "owner reader")
    assert saved.json()["updated_at"] is not None
    assert login_as("cashier", 1).get(URL).json() == saved.json()
    event = db_session.query(AuditEvent).filter_by(event_type="STORE_SETTINGS_UPDATED").one()
    assert event.event_data["changed_fields"]["receipt_show_cashier"] == {"before": True, "after": False}


def test_a_second_save_changes_the_same_row_and_an_unchanged_one_is_not_recorded(login_as, db_session):
    owner = login_as("owner")
    owner.put(URL, json=_body())

    owner.put(URL, json=_body(receipt_auto_print=True))
    again = owner.put(URL, json=_body(receipt_auto_print=True))

    assert again.json()["receipt_auto_print"] is True
    events = db_session.query(AuditEvent).filter_by(event_type="STORE_SETTINGS_UPDATED").all()
    assert len(events) == 2
    assert set(events[1].event_data["changed_fields"]) == {"receipt_auto_print"}


@pytest.mark.parametrize("role", ["cashier", "inventory_manager"])
def test_only_admin_and_owner_change_them(login_as, role):
    assert login_as(role, 1).put(URL, json=_body()).status_code == 403


@pytest.mark.parametrize(
    "values",
    [
        {"store_name": "x" * 81}, {"receipt_name": "x" * 25}, {"receipt_thanks": "x" * 61},
        {"receipt_show_cashier": None},
    ],
)
def test_texts_that_do_not_fit_are_refused(login_as, values):
    assert login_as("owner").put(URL, json=_body(**values)).status_code == 422


def test_visitors_only_get_the_name_and_whether_it_is_a_demo(login_as, client):
    login_as("owner").put(URL, json=_body())
    app.dependency_overrides.pop(get_current_user_payload, None)

    assert client.get(f"{URL}/public").json() == {"store_name": "Lisna Fotocopy Digital", "is_demo": False}
    assert client.get(URL).status_code == 401
