"""Ekspor daftar barang ke Excel, dengan kolom yang sama seperti template impor (SPEC 4.6)."""
from typing import IO, Any, Optional

from sqlalchemy.orm import Session

from core.spreadsheet import write_excel
from domains.inventory import service as inv_service
from domains.inventory.product_import import LABELS, TEXT_COLUMNS, stock_columns


def _one_or_range(values: list[int]) -> int | str | None:
    """Batas yang berbeda per cabang ditulis "4–10", seperti di Inventaris."""
    if not values:
        return None
    least, most = min(values), max(values)
    return least if least == most else f"{least}–{most}"


def _whole(amount: float) -> int | float:
    return int(amount) if float(amount).is_integer() else amount


def _line(product: dict[str, Any], store_nbrs: list[int]) -> list[Any]:
    stocks = {stock["store_nbr"]: stock for stock in product["stocks"]}
    values = {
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
    return [
        *(values[name] for name in LABELS),
        *(stocks[store_nbr]["current_stock"] if store_nbr in stocks else None for store_nbr in store_nbrs),
    ]


def export_products(db: Session, store_nbr: Optional[int]) -> IO[bytes]:
    """Semua barang aktif, urut nama, dengan stok sekarang di setiap cabang dalam cakupan."""
    stock_labels = stock_columns(db, store_nbr)
    products = inv_service.get_stock_matrix(db, store_nbr)["products"]
    db.commit()  # koneksinya tidak ditahan selama berkasnya ditulis
    store_nbrs = list(stock_labels.values())
    return write_excel(
        "Barang",
        [*LABELS.values(), *stock_labels],
        (_line(product, store_nbrs) for product in products),
        text_columns=TEXT_COLUMNS,
    )
