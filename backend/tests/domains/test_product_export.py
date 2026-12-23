"""Ekspor daftar barang ke Excel (SPEC 4.6, T3-06): kolomnya sama dengan template impor."""
import io

import pytest
from openpyxl import load_workbook

from domains.inventory.models import Inventory, Product
from tests.factories import add_branch

URL = "/inventory/products/export"


@pytest.fixture
def shop(db_session):
    add_branch(db_session, 1, name="Rawamangun")
    add_branch(db_session, 2, name="Pulogadung")

    def product(name, *, stocks, **values):
        row = Product(
            sku=f"SKU-{name}", name=name, family="X", category="Kertas", unit="rim", base_price=48_000.0, **values
        )
        db_session.add(row)
        db_session.flush()
        for store_nbr, stock, minimum, reorder in stocks:
            db_session.add(Inventory(
                product_id=row.id, store_nbr=store_nbr, current_stock=stock, min_stock=minimum, reorder_point=reorder
            ))

    product("Folio", stocks=[(1, 5, 10, 20)], barcode="0899", cost_price=41_500.0, supplier="PT Sinar",
            pack_size=5)
    product("=1+1", stocks=[(1, 3, 10, 20), (2, 0, 4, 9)])
    product("Terhapus", stocks=[], is_active=False)
    db_session.commit()


def _sheet(client, **params):
    response = client.get(URL, params=params)
    assert response.status_code == 200, response.text
    return load_workbook(io.BytesIO(response.content)).active


def test_every_active_item_with_its_stock_per_branch(login_as, shop):
    sheet = _sheet(login_as("owner"))

    assert list(sheet.values) == [
        ("SKU", "Barcode", "Nama barang", "Kategori", "Satuan", "Harga jual", "Harga modal", "Supplier",
         "Isi per dus", "Minimum", "Batas pesan", "Stok Rawamangun", "Stok Pulogadung"),
        # Minimum berbeda per cabang ditulis sebagai rentang; harga modal kosong berarti belum diisi.
        ("SKU-=1+1", None, "=1+1", "Kertas", "rim", 48_000, None, None, None, "4–10", "9–20", 3, 0),
        ("SKU-Folio", "0899", "Folio", "Kertas", "rim", 48_000, 41_500, "PT Sinar", 5, 10, 20, 5, None),
    ]
    assert sheet["C2"].data_type == "s", "nama barang tidak boleh menjadi rumus"


def test_one_branch_shows_only_that_branch(login_as, shop):
    owner = list(_sheet(login_as("owner"), store_nbr=2).values)
    manager = list(_sheet(login_as("inventory_manager", 2)).values)

    assert owner == manager
    assert owner[0][-1] == "Stok Pulogadung"
    assert owner[1][-4:] == (None, 4, 9, 0)


def test_the_file_can_be_imported_without_changing_anything(login_as, db_session, shop):
    client = login_as("owner")
    content = client.get(URL).content

    report = client.post("/inventory/products/import", files={"file": ("barang.xlsx", content)}).json()

    assert (report["unknown_columns"], {row["status"] for row in report["rows"]}) == ([], {"exists"})


def test_who_may_export(login_as, shop):
    assert login_as("cashier", 1).get(URL).status_code == 403
    assert login_as("inventory_manager", 2).get(URL, params={"store_nbr": 1}).status_code == 403
