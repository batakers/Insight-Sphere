"""Yang tidak boleh masuk log: kode di alamat (undangan, reset PIN, struk) dan isi baris database (SPEC 4.12)."""
import logging
import re
import traceback

import psycopg2
from sqlalchemy.exc import DBAPIError

TOKEN_IN_PATH = re.compile(r"(/(?:invite-preview|accept-invite|reset-password|receipts)/)[^/?\s]+")


def hide_tokens(text: str) -> str:
    return TOKEN_IN_PATH.sub(r"\1***", text)


class HideTokensFilter(logging.Filter):
    """Dipasang di log akses uvicorn, yang menulis alamat setiap permintaan."""

    def filter(self, record: logging.LogRecord) -> bool:
        if isinstance(record.args, tuple):
            record.args = tuple(hide_tokens(arg) if isinstance(arg, str) else arg for arg in record.args)
        return True


def _describe(error: BaseException) -> str:
    """Kelas, SQLSTATE, dan nama aturannya. Pesan PostgreSQL bisa memuat isi barisnya: "Key (email)=(...)"."""
    cause = getattr(error, "orig", None) or error
    if getattr(cause, "pgcode", None) is None:  # gagal tersambung: belum ada baris, dan alasannya perlu terbaca
        return str(error)
    details = [type(cause).__name__, cause.pgcode, cause.diag.constraint_name]
    return f"{type(error).__name__} ({', '.join(filter(None, details))})"


def _chain(error: BaseException) -> list[BaseException]:
    """Kesalahan ini dan penyebabnya, yang paling awal lebih dulu."""
    found = []
    while error is not None and error not in found:
        found.append(error)
        error = error.__cause__ or (None if error.__suppress_context__ else error.__context__)
    return found[::-1]


def _is_database_error(error: object) -> bool:
    return isinstance(error, (DBAPIError, psycopg2.Error))


def _traceback_without_rows(errors: list[BaseException]) -> str:
    return "\n\n".join(
        "Traceback (most recent call last):\n" + "".join(traceback.format_tb(error.__traceback__))
        + (_describe(error) if _is_database_error(error) else "".join(traceback.format_exception_only(error)).rstrip())
        for error in errors
    )


class RecordWithoutRows(logging.LogRecord):
    """Dipakai semua logger, juga milik uvicorn dan penjadwal, yang menulis sendiri kesalahan yang tidak tertangani."""

    def __init__(self, name, level, pathname, lineno, msg, args, exc_info, *rest, **extra) -> None:
        super().__init__(name, level, pathname, lineno, msg, args, exc_info, *rest, **extra)
        if isinstance(self.args, tuple):
            self.args = tuple(_describe(arg) if _is_database_error(arg) else arg for arg in self.args)
        errors = _chain(exc_info[1]) if exc_info else []
        if any(map(_is_database_error, errors)):
            self.exc_info, self.exc_text = None, _traceback_without_rows(errors)
