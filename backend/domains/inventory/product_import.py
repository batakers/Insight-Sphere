"""
Impor barang dari Excel (SPEC 4.6).

Hanya menambah barang baru. Berkas yang sama dikirim dua kali: sekali untuk diperiksa,
sekali untuk disimpan, jadi server tidak menyimpan keadaan di antaranya. Aturan tiap baris
sama dengan form Barang baru (`ProductCreate`).
"""
import json
import logging
import os
import re
import subprocess
import sys
from collections import Counter
from dataclasses import dataclass, field
from datetime import timedelta
from time import monotonic
from typing import IO, Any, Optional
from uuid import UUID, uuid4

from pydantic import ValidationError
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from core.base_model import get_utc_now
from core.spreadsheet import write_excel
from domains.inventory import repository as inv_repo
from domains.inventory import service as inv_service
from domains.inventory import workbook_reader
from domains.inventory.exceptions import (
    ImportChangedError,
    ImportFileError,
    ImportJobNotFoundError,
    ImportPausedError,
)
from domains.inventory.schemas import ProductCreate
from domains.inventory.workbook_reader import text_of

logger = logging.getLogger(__name__)

MAX_BYTES = 4 * 1024 * 1024  # batas isi permintaan di Vercel 4,5 MB
READ_SECONDS = 60  # berkas penuh butuh 3 detik di laptop; server demo jauh lebih lambat
MAX_FIRST_STOCKS = 50_000  # stok awal di satu berkas: 5.000 barang di 10 cabang
MAX_FAILED_BYTES = 8_000_000  # baris gagal beserta judul kolom dan masalahnya: 1.600 per baris di berkas penuh
PAUSE_SECONDS = 10 * 60  # sesudah berkas yang dihentikan, supaya satu akun tidak memakai semua giliran
SAVE_BATCH = 500  # barang per pengiriman ke database, supaya memorinya tidak menumpuk sampai baris terakhir
MAX_MONEY = 1_000_000_000
MAX_STOCK = 1_000_000
MAX_PACK = 10_000

JOB_NAME = "product_import"
FAILED_ROWS_KEPT = timedelta(days=30)
FAILED_IMPORTS_KEPT = 5  # impor terakhir satu akun yang baris gagalnya masih bisa diunduh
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
TEXT_COLUMNS = (LABELS["sku"], LABELS["barcode"])  # angka 0 di depan tidak hilang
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

    @property
    def size(self) -> int:
        """Yang tersimpan kalau baris ini gagal. Judul kolom ikut di setiap baris, dan bisa jauh lebih panjang dari
        isinya: nama cabang boleh 150 huruf."""
        texts = (*self.cells, *self.cells.values(), self.reason)
        return sum(len(text.encode("utf-8", "replace")) for text in texts if text)


@dataclass
class ImportSheet:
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


def _too_large(message: str = "The file is too large.", **extra: Any) -> ImportFileError:
    return ImportFileError("BERKAS_TERLALU_BESAR", message, **extra)


_paused_until: dict[UUID, float] = {}


def check_pause(user_id: UUID) -> None:
    """Akun yang berkas terakhirnya terlalu lama dibaca menunggu dulu."""
    now = monotonic()
    for account in [account for account, until in _paused_until.items() if until <= now]:
        del _paused_until[account]
    if user_id in _paused_until:
        raise ImportPausedError("The last file took too long to read.", wait=round(_paused_until[user_id] - now))


def _read_rows(content: bytes, wanted: list[str], user_id: Optional[UUID] = None) -> tuple[list[str], list[list]]:
    """(judul kolom, [[nomor baris di Excel, {judul yang dicari: isi sel}]]) tanpa baris kosong."""
    if len(content) > MAX_BYTES:
        raise _too_large()
    try:
        # Tanpa variabel lingkungan aplikasi: proses ini membuka berkas orang lain.
        done = subprocess.run(
            [sys.executable, "-I", workbook_reader.__file__],
            input=json.dumps(wanted).encode() + b"\n" + content,
            capture_output=True,
            timeout=READ_SECONDS,
            env={name: os.environ[name] for name in ("PATH", "SYSTEMROOT") if name in os.environ},
        )
    except subprocess.TimeoutExpired as error:
        if user_id is not None:
            _paused_until[user_id] = monotonic() + PAUSE_SECONDS
        raise _too_large("The file takes too long to read.") from error
    if done.returncode:
        logger.error("Import reader stopped with %s: %r", done.returncode, done.stderr[-500:])
        raise ImportFileError("BERKAS_TIDAK_TERBACA", "The file is not a readable .xlsx workbook.")
    answer = json.loads(done.stdout)
    if "code" in answer:
        raise ImportFileError(answer["code"], answer["message"], **answer["extra"])
    return answer["headers"], answer["rows"]


# ========================
# Memeriksa baris
# ========================

