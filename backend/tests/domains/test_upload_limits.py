"""Batas kiriman dan impor Excel (SPEC 4.12, T12-02): satu permintaan tidak bisa menghentikan server."""
import io
import struct
import sys
import threading
import time
import tracemalloc
import zipfile

import pytest
from openpyxl import Workbook

from core.heavy_work import HEAVY_WORK
from core.rate_limit import limiter
from core.runtime_constants import MAX_BODY_BYTES
from domains.inventory import product_import, workbook_reader
from domains.inventory.exceptions import ImportFileError
from domains.inventory.router import router as inventory_router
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
    with pytest.raises(workbook_reader.Refused) as error:
        workbook_reader.read(content, [header.casefold() for header in HEADERS])
    assert time.perf_counter() - started < 5, "ditolak sebelum berkasnya dikerjakan"
    return error.value.code


def test_a_normal_file_is_still_read():
    wanted = ["sku", "harga jual"]
    headers, rows = product_import._read_rows(_file(["A-1", "Pensil", "Alat tulis", 2_000]), wanted)

    assert headers[:4] == HEADERS
    assert rows == [[2, {"sku": "A-1", "harga jual": 2_000}]], "hanya kolom yang dipakai"


def test_a_huge_row_number_is_refused():
    content = _file(change={SHEET: lambda data: data.replace(b"</sheetData>", b'<row r="999999999999"/></sheetData>')})

    assert _refused(content) == "BERKAS_TERLALU_BESAR"


def test_rows_past_the_last_readable_one_are_not_dropped_in_silence():
    cell = b'<row r="%d"><c r="A%d"><v>1</v></c></row></sheetData>' % (((workbook_reader.LAST_ROW + 1),) * 2)
    content = _file(change={SHEET: lambda data: data.replace(b"</sheetData>", cell)})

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
    content = _file(add=[("xl/extra.xml", b" " * (workbook_reader.MAX_UNPACKED_BYTES + 1), zipfile.ZIP_DEFLATED)])

    assert _refused(content) == "BERKAS_TERLALU_BESAR"


@pytest.mark.parametrize("encoding", ["utf-8", "utf-16"])
def test_entity_declarations_are_refused(encoding):
    text = '<!DOCTYPE x [<!ENTITY a "' + "a" * 1_000 + '">]><sst><si><t>&a;</t></si></sst>'

    assert _refused(_file(add=[("xl/lain.bin", text.encode(encoding), zipfile.ZIP_DEFLATED)])) == "BERKAS_TIDAK_TERBACA"


def test_too_many_xml_parts_are_refused():
    tiny = b"<t/>" * (workbook_reader.MAX_XML_PARTS + 1)

    assert _refused(_file(add=[("xl/extra.xml", tiny, zipfile.ZIP_DEFLATED)])) == "BERKAS_TERLALU_BESAR"


def test_too_many_styles_are_refused():
    fonts = b"<font/>" * (workbook_reader.MAX_OTHER_TAGS + 1)
    content = _file(change={"xl/styles.xml": lambda data: data.replace(b"</fonts>", fonts + b"</fonts>")})

    assert _refused(content) == "BERKAS_TERLALU_BESAR"


def test_too_many_shared_texts_are_refused():
    texts = b"<sst>" + b"<si/>" * (workbook_reader.MAX_STRINGS + 1) + b"</sst>"

    assert _refused(_file(add=[("xl/sharedStrings.xml", texts, zipfile.ZIP_DEFLATED)])) == "BERKAS_TERLALU_BESAR"


def test_a_row_with_too_many_cells_is_refused():
    row = b"<row>" + b"<c/>" * (workbook_reader.MAX_ROW_CELLS + 1) + b"</row></sheetData>"

    assert _refused(_file(change={SHEET: lambda data: data.replace(b"</sheetData>", row)})) == "BERKAS_TERLALU_BESAR"


def test_too_many_sheets_are_refused():
    sheets = b'<sheet name="x" sheetId="9" r:id="rId1"/>' * (workbook_reader.MAX_SHEETS + 1)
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


def _heavy(namespace=2_000_000, elements=400_000):
    """Berkas beberapa KB yang lolos semua pemeriksaan, tetapi pembacanya butuh belasan menit di mesin mana pun."""
    types = b'<Types xmlns="' + b"A" * namespace + b'">' + b"<t/>" * elements + b"</Types>"
    return _file(change={"[Content_Types].xml": lambda data: types})


def test_a_file_that_takes_too_long_is_stopped_and_nobody_else_waits(login_as, db_session, monkeypatch):
    monkeypatch.setattr(product_import, "READ_SECONDS", 2)
    client, content = login_as("owner"), _heavy()
    longest, running = 0.0, True

    def others():
        nonlocal longest
        last = time.perf_counter()
        while running:
            time.sleep(0.01)
            now = time.perf_counter()
            longest, last = max(longest, now - last), now

    thread = threading.Thread(target=others)
    thread.start()
    started = time.perf_counter()
    response = client.post(URL, files={"file": ("barang.xlsx", content)})
    seconds = time.perf_counter() - started
    running = False
    thread.join()

    assert (response.status_code, response.json()["detail"]["code"]) == (400, "BERKAS_TERLALU_BESAR")
    assert seconds < 6
    assert longest < 1, "thread lain, termasuk /health, tetap jalan"


