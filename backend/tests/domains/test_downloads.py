"""Unduhan Excel dan CSV: aman dibuka, ringan di server, dan satu per akun (SPEC 4.13, T13-06)."""
import asyncio
import io
import tempfile

import pytest
from openpyxl import load_workbook

from core import spreadsheet
from core.rate_limit import limiter
from domains.intelligence.router import router as intelligence_router
from domains.inventory.models import Product, StockMovement
from domains.inventory.router import router as inventory_router
from domains.reporting.router import router as reporting_router
from domains.restock.router import router as restock_router
from tests.domains.test_input_limits import PRODUCT, _export, waste  # noqa: F401  (fixture)

BROKEN = "Kertas\uffff A4\ufffe"


@pytest.mark.parametrize("character", ["\ufffe", "\uffff"])
def test_text_that_breaks_an_excel_file_is_refused(admin_client, character):
    for field in ("name", "supplier", "category"):
        refused = admin_client.post("/inventory/products", json={**PRODUCT, field: f"Kertas{character}"})
        assert refused.status_code == 422, field


def test_stored_text_that_breaks_an_excel_file_is_cleaned(waste, db_session):  # noqa: F811
    db_session.query(Product).one().name = BROKEN
    db_session.query(StockMovement).filter_by(movement_type="WASTE").first().reason = BROKEN
    db_session.commit()

    for content in (_export(waste, "WASTAGE", "XLSX").content, waste.get("/inventory/products/export").content):
        values = {cell.value for row in load_workbook(io.BytesIO(content)).worksheets[0].iter_rows() for cell in row}
        assert "Kertas A4" in values


@pytest.mark.parametrize("reason", ["rusak;=cmd|' /C calc'!A0;x", "rusak\t=1+1", "rusak\n=1+1;-2", ";@SUM(A1)"])
def test_no_part_of_a_csv_text_becomes_a_formula(waste, db_session, reason):  # noqa: F811
    """Excel berbahasa Indonesia memisahkan kolom dengan titik koma, dan tab atau baris baru juga memulai sel."""
    db_session.query(StockMovement).filter_by(movement_type="WASTE").delete()
    db_session.add(StockMovement(
        inventory_id=db_session.query(StockMovement).first().inventory_id,
        movement_type="WASTE", quantity=-1, stock_after=1, reason=reason,
    ))
    db_session.commit()

    lines = _export(waste, "WASTAGE", "CSV").content.decode("utf-8-sig").splitlines()

    assert len(lines) == 2
    cells = [cell.strip(' "') for part in lines[1].split(";") for cell in part.split("\t")]
    assert not [cell for cell in cells if cell.startswith(("=", "+", "@"))]


def test_a_download_leaves_the_server_in_small_pieces():
    file = tempfile.TemporaryFile()
    file.write(b"x" * 200_000)
    response = spreadsheet.send(file, "besar.csv")

    async def read():
        return [chunk async for chunk in response.body_iterator]

    chunks = asyncio.run(read())

    assert response.headers["content-length"] == "200000"
    assert max(map(len, chunks)) <= spreadsheet.CHUNK_BYTES < 200_000
    assert file.closed, "berkas sementaranya terhapus"


def test_an_account_asks_for_one_download_at_a_time(admin_client, monkeypatch):
    class Everyone(set):
        def __contains__(self, key):
            return True

    monkeypatch.setattr(spreadsheet, "_making", Everyone())
    limiter.reset()

    busy = admin_client.get("/inventory/products/export")

    assert (busy.status_code, busy.json()["detail"]["code"]) == (429, "UNDUHAN_MASIH_DIBUAT")
    monkeypatch.setattr(spreadsheet, "_making", set())
    assert [admin_client.get("/inventory/products/export").status_code for _ in range(2)] == [200, 200]


def test_every_download_waits_for_its_turn():
    waiting = {
        route.path
        for router in (intelligence_router, inventory_router, reporting_router, restock_router)
        for route in router.routes
        if set(spreadsheet.DOWNLOAD) <= set(route.dependencies)
    }

    assert waiting == {
        "/inventory/products/export", "/inventory/products/import/template",
        "/inventory/products/import/{job_id}/failed", "/reporting/export", "/restock/shopping-list", "/forecasts/file",
    }
