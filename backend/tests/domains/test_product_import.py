"""Impor barang dari Excel (SPEC 4.6, T3-05 dan T3-08).

Hanya menambah barang baru. SKU yang sudah ada dan baris yang salah dilaporkan tanpa
mengubah apa pun, dan baris yang salah disimpan di `dead_letter_queue` supaya bisa diunduh.
"""
import io
from datetime import timedelta
from uuid import UUID

import pytest
from openpyxl import Workbook, load_workbook
from sqlalchemy.orm.attributes import flag_modified

from core.base_model import get_utc_now
from core.rate_limit import limiter
from domains.inventory import product_import, workbook_reader
from domains.inventory.models import Inventory, Product, StockMovement
from domains.observability.models import DeadLetterQueue, ETLJobLog
from tests.factories import add_branch

URL = "/inventory/products/import"
HEADERS = [
    "SKU", "Barcode", "Nama barang", "Kategori", "Satuan", "Harga jual", "Harga modal", "Supplier",
    "Isi per dus", "Minimum", "Batas pesan", "Stok Rawamangun", "Stok Pulogadung",
]


@pytest.fixture
def shop(db_session):
    """Dua cabang, dan satu barang yang sudah ada."""
    add_branch(db_session, 1, name="Rawamangun")
    add_branch(db_session, 2, name="Pulogadung")
    db_session.add(Product(
        sku="LAMA-1", barcode="899000", name="Kertas Lama", family="SCHOOL AND OFFICE SUPPLIES",
        category="Kertas", base_price=1_000.0,
    ))
    db_session.commit()


def _row(sku="BARU-1", **values):
    row = {"SKU": sku, "Nama barang": f"Barang {sku}", "Kategori": "Kertas", "Harga jual": 48_000, **values}
    return [row.get(header) for header in HEADERS]


def _file(*rows, headers=HEADERS):
    book = Workbook()
    book.active.append(headers)
    for row in rows:
        book.active.append(row)
    for line in book.active.iter_rows():
        for cell in line:
            if cell.data_type == "f":  # teks yang diawali "=", bukan rumus
                cell.data_type = "s"
    buffer = io.BytesIO()
    book.save(buffer)
    return buffer.getvalue()


def _send(client, content, *, save=False):
    return client.post(URL, params={"save": save}, files={"file": ("barang.xlsx", content)})


def _problems(response):
    assert response.status_code == 200, response.text
    return {
        row["row"]: (row["status"], [(p["column"], p["code"]) for p in row["problems"]])
        for row in response.json()["rows"]
    }


def test_the_first_upload_only_checks(login_as, db_session, shop):
    client = login_as("owner")
    content = _file(_row(), _row("lama-1"), _row("BARU-2", **{"Harga jual": "mahal"}))

    response = _send(client, content)

    assert _problems(response) == {
        2: ("new", []),
        3: ("exists", []),
        4: ("error", [("Harga jual", "invalid")]),
    }
    assert (response.json()["saved"], response.json()["job_id"]) == (0, None)
    assert db_session.query(Product).count() == 1
    assert db_session.query(ETLJobLog).count() == db_session.query(DeadLetterQueue).count() == 0


def test_the_pack_size_is_a_whole_number_and_older_files_still_work(login_as, shop):
    client = login_as("owner")
    rows = _file(_row("A", **{"Isi per dus": 24}), _row("B", **{"Isi per dus": 0}), _row("C", **{"Isi per dus": "dus"}))
    assert _problems(_send(client, rows)) == {
        2: ("new", []), 3: ("error", [("Isi per dus", "invalid")]), 4: ("error", [("Isi per dus", "invalid")]),
    }

    # Berkas dari template sebelum kolom ini ada.
    older = [header for header in HEADERS if header != "Isi per dus"]
    line = [value for header, value in zip(HEADERS, _row("D")) if header != "Isi per dus"]
    assert _problems(_send(client, _file(line, headers=older))) == {2: ("new", [])}