def test_the_largest_normal_file_fits():
    book = Workbook(write_only=True)
    sheet = book.create_sheet()
    sheet.append([f"Kolom {column}" for column in range(30)])
    for row in range(workbook_reader.MAX_ROWS):
        sheet.append([f"Barang {row} kolom {column}" if column < 6 else row * column for column in range(30)])
    content = io.BytesIO()
    book.save(content)

    _, rows = product_import._read_rows(content.getvalue(), [f"kolom {column}" for column in range(30)])

    assert (len(rows), len(rows[-1][1])) == (workbook_reader.MAX_ROWS, 30)


@pytest.mark.skipif(sys.platform == "win32", reason="Batas memori proses hanya ada di Linux.")
def test_a_file_that_needs_too_much_memory_is_stopped():
    tree = b"<Types>" + b'<v a="xy"/>' * 900_000 + b"</Types>"

    with pytest.raises(ImportFileError) as error:
        product_import._read_rows(_file(change={"[Content_Types].xml": lambda data: tree}), HEADERS)

    assert error.value.code == "BERKAS_TERLALU_BESAR"


def test_a_reader_that_crashes_is_a_file_that_cannot_be_read(monkeypatch, tmp_path):
    crash = tmp_path / "crash.py"
    crash.write_text("import os; os._exit(3)")
    monkeypatch.setattr(workbook_reader, "__file__", str(crash))

    with pytest.raises(ImportFileError) as error:
        product_import._read_rows(_file(), HEADERS)

    assert error.value.code == "BERKAS_TIDAK_TERBACA"


def test_long_blank_text_is_cut_before_it_is_searched():
    _, rows = product_import._read_rows(_file([" " * 30_000 + "A-1"], ["A-2"]), ["sku"])

    assert rows == [[3, {"sku": "A-2"}]]


def test_the_text_that_leaves_the_reader_is_limited(monkeypatch):
    monkeypatch.setattr(workbook_reader, "MAX_TEXT", 1_000)

    assert _refused(_file(*([f"A-{number}", "x" * 200] for number in range(6)))) == "BERKAS_TERLALU_BESAR"
    assert _refused(_file(*([f"A-{number}", None, None, 10**15] for number in range(70)))) == "BERKAS_TERLALU_BESAR"


def test_text_in_other_alphabets_comes_back_whole():
    _, rows = product_import._read_rows(_file(["A-1", "Krayon 漢字 é 😀"]), ["nama barang"])

    assert rows == [[2, {"nama barang": "Krayon 漢字 é 😀"}]]


def test_no_database_connection_is_held_while_a_file_is_read(login_as, db_session, monkeypatch):
    add_branch(db_session, 1, name="Rawamangun")
    held = []
    read = product_import._read_rows
    monkeypatch.setattr(
        product_import, "_read_rows", lambda *args: held.append(db_session.in_transaction()) or read(*args)
    )

    response = login_as("owner").post(URL, files={"file": ("barang.xlsx", _file(["A-1", "Pensil", "Alat", 2_000]))})

    assert response.status_code == 200, response.text
    assert held == [False]


def test_an_import_waits_for_the_same_turn_as_the_other_heavy_work():
    """Memori pembaca berkas dan tabel stok bersama-sama melebihi server demo."""
    route = next(route for route in inventory_router.routes if route.path == URL)

    assert HEAVY_WORK in route.dependencies


def test_an_account_whose_file_was_stopped_waits_before_the_next_one(login_as, db_session, monkeypatch):
    add_branch(db_session, 1, name="Rawamangun")
    now = product_import.monotonic()
    monkeypatch.setattr(product_import, "monotonic", lambda: now)

    def send(client, seconds=60):
        limiter.reset()
        monkeypatch.setattr(product_import, "READ_SECONDS", seconds)
        return client.post(URL, files={"file": ("barang.xlsx", _file(["A-1", "Pensil", "Alat", 2_000]))})

    owner = login_as("owner")
    assert send(owner, 0.01).json()["detail"]["code"] == "BERKAS_TERLALU_BESAR"
    refused = send(owner)
    assert (refused.status_code, refused.json()["detail"]["code"]) == (429, "IMPOR_DIJEDA")
    assert refused.json()["detail"]["wait"] == product_import.PAUSE_SECONDS

    now += product_import.PAUSE_SECONDS
    assert send(owner).status_code == 200

    assert send(owner, 0.01).status_code == 400
    assert send(login_as("admin")).status_code == 200, "akun lain tidak ikut menunggu"


def test_the_first_stocks_in_one_file_are_limited(login_as, db_session, monkeypatch):
    """Baris dikali cabang, bukan hanya baris: 5.000 barang di 90 cabang adalah 450.000 catatan."""
    add_branch(db_session, 1, name="Rawamangun")
    add_branch(db_session, 2, name="Pulogadung")
    monkeypatch.setattr(product_import, "MAX_FIRST_STOCKS", 3)
    client = login_as("owner")
    book = Workbook()
    book.active.append([*HEADERS, "Stok Rawamangun", "Stok Pulogadung"])
    book.active.append(["A-1", "Pensil", "Alat tulis", 2_000, 1, 0])
    book.active.append(["A-2", "Pena", "Alat tulis", 2_000, None, 1])

    def send():
        content = io.BytesIO()
        book.save(content)
        return client.post(URL, files={"file": ("barang.xlsx", content.getvalue())})

    assert send().status_code == 200
    book.active["E3"] = 0
    assert (send().status_code, send().json()["detail"]["code"]) == (400, "BERKAS_TERLALU_BESAR")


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