def _fill_product(row: ImportRow, values: dict[str, Any], stock_labels: dict[str, int]) -> None:
    """Isi `row.product`, atau catat sel yang salah."""
    for name in REQUIRED:
        if text_of(values.get(LABELS[name])) is None:
            row.fail(LABELS[name], "required")

    def number(label: str, most: int, *, least: int = 0, empty: Optional[int] = None) -> Optional[int]:
        if text_of(values.get(label)) is None:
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
    texts = {name: text_of(values.get(LABELS[name])) for name in text_fields}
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


def read_products(
    db: Session, content: bytes, store_nbr: Optional[int], user_id: Optional[UUID] = None
) -> ImportSheet:
    """Baca dan periksa setiap baris. `store_nbr` membatasi kolom stok ke satu cabang (manajer stok)."""
    stock_labels = stock_columns(db, store_nbr)
    names = {label.casefold(): label for label in (*LABELS.values(), *stock_labels)}
    db.commit()  # koneksinya tidak ditahan selama berkasnya dibaca
    headers, lines = _read_rows(content, list(names), user_id)
    found = {header.casefold() for header in headers}

    missing = [LABELS[name] for name in REQUIRED if LABELS[name].casefold() not in found]
    if missing:
        raise ImportFileError("KOLOM_TIDAK_ADA", f"Missing columns: {missing}.", columns=missing)
    if not lines:
        raise ImportFileError("BERKAS_KOSONG", "The file has no rows.")
    if sum(text_of(line.get(label.casefold())) is not None for _, line in lines for label in stock_labels) > (
        MAX_FIRST_STOCKS
    ):
        raise _too_large(f"At most {MAX_FIRST_STOCKS} first stocks per file.")

    rows = []
    for number, line in lines:
        values = {names[name]: value for name, value in line.items()}
        row = ImportRow(number, {label: text_of(value) for label, value in values.items()})
        _fill_product(row, values, stock_labels)
        rows.append(row)
    _check_unique(db, rows)
    if sum(row.size for row in rows if row.status == "error") > MAX_FAILED_BYTES:
        raise _too_large("Too many failed rows to keep.")
    return ImportSheet(
        unknown_columns=[
            header for header in headers if header and header.casefold() not in {*names, PROBLEM_COLUMN.casefold()}
        ],
        rows=rows,
    )


# ========================
# Menyimpan
# ========================

def save_products(db: Session, sheet: ImportSheet, performed_by: UUID) -> UUID:
    """Simpan baris baru dan catat baris yang salah dalam satu penyimpanan. Mengembalikan id impornya."""
    added = [row.product for row in sheet.rows if row.status == "new"]
    inv_service.require_room(
        db, products=len(added), stock_rows=sum(len(product.initial_stocks) for product in added)
    )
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
            started_by=performed_by,
            processed=len(sheet.rows),
            failed=[
                {"raw_data": {"row": row.number, "cells": row.cells}, "error_reason": row.reason} for row in failed
            ],
        )
        db.flush()
        inv_repo.keep_last_failed_imports(db, JOB_NAME, performed_by, FAILED_IMPORTS_KEPT)
        for number, row in enumerate(row for row in sheet.rows if row.status == "new"):
            if number % SAVE_BATCH == 0:
                db.flush()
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


def forget_old_failed_rows(db: Session) -> int:
    """Hapus baris gagal yang lebih dari 30 hari (SPEC 4.6); berapa yang dihapus."""
    deleted = inv_repo.delete_failed_rows_before(db, JOB_NAME, get_utc_now() - FAILED_ROWS_KEPT)
    db.commit()
    return deleted


# ========================
# Berkas untuk diunduh
# ========================

def template(db: Session, store_nbr: Optional[int]) -> IO[bytes]:
    """Berkas kosong dengan semua kolom, dan lembar Petunjuk."""
    stock_labels = stock_columns(db, store_nbr)
    guide = [
        ("Kolom", "Isi"),
        *((label, text) for _, label, text in COLUMNS),
        *((label, STOCK_HELP) for label in stock_labels),
    ]
    return write_excel(
        "Barang", [*LABELS.values(), *stock_labels], (), text_columns=TEXT_COLUMNS, guide=guide
    )


def failed_rows(db: Session, job_id: UUID) -> IO[bytes]:
    """Baris yang gagal dari satu impor, dengan kolom Masalah, siap diperbaiki lalu diunggah lagi."""
    letters = inv_repo.list_failed_import_rows(db, job_id, JOB_NAME)
    if not letters:
        raise ImportJobNotFoundError("This import has no failed rows.")
    letters.sort(key=lambda letter: letter.raw_data["row"])
    headers = list(dict.fromkeys(label for letter in letters for label in letter.raw_data["cells"]))
    # JSONB tidak menyimpan urutan kunci, jadi urutannya mengikuti template.
    # Kolom cabang yang sudah tidak ada tampil di belakang.
    order = [*LABELS.values(), *stock_columns(db, None)]
    headers.sort(key=lambda label: order.index(label) if label in order else len(order))
    rows = ([*(letter.raw_data["cells"].get(header) for header in headers), letter.error_reason] for letter in letters)
    return write_excel("Barang", [*headers, PROBLEM_COLUMN], rows, text_columns=TEXT_COLUMNS)