def test_saving_adds_the_good_rows_and_changes_nothing_else(login_as, db_session, shop):
    client = login_as("owner")
    good = _row(
        Barcode=8991234567890, Satuan="rim", Supplier="PT Sinar",
        **{"Harga modal": 41_500, "Isi per dus": 5, "Minimum": 5, "Batas pesan": 8, "Stok Rawamangun": 12,
           "Stok Pulogadung": 0},
    )

    response = _send(client, _file(good, _row("LAMA-1", **{"Harga jual": 9}), _row(None)), save=True)

    assert response.status_code == 200, response.text
    assert response.json()["saved"] == 1
    product = db_session.query(Product).filter_by(sku="BARU-1").one()
    assert (product.barcode, product.unit, product.supplier) == ("8991234567890", "rim", "PT Sinar")
    assert (product.base_price, product.cost_price, product.pack_size) == (48_000, 41_500, 5)
    assert product.family == "SCHOOL AND OFFICE SUPPLIES", "family AI ikut kategori yang sudah ada"
    stocks = db_session.query(Inventory).filter_by(product_id=product.id).order_by(Inventory.store_nbr).all()
    assert [(row.store_nbr, row.current_stock, row.min_stock, row.reorder_point) for row in stocks] == [
        (1, 12, 5, 8), (2, 0, 5, 8),
    ]
    movement = db_session.query(StockMovement).one()
    assert (movement.movement_type, movement.quantity, movement.stock_after, movement.reason) == (
        "IN", 12, 12, "Stok awal",
    )
    assert movement.performed_by is not None
    assert db_session.query(Product).filter_by(sku="LAMA-1").one().base_price == 1_000


def test_failed_rows_are_kept_and_can_be_downloaded(login_as, db_session, shop):
    client = login_as("owner")
    content = _file(_row(), _row("LAMA-1"), _row("RUSAK", Kategori=None, **{"Harga jual": "=2+2 rusak"}))

    job_id = _send(client, content, save=True).json()["job_id"]

    job = db_session.query(ETLJobLog).one()
    assert (job.job_name, job.records_processed, job.records_failed) == ("product_import", 3, 1)
    letter = db_session.query(DeadLetterQueue).one()
    assert letter.raw_data["cells"]["SKU"] == "RUSAK"
    assert letter.error_reason == "Kategori belum diisi. Harga jual tidak sesuai."
    download = client.get(f"{URL}/{job_id}/failed")
    assert download.status_code == 200
    sheet = load_workbook(io.BytesIO(download.content)).active
    rows = list(sheet.iter_rows(values_only=True))
    assert rows[0] == (*HEADERS, "Masalah")
    assert (rows[1][0], rows[1][5], rows[1][-1]) == ("RUSAK", "=2+2 rusak", letter.error_reason)
    assert sheet["F2"].data_type == "s", "isi pengguna tidak boleh menjadi rumus"
    # Berkas itu bisa diunggah lagi apa adanya; kolom Masalah tidak dianggap salah ketik.
    assert _send(client, download.content).json()["unknown_columns"] == []


def _failed_import(client):
    limiter.reset()
    return _send(client, _file(_row("RUSAK", Kategori=None)), save=True).json()["job_id"]


def _downloads(client, *job_ids):
    limiter.reset()
    return [client.get(f"{URL}/{job_id}/failed").status_code for job_id in job_ids]


def test_an_account_keeps_the_failed_rows_of_its_last_imports(login_as, db_session, shop, monkeypatch):
    monkeypatch.setattr(product_import, "FAILED_IMPORTS_KEPT", 2)
    others = _failed_import(login_as("admin"))
    client = login_as("owner")
    first, second = _failed_import(client), _failed_import(client)
    assert _send(client, _file(_row()), save=True).json()["saved"] == 1, "impor tanpa baris gagal tidak dihitung"
    assert _downloads(client, first, second) == [200, 200]

    third = _failed_import(client)

    assert _downloads(client, first, second, third, others) == [404, 200, 200, 200]
    assert db_session.query(ETLJobLog).count() == 5, "catatan impornya tetap ada"


