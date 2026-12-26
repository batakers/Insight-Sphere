"""Pekerjaan berkala akun, dijadwalkan di `main.py`."""
import logging

from core.database import SessionLocal
from domains.identity import service

logger = logging.getLogger(__name__)


def forget_old_failed_logins_tick() -> None:
    """Hapus percobaan masuk gagal yang sudah lewat 90 hari. Gagal sekali dicoba lagi di putaran berikutnya."""
    try:
        with SessionLocal() as db:
            deleted = service.forget_old_failed_logins(db)
        if deleted:
            logger.info("[Identity] %s failed sign-ins older than 90 days were deleted.", deleted)
    except Exception:
        logger.exception("[Identity] Deleting old failed sign-ins failed.")
