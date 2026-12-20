"""Query laporan penjualan (R7) jalan di Postgres: potongan jam kolom TIME, CASE per jendela, seri, metode bayar."""

from __future__ import annotations

import random
import uuid
from datetime import date, datetime, time

from sqlalchemy.orm import Session

from core.clock import WIB
from domains.branches.models import Branch
from domains.inventory.models import Product
from domains.reporting.service import get_sales_overview
from domains.sales.models import Transaction, TransactionItem

AS_OF = datetime(2026, 12, 18, 14, 30, tzinfo=WIB)  # Jumat


def _sale(
    session: Session, store_nbr: int, day: date, hhmm: str, amount: float, product=None, quantity: int = 1,
    method: str = "CASH",
):
    transaction = Transaction(
        store_nbr=store_nbr,
        date=day,
        time=time.fromisoformat(hhmm),
        total_amount=amount,
        payment_method=method,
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


def test_sales_overview_on_postgres(pg_session: Session):
    store_nbr = random.randint(100_000, 999_999)
    pg_session.add(
        Branch(store_nbr=store_nbr, branch_code=f"PG-LAP-{store_nbr}", name="Cabang Laporan", address="Jl. Laporan")
    )
    kertas = Product(sku=f"PG-LAP-{uuid.uuid4().hex[:8]}", name="Kertas", family="SCHOOL AND OFFICE SUPPLIES",
                     category="ATK", base_price=50_000.0, cost_price=1.0)
    pulpen = Product(sku=f"PG-LAP-{uuid.uuid4().hex[:8]}", name="Pulpen", family="SCHOOL AND OFFICE SUPPLIES",
                     category="ATK", base_price=5_000.0, cost_price=1.0)
    pg_session.add_all([kertas, pulpen])
    pg_session.flush()

    # 1-18 Nov sampai 14.30: 1 Nov 00.00 40k, 18 Nov 14.30 10k. 18 Nov 14.31 dan 30 Nov hanya di bulan lalu penuh.
    _sale(pg_session, store_nbr, date(2026, 11, 1), "00:00", 40_000)
    _sale(pg_session, store_nbr, date(2026, 11, 18), "14:30", 10_000)
    _sale(pg_session, store_nbr, date(2026, 11, 18), "14:31", 7_000)
    _sale(pg_session, store_nbr, date(2026, 11, 30), "23:59", 3_000)
    # 1-18 Des sampai 14.30: Kertas 100k (QRIS), Pulpen 30k. 18 Des 14.31 sesudah as_of.
    _sale(pg_session, store_nbr, date(2026, 12, 1), "00:00", 100_000, kertas, 2, method="QRIS")
    _sale(pg_session, store_nbr, date(2026, 12, 18), "14:30", 30_000, pulpen, 6)
    _sale(pg_session, store_nbr, date(2026, 12, 18), "14:31", 50_000, kertas, 1)

    data = get_sales_overview(pg_session, period="month", store_nbr=store_nbr, as_of=AS_OF)

    assert (data.windows.compare.date_to, data.windows.compare.until) == (date(2026, 11, 18), time(14, 30))
    assert [(b.store_nbr, b.current.revenue, b.current.transactions, b.compare.revenue, b.compare.transactions)
            for b in data.branches] == [(store_nbr, 130_000.0, 2, 50_000.0, 2)]
    assert (data.totals.current.revenue, data.totals.current.average_ticket) == (130_000.0, 65_000.0)
    assert (data.totals.previous.revenue, data.totals.previous.transactions) == (60_000.0, 4)
    assert [(p.name, p.revenue, p.quantity, p.share_of_top) for p in data.top_products] == [
        ("Kertas", 100_000.0, 2, 1.0),
        ("Pulpen", 30_000.0, 6, 0.3),
    ]
    assert data.series_unit == "day"
    assert len(data.series) == 18
    assert [(s.key, s.revenue, s.is_partial) for s in data.series if s.revenue] == [
        ("2026-12-01", 100_000.0, False),
        ("2026-12-18", 30_000.0, True),
    ]
    assert sum(s.revenue for s in data.series) == data.totals.current.revenue
    assert [(m.method, m.revenue, m.transactions) for m in data.payment_methods] == [
        ("QRIS", 100_000.0, 1),
        ("CASH", 30_000.0, 1),
    ]

    year = get_sales_overview(pg_session, period="year", store_nbr=store_nbr, as_of=AS_OF)
    assert year.series_unit == "month"
    assert [(s.key, s.revenue) for s in year.series if s.revenue] == [("2026-11", 60_000.0), ("2026-12", 130_000.0)]
