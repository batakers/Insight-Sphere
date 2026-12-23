"""
Impor barang dari Excel (SPEC 4.6).

Hanya menambah barang baru. Berkas yang sama dikirim dua kali: sekali untuk diperiksa,
sekali untuk disimpan, jadi server tidak menyimpan keadaan di antaranya. Aturan tiap baris
sama dengan form Barang baru (`ProductCreate`).
"""
import io
import re
import zipfile
from collections import Counter
from dataclasses import dataclass, field
from typing import Any, Optional
from uuid import UUID, uuid4

from openpyxl import Workbook, load_workbook
from pydantic import ValidationError
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from core.base_model import get_utc_now
from domains.inventory import repository as inv_repo
from domains.inventory import service as inv_service
from domains.inventory.exceptions import ImportChangedError, ImportFileError, ImportJobNotFoundError
from domains.inventory.schemas import ProductCreate

MAX_BYTES = 4 * 1024 * 1024  # batas isi permintaan di Vercel 4,5 MB
MAX_UNPACKED_BYTES = 60 * 1024 * 1024
MAX_ROWS = 5_000
MAX_COLUMNS = 200
MAX_MONEY = 1_000_000_000
MAX_STOCK = 1_000_000
MAX_PACK = 10_000

JOB_NAME = "product_import"
PROBLEM_COLUMN = "Masalah"
STOCK_PREFIX = "Stok "

# (field ProductCreate, judul kolom, penjelasan di lembar Petunjuk). Urutan ini dipakai template dan ekspor.
COLUMNS = [
    ("sku", "SKU", "Wajib. Kode unik barang. SKU yang sudah ada dilewati."),
    ("barcode", "Barcode", "Boleh kosong. Angka di bawah garis barcode kemasan, tanpa spasi."),
    ("name", "Nama barang", "Wajib."),
    ("category", "Kategori", "Wajib. Contoh: Kertas."),
    ("unit", "Satuan", "Boleh kosong, menjadi pcs."),
    ("base_price", "Harga jual", "Wajib. Rupiah tanpa koma. Contoh: 48000."),
    ("cost_price", "Harga modal", "Boleh kosong kalau belum tahu."),
    ("supplier", "Supplier", "Boleh kosong."),
    ("pack_size", "Isi per dus", "Boleh kosong kalau dibeli satuan. Dipakai saran restok."),
    ("min_stock", "Minimum", "Boleh kosong, menjadi 10."),
    ("reorder_point", "Batas pesan", "Boleh kosong, menjadi 20. Tidak boleh di bawah minimum."),
]
LABELS = {name: label for name, label, _ in COLUMNS}
REQUIRED = ("sku", "name", "category", "base_price")
STOCK_HELP = "Stok awal di cabang itu. Kosong berarti tidak dijual di sana, 0 berarti dijual tetapi habis."

PROBLEM_TEXT = {
    "required": "{column} belum diisi.",
    "invalid": "{column} tidak sesuai.",
    "below_min": "{column} di bawah minimum.",
    "repeated": "{column} sama dengan baris {detail}.",
    "taken": "{column} sudah dipakai {detail}.",
}


@dataclass
class ImportRow:
    number: int
    cells: dict[str, Optional[str]]
    status: str = "new"
    problems: list[dict] = field(default_factory=list)
    product: Optional[ProductCreate] = None

    def fail(self, column: str, code: str, detail: Optional[str] = None) -> None:
        self.status = "error"
        self.problems.append({"column": column, "code": code, "detail": detail})

    @property
    def reason(self) -> str:
        return " ".join(PROBLEM_TEXT[item["code"]].format(**item) for item in self.problems)


@dataclass
class ImportSheet:
    headers: list[str]
    unknown_columns: list[str]
    rows: list[ImportRow]


def stock_columns(db: Session, store_nbr: Optional[int]) -> dict[str, int]:
    """Judul kolom stok per cabang aktif dalam cakupan. Nama kembar dibedakan nomornya."""
    branches = inv_repo.list_counted_branches(db, store_nbr)
    names = Counter(branch.name for branch in branches)
    return {
        f"{STOCK_PREFIX}{branch.name}" + (f" ({branch.store_nbr})" if names[branch.name] > 1 else ""): branch.store_nbr
        for branch in branches
    }


