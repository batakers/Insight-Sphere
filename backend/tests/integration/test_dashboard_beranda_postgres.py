"""Query Beranda (R5) jalan di Postgres: jam dari kolom TIME, potongan jam, median, dan terlaris."""

from __future__ import annotations

import random
import uuid
from datetime import date, datetime, time, timedelta

from sqlalchemy.orm import Session

from core.clock import WIB
from domains.branches.models import Branch
from domains.dashboard.service import get_dashboard_beranda
from domains.inventory.models import Product
from domains.sales.models import Transaction, TransactionItem

TODAY = date(2026, 12, 18)  # Jumat
AS_OF = datetime(2026, 12, 18, 14, 30, tzinfo=WIB)


def _sale(session: Session, store_nbr: int, day: date, hhmm: str, amount: float, product=None, quantity: int = 1):
    transaction = Transaction(
        store_nbr=store_nbr,
        date=day,
        time=time.fromisoformat(hhmm),
        total_amount=amount,
        payment_method="CASH",
    )
    session.add(transaction)
    session.flush()
    if product is not None:
        session.add(
            TransactionItem(
                transaction_id=transaction.id,
                product_id=product.id,
                quantity=quantity,
                unit_price_at_time=amount / quantity,
                subtotal=amount,
            )
        )
        session.flush()


def test_beranda_summary_on_postgres(pg_session: Session):
    store_nbr = random.randint(100_000, 999_999)
    pg_session.add(
        Branch(
            store_nbr=store_nbr,
            branch_code=f"PG-BRD-{store_nbr}",
            name="Cabang Beranda",
            address="Jl. Beranda",
            opening_time=time(8),
        )
    )
    kopi = Product(sku=f"PG-BRD-{uuid.uuid4().hex[:8]}", name="Kopi", family="GROCERY I", category="Sembako",
                   base_price=10_000.0, cost_price=1.0)
    teh = Product(sku=f"PG-BRD-{uuid.uuid4().hex[:8]}", name="Teh", family="GROCERY I", category="Sembako",
                  base_price=5_000.0, cost_price=1.0)
    pg_session.add_all([kopi, teh])
    pg_session.flush()

    # Jumat pembanding: sampai 14.30 = 80k, 100k, 120k, 200k -> median 110k. Sesudahnya tidak dihitung.
    for weeks, amount in ((1, 200_000), (2, 100_000), (3, 120_000), (4, 80_000)):
        day = TODAY - timedelta(weeks=weeks)
        _sale(pg_session, store_nbr, day, "10:00", amount)
        _sale(pg_session, store_nbr, day, "14:31", 500_000)
    # Kemarin: 09.15 20k, 14.20 5k, 14.40 7k (sesudah jam yang sama).
    yesterday = TODAY - timedelta(days=1)
    _sale(pg_session, store_nbr, yesterday, "09:15", 20_000)
    _sale(pg_session, store_nbr, yesterday, "14:20", 5_000)
    _sale(pg_session, store_nbr, yesterday, "14:40", 7_000)
    # Hari ini: 08.15 Kopi 30k, 14.10 Teh 25k, 14.45 Kopi 50k (sesudah as_of).
    _sale(pg_session, store_nbr, TODAY, "08:15", 30_000, kopi, 3)
    _sale(pg_session, store_nbr, TODAY, "14:10", 25_000, teh, 5)
    _sale(pg_session, store_nbr, TODAY, "14:45", 50_000, kopi, 5)

    data = get_dashboard_beranda(pg_session, store_nbr=store_nbr, as_of=AS_OF)

    assert [(b.hour, b.revenue, b.yesterday_revenue, b.is_partial) for b in data.hourly.buckets] == [
        (8, 30_000.0, 0.0, False),
        (9, 0.0, 20_000.0, False),
        (10, 0.0, 0.0, False),
        (11, 0.0, 0.0, False),
        (12, 0.0, 0.0, False),
        (13, 0.0, 0.0, False),
        (14, 25_000.0, 5_000.0, True),
    ]
    assert data.hourly.today_total == 55_000.0
    assert data.hourly.yesterday_same_time_total == 25_000.0
    assert data.hourly.yesterday_same_time_transactions == 2  # 09.15 dan 14.20; 14.40 sesudahnya
    branch = data.branches_7d.branches[0]
    today_cell = branch.days[-1]
    assert (today_cell.revenue, today_cell.usual, today_cell.reference_days) == (55_000.0, 110_000.0, 4)
    assert today_cell.ratio == 0.5
    assert branch.days[-2].revenue == 32_000.0  # kemarin sehari penuh
    assert branch.last_sale_at == datetime(2026, 12, 18, 14, 10, tzinfo=WIB)
    assert [(p.name, p.revenue, p.quantity, p.share_of_top) for p in data.top_products_today] == [
        ("Kopi", 30_000.0, 3, 1.0),
        ("Teh", 25_000.0, 5, 25_000 / 30_000),
    ]
