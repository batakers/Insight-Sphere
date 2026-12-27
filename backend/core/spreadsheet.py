"""Berkas Excel dan CSV untuk diunduh: satu jalur untuk laporan, barang, dan daftar belanja (SPEC 4.13).

Ditulis baris demi baris ke berkas sementara, lalu dikirim sepotong demi sepotong. Jadi satu unduhan tidak
pernah utuh di memori, juga selama pembaca yang lambat mengambilnya. Teks dari orang tidak menjadi rumus.
"""
import csv
import io
import re
import tempfile
from typing import IO, Any, Collection, Iterable, Iterator

from fastapi import Depends, HTTPException, Request, status
from fastapi.responses import StreamingResponse
from openpyxl import Workbook
from openpyxl.cell import WriteOnlyCell
from openpyxl.utils import get_column_letter

from core.heavy_work import HEAVY_WORK
from core.rate_limit import account_rate_limit_key

CHUNK_BYTES = 64 * 1024
XLSX_MEDIA_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
CSV_MEDIA_TYPE = "text/csv; charset=utf-8"
# Karakter yang dilarang XML 1.0: satu saja membuat seluruh berkas Excel tidak bisa dibuka.
_XML_FORBIDDEN = re.compile("[\x00-\x08\x0b\x0c\x0e-\x1f\ud800-\udfff\ufffe\uffff]")
# Awalan yang dibaca Excel sebagai rumus saat membuka CSV.
_FORMULA_STARTS = ("=", "+", "-", "@", "\t", "\r")


def clean_text(value: str) -> str:
    return _XML_FORBIDDEN.sub("", value)


def _excel_cell(sheet, value: Any) -> Any:
    if not isinstance(value, str):
        return value
    cell = WriteOnlyCell(sheet, value=clean_text(value))
    cell.data_type = "s"  # isi yang diawali "=" tetap teks
    return cell


def write_excel(
    title: str,
    headers: list[str],
    rows: Iterable[Iterable[Any]],
    *,
    text_columns: Collection[str] = (),
    guide: Iterable[tuple[str, str]] = (),
) -> IO[bytes]:
    """`text_columns`: judul kolom yang formatnya teks, supaya angka 0 di depan tidak hilang. `guide`: isi
    lembar kedua, Petunjuk."""
    book = Workbook(write_only=True)
    sheet = book.create_sheet(title)
    sheet.freeze_panes = "A2"
    for index, header in enumerate(headers, start=1):
        column = sheet.column_dimensions[get_column_letter(index)]
        column.width = max(14, len(header) + 2)
        if header in text_columns:
            column.number_format = "@"
    sheet.append([_excel_cell(sheet, header) for header in headers])
    for row in rows:
        sheet.append([_excel_cell(sheet, value) for value in row])
    if guide:
        sheet = book.create_sheet("Petunjuk")
        sheet.column_dimensions["A"].width, sheet.column_dimensions["B"].width = 26, 90
        for row in guide:
            sheet.append([_excel_cell(sheet, value) for value in row])
    file = tempfile.TemporaryFile()
    book.save(file)
    return file


def _csv_value(value: Any) -> Any:
    """Excel berbahasa Indonesia memisahkan kolom dengan titik koma, jadi teks sesudahnya menjadi sel baru."""
    if not isinstance(value, str):
        return value
    text = re.sub(r"[\t\r\n]+", " ", clean_text(value)).replace(";", ",")
    return "'" + text if text.startswith(_FORMULA_STARTS) else text


def write_csv(headers: list[str], rows: Iterable[Iterable[Any]]) -> IO[bytes]:
    file = tempfile.TemporaryFile()
    text = io.TextIOWrapper(file, encoding="utf-8-sig", newline="")  # BOM: Excel di Windows membaca hurufnya benar
    writer = csv.writer(text, lineterminator="\n")
    writer.writerow(headers)
    writer.writerows([_csv_value(value) for value in row] for row in rows)
    text.flush()
    text.detach()
    return file


def _chunks(file: IO[bytes]) -> Iterator[bytes]:
    with file:  # berkas sementaranya terhapus saat ditutup
        while data := file.read(CHUNK_BYTES):
            yield data


def send(file: IO[bytes], filename: str, media_type: str = XLSX_MEDIA_TYPE, **headers: str) -> StreamingResponse:
    size = file.seek(0, io.SEEK_END)
    file.seek(0)
    return StreamingResponse(
        _chunks(file),
        media_type=media_type,
        headers={"Content-Disposition": f'attachment; filename="{filename}"', "Content-Length": str(size), **headers},
    )


_making: set[str] = set()


async def _one_per_account(request: Request):
    """Satu akun tidak mengantre banyak unduhan, supaya giliran orang lain tidak habis olehnya."""
    key = account_rate_limit_key(request)
    if key in _making:
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            {"code": "UNDUHAN_MASIH_DIBUAT", "message": "Unduhan sebelumnya masih dibuat. Tunggu sebentar."},
        )
    _making.add(key)
    try:
        yield
    finally:
        _making.discard(key)


# Untuk `dependencies=` di setiap endpoint unduhan.
DOWNLOAD = [Depends(_one_per_account, scope="function"), HEAVY_WORK]
