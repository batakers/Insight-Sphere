"""Saran restok dari penjualan toko sendiri (SPEC 4.7). Dihitung saat diminta, tanpa batch."""
from collections import defaultdict
from datetime import timedelta, timezone
from typing import Optional

from sqlalchemy.orm import Session

from core import clock
from domains.inventory import repository as inv_repo
from domains.inventory.service import determine_stock_status
from domains.restock import repository
from domains.restock.rules import WINDOW_DAYS, advise, sales_days

_STATES = {"OUT_OF_STOCK": "out", "CRITICAL": "critical"}


def _first_day_in_wib(created_at):
    """SQLite mengembalikan waktu tanpa zona; yang tersimpan selalu UTC."""
    aware = created_at.replace(tzinfo=timezone.utc) if created_at.tzinfo is None else created_at
    return aware.astimezone(clock.WIB).date()


def list_advice(db: Session, store_nbr: Optional[int]) -> dict:
    """Barang yang stoknya tidak cukup untuk 2 minggu, per cabang aktif. Hari ini belum dihitung."""
    today = clock.today_wib()
    first_day = today - timedelta(days=WINDOW_DAYS)
    weeks: dict[tuple, list[int]] = defaultdict(lambda: [0] * repository.WEEKS)
    for row in repository.list_weekly_sales(db, first_day, store_nbr):
        weeks[row.product_id, row.store_nbr][row.week] = int(row.sold)

    items = []
    for row in inv_repo.list_stock_to_restock(db, store_nbr):
        sold = weeks[row.product_id, row.store_nbr]
        advice = advise(
            sold=sum(sold),
            days=sales_days(_first_day_in_wib(row.created_at), today),
            stock=row.current_stock,
            minimum=row.min_stock,
            pack_size=row.pack_size,
        )
        if advice is None:
            continue
        status = determine_stock_status(row.current_stock, row.min_stock, row.max_stock, row.reorder_point)
        items.append({
            **{name: getattr(row, name) for name in (
                "product_id", "sku", "name", "category", "unit", "supplier", "store_nbr", "branch_name",
                "current_stock", "min_stock", "pack_size",
            )},
            "state": _STATES.get(status, "reorder"),
            "weeks": sold,
            "weekly_average": advice.weekly_average,
            "two_weeks": advice.two_weeks,
            "needed": advice.needed,
            "quantity": advice.quantity,
            "days_left": advice.days_left,
            "cost_price": row.cost_price or None,
            "cost": advice.quantity * row.cost_price if row.cost_price else None,
        })
    items.sort(key=lambda item: (
        item["days_left"] is None, item["days_left"] or 0, item["current_stock"] > 0, item["name"].lower(),
        item["store_nbr"],
    ))
    return {"date_from": first_day, "date_to": today - timedelta(days=1), "items": items}
