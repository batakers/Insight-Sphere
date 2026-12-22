"""Database tes (SQLite) harus menyimpan id apa adanya, seperti PostgreSQL."""
import uuid

import pytest

from domains.branches.models import Branch


@pytest.mark.parametrize("value", [
    "12345678-9012-4e45-8789-012345678901",  # angka + satu "e": pernah terbaca sebagai 1.2e+...
    "12345678-9012-4345-8789-012345678901",  # hanya angka
])
def test_uuid_that_looks_like_a_number_survives(db_session, value):
    db_session.add(Branch(id=uuid.UUID(value), store_nbr=901, branch_code="UUID", name="Uji UUID", address="-"))
    db_session.commit()
    db_session.expire_all()

    assert db_session.query(Branch.id).filter(Branch.store_nbr == 901).scalar() == uuid.UUID(value)
