"""
Pembaca berkas impor, di proses sendiri (SPEC 4.6).

Berkasnya datang dari luar, dan selalu ada bentuk baru yang membuat pembaca XML bekerja
berjam-jam atau menghabiskan memori. `product_import` menjalankan file ini sebagai program
terpisah, jadi berkas seperti itu dihentikan tanpa ikut menghentikan kasir.

Hanya memakai pustaka standar dan openpyxl: prosesnya tidak mengenal kode, database, atau rahasia aplikasi.
Masukan: satu baris JSON berisi judul kolom yang dicari, lalu isi berkasnya. Keluaran: JSON.
"""
import io
import json
import os
import re
import sys
import zipfile
from typing import Any, Optional

MAX_MEMORY = 200 * 1024 * 1024  # berkas penuh dengan 30 kolom butuh sekitar 60 MB
MAX_UNPACKED_BYTES = 20 * 1024 * 1024
MAX_XML_PARTS = 2_000_000  # tag dan atribut; 5.000 baris dengan 30 kolom sekitar 1,1 juta
MAX_OTHER_TAGS = 100_000  # tag di luar isi tabel, misalnya gaya; membacanya jauh lebih lambat
MAX_STRINGS = 200_000  # teks berbeda di seluruh berkas
MAX_SHEETS = 50
MAX_ROWS = 5_000
LAST_ROW = 20_000  # nomor baris terakhir yang dibaca, termasuk baris kosong
MAX_COLUMNS = 200
MAX_ROW_CELLS = 2_000  # sel di satu baris, termasuk kolom yang tidak dibaca
MAX_CELL = 32_767  # batas Excel sendiri
MAX_KEPT_TEXT = 300  # lebih panjang dari kolom barang mana pun, jadi tetap ditolak sebagai isian
MAX_TEXT = 3_000_000  # huruf dan angka yang dikirim kembali; 600 per baris di berkas penuh


class Refused(Exception):
    """Berkasnya tidak dibaca: kode dan pesan untuk `ImportFileError`."""

    def __init__(self, code: str, message: str, **extra: Any) -> None:
        super().__init__(message)
        self.code, self.message, self.extra = code, message, extra


def _too_large(message: str = "The file is too large.", **extra: Any) -> Refused:
    return Refused("BERKAS_TERLALU_BESAR", message, **extra)


def text_of(value: Any) -> Optional[str]:
    """Isi sel sebagai teks. Barcode yang tersimpan sebagai angka tidak menjadi 8.99e+12 atau berakhiran .0."""
    if value is None:
        return None
    if isinstance(value, float) and value.is_integer():
        value = int(value)
    return str(value).strip() or None


ROW_TAG, CELL_TAG, SHEET_TAG, STRING_TAG, TABLE_TAG = (
    re.compile(rb"<(?:[\w.-]+:)?(?:%s)[\s/>]" % name) for name in (b"row", b"c", b"sheet", b"si", b"row|c|v|is|t|si")
)


def _check_package(content: bytes) -> None:
    """Tolak berkas yang bisa menghabiskan memori, sebelum openpyxl membukanya.

    Yang dihitung adalah isi yang benar-benar keluar, karena ukuran yang tertulis di ZIP bisa dipalsukan.
    """
    left, parts, others, strings, sheets = MAX_UNPACKED_BYTES, 0, 0, 0, 0
    with zipfile.ZipFile(io.BytesIO(content)) as package:
        for entry in package.infolist():
            # Pembaca bzip2 dan LZMA di Python tidak bisa dibatasi keluarannya; Excel tidak memakainya.
            if entry.compress_type not in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED):
                raise ValueError("unexpected compression")
            with package.open(entry) as part:
                data = part.read(left + 1)
            left -= len(data)
            data = data.replace(b"\0", b"")  # XML dalam UTF-16 terbaca sama
            if b"<!DOCTYPE" in data:
                raise ValueError("entity declarations are not allowed")
            tags = data.count(b"<")
            parts += tags + data.count(b"=")
            others += tags - data.count(b"</") - len(TABLE_TAG.findall(data))
            strings += len(STRING_TAG.findall(data))
            sheets += len(SHEET_TAG.findall(data))
            if left < 0 or parts > MAX_XML_PARTS or others > MAX_OTHER_TAGS:
                raise _too_large()
            if strings > MAX_STRINGS or sheets > MAX_SHEETS:
                raise _too_large()
            # openpyxl menahan semua sel satu baris di memori sebelum memberikannya.
            if any(len(CELL_TAG.findall(row)) > MAX_ROW_CELLS for row in ROW_TAG.split(data)):
                raise _too_large()