# ========================
# Membaca berkas
# ========================

def _text(value: Any) -> Optional[str]:
    """Isi sel sebagai teks. Barcode yang tersimpan sebagai angka tidak menjadi 8.99e+12 atau berakhiran .0."""
    if value is None:
        return None
    if isinstance(value, float) and value.is_integer():
        value = int(value)
    return str(value).strip() or None


def _whole(value: Any, most: int) -> Optional[int]:
    """Angka bulat 0 sampai `most`; "Rp 48.000" dibaca 48000. None kalau bukan angka bulat."""
    if isinstance(value, bool):
        return None
    if isinstance(value, float) and value.is_integer():
        value = int(value)
    if isinstance(value, str):
        text = re.sub(r"^rp\s*", "", value.strip(), flags=re.IGNORECASE)
        if not re.fullmatch(r"\d+|\d{1,3}(\.\d{3})+", text):
            return None
        value = int(text.replace(".", ""))
    return value if isinstance(value, int) and 0 <= value <= most else None


def _open_sheet(content: bytes):
    if len(content) > MAX_BYTES:
        raise ImportFileError("BERKAS_TERLALU_BESAR", "The file is too large.")
    try:
        with zipfile.ZipFile(io.BytesIO(content)) as package:
            if sum(entry.file_size for entry in package.infolist()) > MAX_UNPACKED_BYTES:
                raise ImportFileError("BERKAS_TERLALU_BESAR", "The file is too large.")
        sheet = load_workbook(io.BytesIO(content), read_only=True, data_only=True).worksheets[0]
        sheet.reset_dimensions()
        return sheet.iter_rows(values_only=True, max_col=MAX_COLUMNS)
    except ImportFileError:
        raise
    except Exception as error:  # openpyxl melempar banyak jenis error untuk berkas yang rusak
        raise ImportFileError("BERKAS_TIDAK_TERBACA", "The file is not a readable .xlsx workbook.") from error


def _read_rows(content: bytes) -> tuple[list[str], list[tuple[int, list[Any]]]]:
    """(judul kolom, [(nomor baris di Excel, isi sel)]) tanpa baris kosong."""
    lines = _open_sheet(content)
    try:
        headers = [_text(value) or "" for value in next(lines, ())]
        rows = []
        for number, line in enumerate(lines, start=2):
            if all(_text(value) is None for value in line):
                continue
            if len(rows) == MAX_ROWS:
                raise ImportFileError("BERKAS_TERLALU_BESAR", f"At most {MAX_ROWS} rows per file.", max_rows=MAX_ROWS)
            rows.append((number, list(line) + [None] * (len(headers) - len(line))))
    except ImportFileError:
        raise
    except Exception as error:
        raise ImportFileError("BERKAS_TIDAK_TERBACA", "The file is not a readable .xlsx workbook.") from error
    return headers, rows


# ========================
# Memeriksa baris
# ========================

def _fill_product(row: ImportRow, values: dict[str, Any], stock_labels: dict[str, int]) -> None:
    """Isi `row.product`, atau catat sel yang salah."""
    for name in REQUIRED:
        if _text(values.get(LABELS[name])) is None:
            row.fail(LABELS[name], "required")

    def number(label: str, most: int, *, least: int = 0, empty: Optional[int] = None) -> Optional[int]:
        if _text(values.get(label)) is None:
            return empty
        value = _whole(values[label], most)
        if value is None or value < least:
            row.fail(label, "invalid")
            return None
        return value

    price = number(LABELS["base_price"], MAX_MONEY, least=1)
    cost = number(LABELS["cost_price"], MAX_MONEY, empty=0)
    pack_size = number(LABELS["pack_size"], MAX_PACK, least=1)
    minimum = number(LABELS["min_stock"], MAX_STOCK, empty=10)
    reorder = number(LABELS["reorder_point"], MAX_STOCK, empty=20)
    if minimum is not None and reorder is not None and reorder < minimum:
        row.fail(LABELS["reorder_point"], "below_min")
    stocks = {store_nbr: number(label, MAX_STOCK) for label, store_nbr in stock_labels.items()}
    if row.problems:
        return

    text_fields = ("sku", "barcode", "name", "category", "unit", "supplier")
    texts = {name: _text(values.get(LABELS[name])) for name in text_fields}
    try:
        row.product = ProductCreate(
            **{**texts, "unit": texts["unit"] or "pcs"},
            base_price=price,
            cost_price=cost,
            pack_size=pack_size,
            initial_stocks=[
                {"store_nbr": store_nbr, "quantity": quantity, "min_stock": minimum, "reorder_point": reorder}
                for store_nbr, quantity in stocks.items()
                if quantity is not None
            ],
        )
    except ValidationError as error:
        for name in dict.fromkeys(str(item["loc"][0]) for item in error.errors()):
            row.fail(LABELS[name], "invalid")


