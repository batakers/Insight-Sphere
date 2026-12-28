"""Pesan PostgreSQL memuat isi baris yang ditolak, dan itu tidak boleh sampai ke log (SPEC 4.12)."""
from __future__ import annotations

import logging
import re
import uuid

import psycopg2
import pytest
from sqlalchemy import create_engine
from sqlalchemy.exc import IntegrityError, OperationalError

from domains.branches.models import Branch
from domains.identity.models import User

ADDRESS = "Jalan Rahasia 12"


@pytest.fixture
def refused(pg_session):
    """Kesalahan yang memuat seluruh baris cabang: "Failing row contains (...)"."""
    pg_session.add(Branch(id=uuid.uuid4(), store_nbr=971, branch_code="CB971", name=None, address=ADDRESS))
    with pytest.raises(IntegrityError) as error:
        pg_session.commit()
    assert ADDRESS in str(error.value), "tanpa penyaring, isinya memang ada di pesannya"
    return error.value


@pytest.mark.parametrize("name", ["SystemHealth", "uvicorn.error", "apscheduler.executors.default"])
def test_a_traceback_names_the_rule_but_not_the_row(refused, caplog, name):
    logging.getLogger(name).error("Gagal", exc_info=(type(refused), refused, refused.__traceback__))

    text = "\n".join(logging.Formatter().format(record) for record in caplog.records)
    assert ADDRESS not in text and ADDRESS not in caplog.text
    assert "IntegrityError (NotNullViolation, 23502)" in text
    assert "test_database_errors_postgres.py" in text, "barisnya di kode tetap terlihat"


def test_a_wrapped_error_is_cleaned_too(refused, caplog):
    try:
        raise RuntimeError("Impor gagal") from refused
    except RuntimeError:
        logging.getLogger("impor").exception("Gagal")

    text = logging.Formatter().format(caplog.records[-1])
    assert "RuntimeError: Impor gagal" in text and "NotNullViolation" in text
    assert ADDRESS not in text


def test_an_error_inside_the_message_is_cleaned(refused, caplog):
    logging.getLogger("riwayat").error("Gagal untuk %s: %s", "sari", refused)
    logging.getLogger("riwayat").error("Gagal: %s", refused.orig)

    assert ADDRESS not in caplog.text
    assert "Gagal untuk sari: IntegrityError (NotNullViolation, 23502)" in caplog.text


def test_a_taken_email_is_named_by_its_rule(pg_session, caplog):
    email = f"{uuid.uuid4().hex[:8]}@example.com"
    for _ in range(2):
        pg_session.add(User(username=f"log_{uuid.uuid4().hex[:8]}", role="owner", pin_hash="x", email=email))
    with pytest.raises(IntegrityError) as error:
        pg_session.commit()

    logging.getLogger("akun").error("Gagal: %s", error.value)

    assert email not in caplog.text
    # Email punya dua indeks unik, dan PostgreSQL menyebut salah satunya.
    assert re.search(r"IntegrityError \(UniqueViolation, 23505, \w+_users_email\w*\)", caplog.text)


def test_a_failed_connection_keeps_its_reason(caplog):
    with pytest.raises(OperationalError) as error:
        create_engine("postgresql+psycopg2://x:x@127.0.0.1:1/x").connect()

    logging.getLogger("SystemHealth").error("Database terputus: %s", error.value)

    assert "127.0.0.1" in caplog.text
    assert isinstance(error.value.orig, psycopg2.Error)
