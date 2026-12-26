"""Batas kiriman dan impor Excel (SPEC 4.12, T12-02): satu permintaan tidak bisa menghentikan server."""
import io
import struct
import time
import tracemalloc
import zipfile

import pytest
from openpyxl import Workbook

from core.runtime_constants import MAX_BODY_BYTES
from domains.inventory import product_import
from domains.inventory.exceptions import ImportBusyError, ImportFileError
from tests.factories import add_branch

URL = "/inventory/products/import"
HEADERS = ["SKU", "Nama barang", "Kategori", "Harga jual"]
SHEET = "xl/worksheets/sheet1.xml"


def _file(*rows, change=None, add=None):
    """Berkas .xlsx biasa; `change` mengubah isi bagiannya, `add` menambah bagian (nama, isi, kompresi)."""
    book = Workbook()
    for row in (HEADERS, *rows):
        book.active.append(row)
    plain = io.BytesIO()
    book.save(plain)
    out = io.BytesIO()
    with zipfile.ZipFile(plain) as source, zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as target:
        for name in source.namelist():
            data = source.read(name)
            target.writestr(name, change.get(name, lambda same: same)(data) if change else data)
        for name, data, method in add or []:
            target.writestr(name, data, compress_type=method)
    return out.getvalue()


def _refused(content):
    started = time.perf_counter()
    with pytest.raises(ImportFileError) as error:
        product_import._read_rows(content)
    assert time.perf_counter() - started < 5, "ditolak sebelum berkasnya dikerjakan"
    return error.value.code


def test_a_normal_file_is_still_read():
    headers, rows = product_import._read_rows(_file(["A-1", "Pensil", "Alat tulis", 2_000]))

    assert headers[:4] == HEADERS
    assert rows[0][1][:4] == ["A-1", "Pensil", "Alat tulis", 2_000]


def test_a_huge_row_number_is_refused():
    content = _file(change={SHEET: lambda data: data.replace(b"</sheetData>", b'<row r="999999999999"/></sheetData>')})

    assert _refused(content) == "BERKAS_TERLALU_BESAR"


def test_rows_past_the_last_readable_one_are_not_dropped_in_silence():
    cell = b'<row r="%d"><c r="A%d"><v>1</v></c></row></sheetData>' % (((product_import.LAST_ROW + 1),) * 2)
    content = _file(["A-1", "Pensil", "Alat tulis", 2_000], change={SHEET: lambda data: data.replace(b"</sheetData>", cell)})

    assert _refused(content) == "BERKAS_TERLALU_BESAR"


@pytest.mark.parametrize("method", [zipfile.ZIP_BZIP2, zipfile.ZIP_LZMA])
def test_unusual_compression_is_refused_before_it_is_opened(method):
    content = bytearray(_file(add=[("xl/extra.xml", b" " * 30_000_000, method)]))
    # Ukuran yang tertulis di ZIP dipalsukan menjadi 100 byte.
    entry = content.rfind(b"PK\x01\x02")
    content[entry + 24 : entry + 28] = struct.pack("<I", 100)
    tracemalloc.start()
    code = _refused(bytes(content))
    peak = tracemalloc.get_traced_memory()[1]
    tracemalloc.stop()

    assert code == "BERKAS_TIDAK_TERBACA"
    assert peak < 10_000_000


def test_the_real_size_counts():
    content = _file(add=[("xl/extra.xml", b" " * (product_import.MAX_UNPACKED_BYTES + 1), zipfile.ZIP_DEFLATED)])

    assert _refused(content) == "BERKAS_TERLALU_BESAR"


@pytest.mark.parametrize("encoding", ["utf-8", "utf-16"])
def test_entity_declarations_are_refused(encoding):
    text = '<!DOCTYPE x [<!ENTITY a "' + "a" * 1_000 + '">]><sst><si><t>&a;</t></si></sst>'

    assert _refused(_file(add=[("xl/lain.bin", text.encode(encoding), zipfile.ZIP_DEFLATED)])) == "BERKAS_TIDAK_TERBACA"


