"""Ekspor daftar barang ke Excel, dengan kolom yang sama seperti template impor (SPEC 4.6)."""
from typing import Any, Optional

from sqlalchemy.orm import Session

from domains.inventory import service as inv_service
from domains.inventory.product_import import LABELS, book_bytes, new_book, stock_columns, write_text


def _one_or_range(values: list[int]) -> int | str | None:
    """Batas yang berbeda per cabang ditulis "4–10", seperti di Inventaris."""
    if not values:
        return None
    least, most = min(values), max(values)
    return least if least == most else f"{least}–{most}"


def _whole(amount: float) -> int | float:
    return int(amount) if float(amount).is_integer() else amount


def export_products(db: Session, store_nbr: Optional[int]) -> bytes:
    """Semua barang aktif, urut nama, dengan stok sekarang di setiap cabang dalam cakupan."""
    stock_labels = stock_columns(db, store_nbr)
    headers = [*LABELS.values(), *stock_labels]
    book = new_book(headers)
    sheet = book.active
    for number, product in enumerate(inv_service.get_stock_matrix(db, store_nbr)["products"], start=2):
        stocks = {stock["store_nbr"]: stock for stock in product["stocks"]}
        values: dict[str, Any] = {
            "sku": product["sku"],
            "barcode": product["barcode"],
            "name": product["name"],
            "category": product["category"],
            "unit": product["unit"],
            "base_price": _whole(product["price"]),
            "cost_price": _whole(product["cost_price"]) or None,
            "supplier": product["supplier"],
            "pack_size": product["pack_size"],
            "min_stock": _one_or_range([stock["min_stock"] for stock in stocks.values()]),
            "reorder_point": _one_or_range([stock["reorder_point"] for stock in stocks.values()]),
        }
        line = [values[name] for name in LABELS]
        line += [stocks[nbr]["current_stock"] if nbr in stocks else None for nbr in stock_labels.values()]
        for index, value in enumerate(line, start=1):
            cell = sheet.cell(row=number, column=index)
            if isinstance(value, str):
                write_text(cell, value)
            else:
                cell.value = value
    return book_bytes(book)