def _check_unique(db: Session, rows: list[ImportRow]) -> None:
    """SKU yang sudah ada dilewati; SKU atau barcode yang kembar di berkas atau di toko ditolak."""
    skus = {row.number: (row.cells.get(LABELS["sku"]) or "").lower() for row in rows}
    known = inv_repo.list_used_skus(db, {sku for sku in skus.values() if sku})
    holders = inv_repo.list_barcode_holders(
        db, {row.product.barcode.lower() for row in rows if row.product and row.product.barcode}
    )
    first_sku: dict[str, int] = {}
    first_barcode: dict[str, int] = {}
    for row in rows:
        sku = skus[row.number]
        if sku and sku in known:
            row.status, row.problems, row.product = "exists", [], None
            continue
        if sku and sku in first_sku:
            row.fail(LABELS["sku"], "repeated", str(first_sku[sku]))
        elif sku:
            first_sku[sku] = row.number
        barcode = row.product.barcode.lower() if row.product and row.product.barcode else None
        if barcode is None:
            continue
        if barcode in holders:
            row.fail(LABELS["barcode"], "taken", holders[barcode])
        elif barcode in first_barcode:
            row.fail(LABELS["barcode"], "repeated", str(first_barcode[barcode]))
        else:
            first_barcode[barcode] = row.number


def read_products(db: Session, content: bytes, store_nbr: Optional[int]) -> ImportSheet:
    """Baca dan periksa setiap baris. `store_nbr` membatasi kolom stok ke satu cabang (manajer stok)."""
    headers, lines = _read_rows(content)
    stock_labels = stock_columns(db, store_nbr)
    names = {label.casefold(): label for label in (*LABELS.values(), *stock_labels, PROBLEM_COLUMN)}
    columns = [names.get(header.casefold()) for header in headers]

    missing = [LABELS[name] for name in REQUIRED if LABELS[name] not in columns]
    if missing:
        raise ImportFileError("KOLOM_TIDAK_ADA", f"Missing columns: {missing}.", columns=missing)
    if not lines:
        raise ImportFileError("BERKAS_KOSONG", "The file has no rows.")

    rows = []
    for number, line in lines:
        # Judul yang muncul dua kali: yang paling kiri dipakai.
        values: dict[str, Any] = {}
        for column, value in zip(columns, line):
            if column and column != PROBLEM_COLUMN:
                values.setdefault(column, value)
        row = ImportRow(number, {label: _text(value) for label, value in values.items()})
        _fill_product(row, values, stock_labels)
        rows.append(row)
    _check_unique(db, rows)
    return ImportSheet(
        headers=[column for column in dict.fromkeys(columns) if column and column != PROBLEM_COLUMN],
        unknown_columns=[header for header, column in zip(headers, columns) if header and column is None],
        rows=rows,
    )


# ========================
# Menyimpan
# ========================

def save_products(db: Session, sheet: ImportSheet, performed_by: UUID) -> UUID:
    """Simpan baris baru dan catat baris yang salah dalam satu penyimpanan. Mengembalikan id impornya."""
    categories = inv_repo.known_categories(db)
    failed = [row for row in sheet.rows if row.status == "error"]
    started = get_utc_now()
    job_id = uuid4()
    try:
        inv_repo.add_import_job(
            db,
            job_id=job_id,
            job_name=JOB_NAME,
            started=started,
            processed=len(sheet.rows),
            failed=[
                {"raw_data": {"row": row.number, "cells": row.cells}, "error_reason": row.reason} for row in failed
            ],
        )
        for row in sheet.rows:
            if row.status != "new":
                continue
            values = row.product.model_dump(exclude={"initial_stocks"})
            # Ejaan dan family AI yang sudah ada; kategori baru menjadi family-nya sendiri.
            category = values["category"]
            values["category"], values["family"] = categories.setdefault(category.lower(), (category, category))
            product = inv_repo.create_product(db, {"id": uuid4(), **values})
            for stock in row.product.initial_stocks:
                inventory = inv_service.new_stock_row(db, product.id, stock)
                inv_service.record_first_stock(db, inventory, performed_by)
        db.commit()
    except IntegrityError as error:
        # Barang yang sama ditambahkan orang lain di antara pemeriksaan dan penyimpanan.
        db.rollback()
        raise ImportChangedError("Products changed while importing; check the file again.") from error
    except Exception:
        db.rollback()
        raise
    return job_id


