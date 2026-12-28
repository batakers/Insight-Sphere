"""DB health monitor — periodic SELECT 1 + audit fail event, dan keadaan database untuk `/health`."""

from __future__ import annotations

import logging
import math
from time import monotonic

from sqlalchemy import text
from starlette.concurrency import run_in_threadpool

from core.database import RequestSession, SessionLocal
from domains.observability.models import AuditEvent

EVENT_DB_HEALTH_FAIL = "DB_HEALTH_FAIL"
CHECK_SECONDS = 5

logger = logging.getLogger("SystemHealth.DB")


def _ask_database() -> str:
    try:
        with RequestSession() as db:
            db.execute(text("SELECT 1"))
        return "connected"
    except Exception as exc:
        logger.error("Health check gagal! Database terputus. Reason: %s", exc)
        return "disconnected"


class DatabaseState:
    """
    Hasil pemeriksaan terakhir. `/health` terbuka untuk umum dan tidak ikut batas permintaan, jadi paling banyak
    satu pemeriksaan berjalan; yang datang selama itu mendapat hasil sebelumnya, kecuali kalau pemeriksaannya
    sendiri menggantung.
    """

    def __init__(self) -> None:
        self.last = "unknown"
        self.checked_at = -math.inf
        self.checking = False

    async def read(self) -> str:
        due = monotonic() - self.checked_at >= CHECK_SECONDS
        if self.checking:
            return "disconnected" if due else self.last
        if due:
            self.checking, self.checked_at = True, monotonic()
            try:
                self.last = await run_in_threadpool(_ask_database)
            finally:
                self.checking, self.checked_at = False, monotonic()
        return self.last


database_state = DatabaseState()


def db_healthcheck_tick() -> None:
    """Coba SELECT 1. Kalau gagal, tulis AuditEvent dan log."""
    db = SessionLocal()
    try:
        db.execute(text("SELECT 1"))
        return
    except Exception as exc:  # pragma: no cover - log path saja
        logger.error("DB healthcheck failed: %s", exc)
        try:
            audit = AuditEvent(
                store_nbr=None,
                event_type=EVENT_DB_HEALTH_FAIL,
                event_data={"error": str(exc)[:500]},
            )
            db.add(audit)
            db.commit()
        except Exception as audit_exc:  # pragma: no cover
            logger.error("Failed to record DB_HEALTH_FAIL audit: %s", audit_exc)
            db.rollback()
    finally:
        db.close()


__all__ = ["EVENT_DB_HEALTH_FAIL", "DatabaseState", "database_state", "db_healthcheck_tick"]