def _lines(content: bytes):
    """Baris lembar pertama."""
    from openpyxl import load_workbook

    _check_package(content)
    book = load_workbook(io.BytesIO(content), read_only=True, data_only=True, keep_links=False)
    sheet = book.worksheets[0]
    sheet.reset_dimensions()
    return sheet.iter_rows(values_only=True, max_row=LAST_ROW + 1, max_col=MAX_COLUMNS)


def _kept(value: Any) -> Any:
    """Isi sel yang bisa ditulis sebagai JSON, dengan teks yang sudah dipotong."""
    if isinstance(value, str):
        return value[:MAX_KEPT_TEXT]
    return value if value is None or isinstance(value, (bool, int, float)) else str(value)


def _read(content: bytes, wanted: list[str]) -> tuple[list[str], list[tuple[int, dict[str, Any]]]]:
    lines = _lines(content)
    headers = [text_of(_kept(value)) or "" for value in next(lines, ())]
    names = [header.casefold() for header in headers]
    # Judul yang muncul dua kali: yang paling kiri dipakai.
    columns = {name: names.index(name) for name in wanted if name in names}
    rows, letters = [], 0
    for number, line in enumerate(lines, start=2):
        if number > LAST_ROW:
            raise _too_large(f"At most {MAX_ROWS} rows per file.", max_rows=MAX_ROWS)
        if any(isinstance(value, str) and len(value) > MAX_CELL for value in line):
            raise _too_large("A cell is too long.")
        cells = [_kept(value) for value in line]
        if all(text_of(value) is None for value in cells):
            continue
        if len(rows) == MAX_ROWS:
            raise _too_large(f"At most {MAX_ROWS} rows per file.", max_rows=MAX_ROWS)
        row = {name: cells[index] if index < len(cells) else None for name, index in columns.items()}
        letters += sum(len(str(value)) for value in row.values() if value is not None)
        if letters > MAX_TEXT:
            raise _too_large()
        rows.append((number, row))
    return headers, rows


def read(content: bytes, wanted: list[str]) -> tuple[list[str], list[tuple[int, dict[str, Any]]]]:
    """(judul kolom, [(nomor baris di Excel, {judul yang dicari: isi sel})]) tanpa baris kosong."""
    try:
        return _read(content, wanted)
    except Refused:
        raise
    except MemoryError as error:
        raise _too_large() from error
    except Exception as error:  # openpyxl melempar banyak jenis error untuk berkas yang rusak
        raise Refused("BERKAS_TIDAK_TERBACA", "The file is not a readable .xlsx workbook.") from error


def _limit_this_process() -> None:
    """Memori dibatasi dan kasir didahulukan. Hanya di Linux; di Windows yang bekerja hanya batas waktunya."""
    if sys.platform == "win32":
        return
    import resource

    resource.setrlimit(resource.RLIMIT_AS, (MAX_MEMORY, MAX_MEMORY))
    os.nice(19)


def main() -> None:
    _limit_this_process()
    # openpyxl memakai numpy kalau ada, dan pembaca ini tidak membutuhkannya.
    sys.modules["numpy"] = None
    wanted = json.loads(sys.stdin.buffer.readline())
    try:
        headers, rows = read(sys.stdin.buffer.read(), wanted)
        answer = {"headers": headers, "rows": rows}
    except Refused as error:
        answer = {"code": error.code, "message": error.message, "extra": error.extra}
    # Huruf di luar ASCII ditulis apa adanya; bentuk \uXXXX membuat jawabannya enam kali lebih besar.
    sys.stdout.buffer.write(json.dumps(answer, ensure_ascii=False).encode("utf-8", "replace"))


if __name__ == "__main__":
    main()