def test_failed_rows_are_deleted_after_30_days(login_as, db_session, shop):
    client = login_as("owner")
    old, new = _failed_import(client), _failed_import(client)
    for job_id, days in ((old, 31), (new, 29)):
        started = get_utc_now() - timedelta(days=days)
        db_session.query(ETLJobLog).filter_by(id=UUID(job_id)).update({"start_time": started})
    db_session.commit()

    assert product_import.forget_old_failed_rows(db_session) == 1

    assert _downloads(client, old, new) == [404, 200]
    assert product_import.forget_old_failed_rows(db_session) == 0


def test_failed_rows_are_measured_with_their_column_titles(login_as, db_session, shop):
    """Judul kolom tersimpan di setiap baris gagal, dan nama cabang boleh 150 huruf dari aksara apa pun."""
    names = [f"{number}" + "\U0001F600" * 148 for number in range(11, 19)]
    for number, name in enumerate(names, start=11):
        add_branch(db_session, number, name=name)
    client = login_as("owner")
    headers = [*HEADERS, *(f"Stok {name}" for name in names)]
    rows = [[*_row(f"SALAH-{number}"), *["x"] * len(names)] for number in range(1_000)]

    refused = _send(client, _file(*rows, headers=headers), save=True)

    assert (refused.status_code, refused.json()["detail"]["code"]) == (400, "BERKAS_TERLALU_BESAR"), refused.text[:200]
    assert db_session.query(DeadLetterQueue).count() == 0
    assert _send(client, _file(*rows[:100], headers=headers)).status_code == 200, "berkas yang dibagi tetap diterima"


def test_failed_rows_keep_the_column_order_of_the_template(login_as, db_session, shop):
    client = login_as("owner")
    job_id = _send(client, _file(_row("RUSAK", Kategori=None)), save=True).json()["job_id"]
    # JSONB di PostgreSQL tidak menyimpan urutan kunci.
    letter = db_session.query(DeadLetterQueue).one()
    letter.raw_data = {**letter.raw_data, "cells": dict(reversed(letter.raw_data["cells"].items()))}
    flag_modified(letter, "raw_data")  # isinya sama, hanya urutannya
    db_session.commit()

    sheet = load_workbook(io.BytesIO(client.get(f"{URL}/{job_id}/failed").content)).active

    assert [cell.value for cell in sheet[1]] == [*HEADERS, "Masalah"]


def test_sending_the_same_file_twice_adds_nothing_new(login_as, db_session, shop):
    client = login_as("owner")
    content = _file(_row(), _row("BARU-2"))

    assert _send(client, content, save=True).json()["saved"] == 2
    again = _send(client, content, save=True)

    assert again.json()["saved"] == 0
    assert {status for status, _ in _problems(again).values()} == {"exists"}
    assert db_session.query(Product).count() == 3


def test_the_same_sku_or_barcode_twice(login_as, shop):
    response = _send(login_as("owner"), _file(
        _row("A", Barcode="111"),
        _row("a"),
        _row("B", Barcode="111"),
        _row("C", Barcode="899000"),
    ))

    assert _problems(response) == {
        2: ("new", []),
        3: ("error", [("SKU", "repeated")]),
        4: ("error", [("Barcode", "repeated")]),
        5: ("error", [("Barcode", "taken")]),
    }
    details = [row["problems"][0]["detail"] for row in response.json()["rows"][1:]]
    assert details == ["2", "2", "Kertas Lama"]


@pytest.mark.parametrize(
    ("values", "problem"),
    [
        ({"Nama barang": "  "}, ("Nama barang", "required")),
        ({"Harga jual": None}, ("Harga jual", "required")),
        ({"Harga jual": 0}, ("Harga jual", "invalid")),
        ({"Harga jual": 48_000.5}, ("Harga jual", "invalid")),
        ({"Harga jual": -5}, ("Harga jual", "invalid")),
        ({"Harga modal": True}, ("Harga modal", "invalid")),
        ({"Barcode": "899 123"}, ("Barcode", "invalid")),
        ({"Satuan": "x" * 21}, ("Satuan", "invalid")),
        ({"Stok Rawamangun": "dua"}, ("Stok Rawamangun", "invalid")),
        ({"Stok Rawamangun": 1_000_001}, ("Stok Rawamangun", "invalid")),
        ({"Minimum": 20, "Batas pesan": 5}, ("Batas pesan", "below_min")),
    ],
)
def test_each_wrong_cell_is_named(login_as, shop, values, problem):
    assert _problems(_send(login_as("owner"), _file(_row(**values)))) == {2: ("error", [problem])}


