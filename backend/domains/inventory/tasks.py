"""Pekerjaan berkala barang, dijadwalkan di `main.py`."""
import logging

from core.database import SessionLocal
from domains.inventory import product_import

logger = logging.getLogger(__name__)


def forget_old_failed_rows_tick() -> None:
    """Hapus baris impor gagal yang sudah lewat 30 hari. Gagal sekali dicoba lagi di putaran berikutnya."""
    try:
        with SessionLocal() as db:
            deleted = product_import.forget_old_failed_rows(db)
        if deleted:
            logger.info("[Inventory] %s failed import rows older than 30 days were deleted.", deleted)
    except Exception:
        logger.exception("[Inventory] Deleting old failed import rows failed.")