def test_too_many_xml_parts_are_refused():
    tiny = b"<t/>" * (product_import.MAX_XML_PARTS + 1)

    assert _refused(_file(add=[("xl/extra.xml", tiny, zipfile.ZIP_DEFLATED)])) == "BERKAS_TERLALU_BESAR"


def test_too_many_styles_are_refused():
    fonts = b"<font/>" * (product_import.MAX_OTHER_TAGS + 1)
    content = _file(change={"xl/styles.xml": lambda data: data.replace(b"</fonts>", fonts + b"</fonts>")})

    assert _refused(content) == "BERKAS_TERLALU_BESAR"


def test_too_many_shared_texts_are_refused():
    texts = b"<sst>" + b"<si/>" * (product_import.MAX_STRINGS + 1) + b"</sst>"

    assert _refused(_file(add=[("xl/sharedStrings.xml", texts, zipfile.ZIP_DEFLATED)])) == "BERKAS_TERLALU_BESAR"


def test_a_row_with_too_many_cells_is_refused():
    row = b"<row>" + b"<c/>" * (product_import.MAX_ROW_CELLS + 1) + b"</row></sheetData>"

    assert _refused(_file(change={SHEET: lambda data: data.replace(b"</sheetData>", row)})) == "BERKAS_TERLALU_BESAR"


def test_too_many_sheets_are_refused():
    sheets = b'<sheet name="x" sheetId="9" r:id="rId1"/>' * (product_import.MAX_SHEETS + 1)
    content = _file(change={"xl/workbook.xml": lambda data: data.replace(b"</sheets>", sheets + b"</sheets>")})

    assert _refused(content) == "BERKAS_TERLALU_BESAR"


def test_a_cell_longer_than_excel_allows_is_refused():
    huge = b'<row r="2"><c r="A2" t="str"><v>' + b"x" * 40_000 + b"</v></c></row></sheetData>"

    assert _refused(_file(change={SHEET: lambda data: data.replace(b"</sheetData>", huge)})) == "BERKAS_TERLALU_BESAR"


def test_long_text_is_named_as_wrong_and_not_kept_whole(login_as, db_session):
    add_branch(db_session, 1, name="Rawamangun")
    content = _file(["A-1", "x" * 30_000, "Alat tulis", "9" * 5_000])

    response = login_as("owner").post(URL, files={"file": ("barang.xlsx", content)})

    assert response.status_code == 200, response.text
    assert len(response.content) < 2_000
    row = response.json()["rows"][0]
    assert row["status"] == "error"
    assert "Harga jual" in {problem["column"] for problem in row["problems"]}


def test_only_one_file_is_read_at_a_time(monkeypatch):
    monkeypatch.setattr(product_import, "WAIT_SECONDS", 0.05)
    with product_import._reading:
        with pytest.raises(ImportBusyError):
            product_import._read_rows(_file())


def test_a_big_body_is_refused_before_the_login_check(client):
    response = client.post(
        "/inventory/products", content=b" " * (MAX_BODY_BYTES + 1), headers={"content-type": "application/json"}
    )
    assert response.status_code == 413, response.text

    # Impor boleh lebih besar, tetapi tetap ada batasnya.
    big = b"0" * (product_import.MAX_BYTES + 200_000)
    assert client.post(URL, files={"file": ("barang.xlsx", big)}).status_code == 413
    assert client.post(URL, files={"file": ("barang.xlsx", b"0" * (MAX_BODY_BYTES + 1))}).status_code in (401, 403)


def test_imports_and_downloads_have_a_limit_per_account(login_as, db_session):
    add_branch(db_session, 1, name="Rawamangun")
    client = login_as("owner")

    statuses = [client.get("/inventory/products/export").status_code for _ in range(11)]

    assert statuses == [200] * 10 + [429]