def test_numbers_may_be_typed_as_rupiah_text(login_as, db_session, shop):
    client = login_as("owner")

    typed = {"Harga jual": "Rp 48.000", "Harga modal": "41.500", "Stok Rawamangun": "1.200"}
    _send(client, _file(_row(**typed)), save=True)

    product = db_session.query(Product).filter_by(sku="BARU-1").one()
    assert (product.base_price, product.cost_price) == (48_000, 41_500)
    assert db_session.query(Inventory).one().current_stock == 1_200


def test_new_categories_keep_one_spelling(login_as, db_session, shop):
    content = _file(_row("A", Kategori="Tinta"), _row("B", Kategori="tinta"), _row("C", Kategori="kertas"))
    _send(login_as("owner"), content, save=True)

    rows = db_session.query(Product.sku, Product.category, Product.family).order_by(Product.sku).all()
    assert [tuple(row) for row in rows if row.sku in "ABC"] == [
        ("A", "Tinta", "Tinta"), ("B", "Tinta", "Tinta"), ("C", "Kertas", "SCHOOL AND OFFICE SUPPLIES"),
    ]


def test_blank_lines_and_other_columns_are_skipped_and_named(login_as, shop):
    content = _file([None] * 14, [*_row(), "x", 5], headers=[*HEADERS, "Warna", "Stok Bekasi"])

    response = _send(login_as("owner"), content)

    assert _problems(response) == {3: ("new", [])}
    assert response.json()["unknown_columns"] == ["Warna", "Stok Bekasi"]


def test_a_stock_manager_only_fills_the_own_branch(login_as, db_session, shop):
    client = login_as("inventory_manager", 2)

    response = _send(client, _file(_row(**{"Stok Rawamangun": 5, "Stok Pulogadung": 7})), save=True)

    assert response.json()["unknown_columns"] == ["Stok Rawamangun"]
    assert [(row.store_nbr, row.current_stock) for row in db_session.query(Inventory)] == [(2, 7)]


@pytest.mark.parametrize("role", ["owner", "inventory_manager"])
def test_the_template_has_every_column_of_the_account(login_as, shop, role):
    client = login_as(role, 2) if role == "inventory_manager" else login_as(role)

    response = client.get(f"{URL}/template")

    book = load_workbook(io.BytesIO(response.content))
    headers = [cell.value for cell in book.worksheets[0][1]]
    assert headers == (HEADERS if role == "owner" else [*HEADERS[:-2], "Stok Pulogadung"])
    # Angka 0 di depan barcode tidak boleh hilang saat diketik di Excel.
    assert book.worksheets[0].column_dimensions["B"].number_format == "@"


def test_files_that_cannot_be_used(login_as, shop):
    client = login_as("owner")

    def code(content):
        response = _send(client, content)
        assert response.status_code == 400, response.text
        return response.json()["detail"]

    assert code(b"bukan excel")["code"] == "BERKAS_TIDAK_TERBACA"
    assert code(_file())["code"] == "BERKAS_KOSONG"
    too_many = code(_file(*([f"A-{number}"] for number in range(workbook_reader.MAX_ROWS + 1))))
    assert (too_many["code"], too_many["max_rows"]) == ("BERKAS_TERLALU_BESAR", workbook_reader.MAX_ROWS)
    missing = code(_file(["A"], headers=["SKU"]))
    assert (missing["code"], missing["columns"]) == ("KOLOM_TIDAK_ADA", ["Nama barang", "Kategori", "Harga jual"])


def test_cashiers_cannot_import(login_as, shop):
    client = login_as("cashier", 1)

    assert _send(client, _file(_row()), save=True).status_code == 403
    assert client.get(f"{URL}/template").status_code == 403
