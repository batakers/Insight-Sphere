"""Impor barang di PostgreSQL sungguhan: berkas penuh, foreign key, dan dua impor yang sama bersamaan."""
from __future__ import annotations

import io
import threading
import time
import uuid

from openpyxl import Workbook, load_workbook
from sqlalchemy.orm import Session

from domains.branches.models import Branch
from domains.inventory import product_import, workbook_reader
from domains.inventory.exceptions import ImportChangedError
from domains.inventory.models import Inventory, Product, StockMovement
from tests.integration.test_stock_guard_postgres import _seed_cashier, _seed_inventory
from tests.integration.test_stock_movements_postgres import _run_together

HEADERS = ["SKU", "Barcode", "Nama barang", "Kategori", "Harga jual"]


def _file(prefix: str, count: int, stock_column: str) -> bytes:
    book = Workbook()
    book.active.append([*HEADERS, stock_column])
    for number in range(count):
        book.active.append([f"{prefix}-{number}", f"{prefix}{number}", f"Barang {number}", "Sembako", 1_000, 3])
    book.active.append([f"{prefix}-salah", None, None, "Sembako", 1_000, 3])
    buffer = io.BytesIO()
    book.save(buffer)
    return buffer.getvalue()


def _branch(session: Session) -> tuple[int, uuid.UUID, str]:
    _, store_nbr = _seed_inventory(session, stock=1)
    session.query(Branch).filter_by(store_nbr=store_nbr).update({"name": f"Cabang {store_nbr}"})
    session.commit()
    return store_nbr, _seed_cashier(session, store_nbr).user_id, f"Stok Cabang {store_nbr}"


def test_a_full_file_is_saved_in_one_go(pg_session: Session) -> None:
    store_nbr, user_id, stock_column = _branch(pg_session)
    prefix = uuid.uuid4().hex[:8]
    content = _file(prefix, workbook_reader.MAX_ROWS - 1, stock_column)

    started = time.monotonic()
    sheet = product_import.read_products(pg_session, content, store_nbr)
    job_id = product_import.save_products(pg_session, sheet, user_id)
    seconds = time.monotonic() - started

    products = pg_session.query(Product.id).filter(Product.sku.startswith(prefix))
    assert products.count() == workbook_reader.MAX_ROWS - 1
    stocks = pg_session.query(Inventory.id).filter(Inventory.product_id.in_(products))
    assert stocks.count() == workbook_reader.MAX_ROWS - 1
    assert pg_session.query(StockMovement).filter(StockMovement.inventory_id.in_(stocks)).count() == stocks.count()
    rows = list(load_workbook(product_import.failed_rows(pg_session, job_id)).active.values)
    assert rows[0] == (*HEADERS, stock_column, "Masalah")
    assert (rows[1][0], rows[1][-1]) == (f"{prefix}-salah", "Nama barang belum diisi.")
    assert seconds < 25, f"impor {workbook_reader.MAX_ROWS} baris butuh {seconds:.0f} detik"


def test_the_same_file_twice_at_once_is_saved_once(pg_session: Session) -> None:
    store_nbr, user_id, stock_column = _branch(pg_session)
    prefix = uuid.uuid4().hex[:8]
    content = _file(prefix, 3, stock_column)

    both_checked = threading.Barrier(2, timeout=60)

    def job(db):
        sheet = product_import.read_products(db, content, store_nbr)
        both_checked.wait()  # keduanya sudah selesai memeriksa sebelum ada yang menyimpan
        return product_import.save_products(db, sheet, user_id)

    results = _run_together(pg_session, [job, job])

    assert sorted(type(result).__name__ for result in results) == sorted(["UUID", ImportChangedError.__name__])
    assert pg_session.query(Product).filter(Product.sku.startswith(prefix)).count() == 3
