"""Undangan dan reset PIN memakai token sekali pakai di alamatnya, dan token itu tidak boleh masuk log (SPEC 4.12)."""
import logging
import re

TOKEN_IN_PATH = re.compile(r"(/(?:invite-preview|accept-invite|reset-password)/)[^/?\s]+")


def hide_tokens(text: str) -> str:
    return TOKEN_IN_PATH.sub(r"\1***", text)


class HideTokensFilter(logging.Filter):
    """Dipasang di log akses uvicorn, yang menulis alamat setiap permintaan."""

    def filter(self, record: logging.LogRecord) -> bool:
        if isinstance(record.args, tuple):
            record.args = tuple(hide_tokens(arg) if isinstance(arg, str) else arg for arg in record.args)
        return True
