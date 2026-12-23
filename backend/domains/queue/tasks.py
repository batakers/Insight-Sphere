"""Pekerjaan berkala antrian, dijadwalkan di `main.py`."""
import logging

from core.database import SessionLocal
from domains.queue import service

logger = logging.getLogger(__name__)


def forget_old_phones_tick() -> None:
    """Hapus nomor HP yang sudah lewat 30 hari. Gagal sekali tidak apa-apa: dicoba lagi di putaran berikutnya."""
    try:
        with SessionLocal() as db:
            cleared = service.forget_old_phones(db)
        if cleared:
            logger.info("[Queue] %s customer phone numbers older than 30 days were deleted.", cleared)
    except Exception:
        logger.exception("[Queue] Deleting old customer phone numbers failed.")