def report(sheet: ImportSheet, job_id: Optional[UUID]) -> dict:
    """Hasil per baris, bentuk `ProductImportResponse`."""
    return {
        "job_id": job_id,
        "saved": sum(row.status == "new" for row in sheet.rows) if job_id else 0,
        "unknown_columns": sheet.unknown_columns,
        "rows": [
            {
                "row": row.number,
                "sku": row.cells.get(LABELS["sku"]),
                "name": row.cells.get(LABELS["name"]),
                "price": row.product.base_price if row.status == "new" else None,
                "stock": sum(stock.quantity for stock in row.product.initial_stocks) if row.status == "new" else None,
                "status": row.status,
                "problems": row.problems,
            }
            for row in sheet.rows
        ],
    }


# ========================
# Berkas untuk diunduh
# ========================

def write_text(cell, value: Optional[str]) -> None:
    """Teks apa adanya: isi yang diawali = tidak menjadi rumus."""
    cell.value = value
    if value is not None:
        cell.data_type = "s"


def new_book(headers: list[str]) -> Workbook:
    book = Workbook()
    sheet = book.active
    sheet.title = "Barang"
    sheet.freeze_panes = "A2"
    for index, header in enumerate(headers, start=1):
        cell = sheet.cell(row=1, column=index)
        write_text(cell, header)
        column = sheet.column_dimensions[cell.column_letter]
        column.width = max(14, len(header) + 2)
        if header in (LABELS["sku"], LABELS["barcode"]):
            column.number_format = "@"  # teks: angka 0 di depan tidak hilang
    return book


def book_bytes(book: Workbook) -> bytes:
    buffer = io.BytesIO()
    book.save(buffer)
    return buffer.getvalue()


def template(db: Session, store_nbr: Optional[int]) -> bytes:
    """Berkas kosong dengan semua kolom, dan lembar Petunjuk."""
    stock_labels = stock_columns(db, store_nbr)
    book = new_book([*LABELS.values(), *stock_labels])
    guide = book.create_sheet("Petunjuk")
    guide.column_dimensions["A"].width, guide.column_dimensions["B"].width = 26, 90
    for line in [("Kolom", "Isi"), *((label, text) for _, label, text in COLUMNS)]:
        guide.append(line)
    for label in stock_labels:
        guide.append((label, STOCK_HELP))
    return book_bytes(book)


def failed_rows(db: Session, job_id: UUID) -> bytes:
    """Baris yang gagal dari satu impor, dengan kolom Masalah, siap diperbaiki lalu diunggah lagi."""
    letters = inv_repo.list_failed_import_rows(db, job_id, JOB_NAME)
    if not letters:
        raise ImportJobNotFoundError("This import has no failed rows.")
    letters.sort(key=lambda letter: letter.raw_data["row"])
    headers = list(dict.fromkeys(label for letter in letters for label in letter.raw_data["cells"]))
    headers.sort(key=lambda label: _column_order(label))
    book = new_book([*headers, PROBLEM_COLUMN])
    for number, letter in enumerate(letters, start=2):
        for index, header in enumerate(headers, start=1):
            write_text(book.active.cell(row=number, column=index), letter.raw_data["cells"].get(header))
        write_text(book.active.cell(row=number, column=len(headers) + 1), letter.error_reason)
    return book_bytes(book)


def _column_order(label: str) -> int:
    """JSONB tidak menyimpan urutan kunci, jadi urutannya mengikuti template; kolom stok di belakang."""
    labels = list(LABELS.values())
    return labels.index(label) if label in labels else len(labels)
