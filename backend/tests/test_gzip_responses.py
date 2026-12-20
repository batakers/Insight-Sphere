"""Jawaban API dikompres gzip (R8): matriks Inventaris 3.000 barang × 10 cabang
sekitar 2,7 MB tanpa kompres. Jawaban kecil tidak dikompres, dan unduhan laporan
(CSV/XLSX lewat StreamingResponse) tetap utuh dengan header aslinya.
"""
import gzip
import io
import zipfile

import pytest

from domains.inventory.models import Inventory, Product
from tests.factories import add_branch

GZIP = {"Accept-Encoding": "gzip"}


def _many_products(db_session, count=40):
    add_branch(db_session, 1, name="Cabang 1")
    for index in range(count):
        product = Product(
            sku=f"GZ-{index:03d}",
            name=f"Barang Gzip {index:03d}",
            family="SCHOOL AND OFFICE SUPPLIES",
            category="Kertas",
            unit="pcs",
            base_price=5_000.0,
            cost_price=3_000.0,
        )
        db_session.add(product)
        db_session.flush()
        db_session.add(
            Inventory(
                product_id=product.id, store_nbr=1, current_stock=index, min_stock=5, max_stock=500, reorder_point=10
            )
        )
    db_session.commit()


def test_large_json_is_gzipped_and_decodes_to_the_same_data(admin_client, db_session):
    _many_products(db_session)

    response = admin_client.get("/inventory/stock/matrix", headers=GZIP)
    assert response.status_code == 200, response.text
    assert response.headers["content-encoding"] == "gzip"
    assert len(response.json()["products"]) == 40

    plain = admin_client.get("/inventory/stock/matrix", headers={"Accept-Encoding": "identity"})
    assert "content-encoding" not in plain.headers
    assert plain.json() == response.json()


def test_small_response_is_not_compressed(client):
    response = client.get("/", headers=GZIP)
    assert response.status_code == 200
    assert "content-encoding" not in response.headers


def _export(client, export_format):
    return client.post(
        "/reporting/export",
        headers=GZIP,
        json={"export_type": "SALES", "period": "month", "export_format": export_format, "store_nbr": None},
    )


def test_csv_export_still_downloads_with_its_headers(admin_client):
    response = _export(admin_client, "CSV")
    assert response.status_code == 200, response.text
    assert response.headers["content-type"].startswith("text/csv")
    assert response.headers["content-disposition"].startswith("attachment; filename=")
    assert "x-row-count" in response.headers
    assert response.text  # decoded by the client, header row present


def test_xlsx_export_is_still_a_valid_workbook(admin_client):
    # The export writes XLSX through pandas + openpyxl, which requirements.txt does not list yet.
    pytest.importorskip("openpyxl")
    response = _export(admin_client, "XLSX")
    assert response.status_code == 200, response.text
    assert response.headers["content-disposition"].endswith('.xlsx"')
    body = response.content
    if response.headers.get("content-encoding") == "gzip" and body[:2] == b"\x1f\x8b":
        body = gzip.decompress(body)  # pragma: no cover - httpx decodes already
    assert body[:2] == b"PK"
    with zipfile.ZipFile(io.BytesIO(body)) as workbook:  # a valid XLSX is a valid zip
        assert "xl/workbook.xml" in workbook.namelist()
