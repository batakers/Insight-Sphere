"""Data demo di PostgreSQL sungguhan: urutan foreign key, kunci tabel, dan dibuat ulang dari awal."""
from __future__ import annotations

from sqlalchemy import create_engine, func, select
from sqlalchemy.orm import Session

from core import clock
from domains.identity.constants import ROLE_ADMIN
from domains.identity.models import User
from domains.sales.models import Transaction
from scripts.demo import reset
from tests.integration.test_alembic_upgrade import (  # noqa: F401  (fixture)
    _alembic,
    _assert_ok,
    fresh_alembic_database,
)


def test_demo_data_fills_and_refills_a_migrated_database(fresh_alembic_database: str) -> None:  # noqa: F811
    _assert_ok(_alembic(fresh_alembic_database, "upgrade", "head"))
    engine = create_engine(fresh_alembic_database, pool_pre_ping=True)
    try:
        with Session(engine) as db:
            admin = User(username="pemilik_toko", full_name="Admin", role=ROLE_ADMIN, pin_hash="x")
            db.add(admin)
            db.commit()
            admin_id = admin.id
            reset.mark_demo(db)
            counts = reset.reset_demo(db)
            assert reset.reset_demo(db)["transactions"] == counts["transactions"]

            assert db.scalar(select(func.count()).select_from(Transaction)) == counts["transactions"]
            assert db.scalar(select(func.max(Transaction.date))) == clock.today_wib()
            # Kolom hitungan database cocok dengan nilai yang diisi.
            wrong = select(func.count()).select_from(Transaction).where(
                Transaction.subtotal_amount
                != Transaction.total_amount + Transaction.discount_amount + Transaction.promo_amount
            )
            assert db.scalar(wrong) == 0
            assert db.get(User, admin_id) is not None
    finally:
        engine.dispose()
