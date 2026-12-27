"""Nama petugas di struk kertas mengikuti struk digital: tidak pernah username (SPEC 4.12, T13-10)."""
import pytest

from domains.identity.models import User
from tests.domains.test_refunds import _fresh_rate_limit, db_session, shop  # noqa: F401  (fixture)


def _rename(shop, full_name):  # noqa: F811
    shop.db.query(User).filter_by(username="pemilik").update({"full_name": full_name})
    shop.db.commit()


@pytest.mark.parametrize("full_name,printed", [
    ("Rani Wijaya", "Rani Wijaya"),
    ("  Rani Wijaya ", "Rani Wijaya"),
    ("Pemilik", None),  # sama dengan username, bawaan `create_admin.py`
    ("", None),
    (None, None),
])
def test_the_receipt_gets_a_name_but_never_a_username(shop, full_name, printed):  # noqa: F811
    _rename(shop, full_name)
    shop.login("pemilik").open_shift()

    sale = shop.sell()
    refund = shop.refund(sale)

    assert sale["printed_name"] == printed
    assert refund.json()["printed_name"] == printed
    detail = shop.client.get(f"/transactions/{sale['id']}").json()
    assert (detail["printed_name"], detail["refunds"][0]["printed_name"]) == (printed, printed)
    assert shop.find(sale).json()["printed_name"] == printed
