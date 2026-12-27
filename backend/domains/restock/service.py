"""Saran restok dari penjualan toko sendiri (SPEC 4.7). Dihitung saat diminta, tanpa batch."""
from collections import defaultdict
from datetime import timedelta, timezone
from typing import Optional

from sqlalchemy.orm import Session

from core import clock
from domains.inventory import repository as inv_repo
from domains.inventory.product_import import book_bytes, new_book, write_text
from domains.inventory.service import determine_stock_status
from domains.restock import repository
from domains.restock.rules import WINDOW_DAYS, advise, sales_days, two_week_sales
from domains.restock.schemas import ShoppingLine

MOST_BRANCHES = 3
MAX_ITEMS = 1_000  # sama dengan isi terbanyak satu daftar belanja
_NO_SALES = [0] * repository.WEEKS
_STATES = {"OUT_OF_STOCK": "out", "CRITICAL": "critical", "LOW": "reorder"}
_LIST_HEADERS = [
    "Supplier", "Barang", "SKU", "Cabang", "Jumlah", "Satuan", "Dus", "Harga modal", "Perkiraan biaya",
]


class UnknownItemError(Exception):
    """Barangnya sudah tidak dijual di cabang itu."""


def _first_day_in_wib(created_at):
    """SQLite mengembalikan waktu tanpa zona; yang tersimpan selalu UTC."""
    aware = created_at.replace(tzinfo=timezone.utc) if created_at.tzinfo is None else created_at
    return aware.astimezone(clock.WIB).date()


def list_advice(db: Session, store_nbr: Optional[int], *, compare_branches: bool = False) -> dict:
    """
    Barang yang stoknya tidak cukup untuk 2 minggu, per cabang aktif. Hari ini belum dihitung.
    `compare_branches`: sebutkan juga cabang lain yang kelebihan stok (admin dan pemilik).
    """
    today = clock.today_wib()
    first_day = today - timedelta(days=WINDOW_DAYS)
    scope = None if compare_branches else store_nbr
    weeks: dict[tuple, list[int]] = defaultdict(lambda: [0] * repository.WEEKS)
    for row in repository.list_weekly_sales(db, first_day, scope):
        weeks[row.product_id, row.store_nbr][row.week] = int(row.sold)

    levels = inv_repo.list_stock_levels(db, scope)
    # Yang paling cepat habis lebih dulu. Barisnya sudah urut nama dan cabang, dan rinciannya hanya dibaca
    # untuk yang dikirim: satu toko bisa punya 100.000 baris stok.
    found = []
    for level in levels:
        if store_nbr not in (None, level.store_nbr):
            continue
        sold = weeks.get((level.product_id, level.store_nbr), _NO_SALES)
        advice = advise(
            sold=sum(sold), days=sales_days(_first_day_in_wib(level.created_at), today), stock=level.current_stock,
            minimum=level.min_stock, pack_size=level.pack_size,
        )
        if advice is not None:
            found.append((level, sold, advice))
    found.sort(key=lambda item: (item[2].days_left is None, item[2].days_left or 0, item[0].current_stock > 0))
    sent = found[:MAX_ITEMS]
    product_ids = {level.product_id for level, _, _ in sent}
    details = {(row.product_id, row.store_nbr): row for row in inv_repo.list_stock_to_restock(db, product_ids)}

    spare: dict = defaultdict(list)
    if compare_branches:
        for level in levels:
            if level.product_id not in product_ids:
                continue
            sold = sum(weeks.get((level.product_id, level.store_nbr), _NO_SALES))
            days = sales_days(_first_day_in_wib(level.created_at), today)
            left = level.current_stock - two_week_sales(sold, days) - level.min_stock
            if left > 0:
                spare[level.product_id].append({
                    "store_nbr": level.store_nbr, "name": details[level.product_id, level.store_nbr].branch_name,
                    "current_stock": level.current_stock, "spare": left,
                })

    items = []
    for level, sold, advice in sent:
        row = details[level.product_id, level.store_nbr]
        status = determine_stock_status(row.current_stock, row.min_stock, row.max_stock, row.reorder_point)
        items.append({
            **{name: getattr(row, name) for name in (
                "product_id", "sku", "name", "category", "unit", "supplier", "store_nbr", "branch_name",
                "current_stock", "min_stock", "pack_size",
            )},
            "state": _STATES.get(status, "safe"),
            "weeks": sold,
            "weekly_average": advice.weekly_average,
            "two_weeks": advice.two_weeks,
            "needed": advice.needed,
            "quantity": advice.quantity,
            "days_left": advice.days_left,
            "cost_price": row.cost_price or None,
            "cost": advice.quantity * row.cost_price if row.cost_price else None,
            "other_branches": sorted(spare[row.product_id], key=lambda branch: -branch["spare"])[:MOST_BRANCHES],
        })
    return {
        "date_from": first_day, "date_to": today - timedelta(days=1), "items": items, "total_items": len(found),
    }


def shopping_list(db: Session, lines: list[ShoppingLine]) -> bytes:
    """Daftar belanja sebagai Excel, urut supplier. Nama dan harganya dibaca dari database, bukan dari kiriman."""
    wanted = inv_repo.list_stock_to_restock(db, {line.product_id for line in lines})
    known = {(row.product_id, row.store_nbr): row for row in wanted}
    if any((line.product_id, line.store_nbr) not in known for line in lines):
        raise UnknownItemError("An item is no longer sold at that branch.")
    rows = [(known[line.product_id, line.store_nbr], line.quantity) for line in lines]
    rows.sort(key=lambda pair: (
        not pair[0].supplier, (pair[0].supplier or "").lower(), pair[0].name.lower(), pair[0].store_nbr,
    ))

    book = new_book(_LIST_HEADERS)
    sheet = book.active
    sheet.title = "Daftar belanja"
    total = 0.0
    for number, (row, quantity) in enumerate(rows, start=2):
        cost = quantity * row.cost_price if row.cost_price else None
        total += cost or 0
        packs = round(quantity / row.pack_size, 2) if row.pack_size and row.pack_size > 1 else None
        values = [
            row.supplier or None, row.name, row.sku, row.branch_name, quantity, row.unit, packs,
            row.cost_price or None, cost,
        ]
        for index, value in enumerate(values, start=1):
            cell = sheet.cell(row=number, column=index)
            if isinstance(value, str):
                write_text(cell, value)
            else:
                cell.value = value
    sheet.cell(row=len(rows) + 2, column=1).value = "Total"
    sheet.cell(row=len(rows) + 2, column=len(_LIST_HEADERS)).value = total
    return book_bytes(book)
