"""Perubahan harga dan status barang tercatat di audit, seperti cabang, promo, dan pengaturan (SPEC 4.6, T13-11)."""
import pytest

from domains.identity.models import User
from domains.inventory.models import Product
from domains.observability.models import AuditEvent
from tests.factories import add_branch


@pytest.fixture
def goods(db_session):
    add_branch(db_session, 1)
    pen = Product(sku="PEN", name="Pena", category="ATK", family="ATK", base_price=5_000, cost_price=2_000)
    book = Product(sku="BUKU", name="Buku", category="ATK", family="ATK", base_price=9_000)
    copy = Product(sku="COPY", name="Fotokopi", category="Cetak", family="LAYANAN", unit="lembar", base_price=500,
                   is_service=True)
    db_session.add_all([pen, book, copy])
    db_session.commit()
    return {"pen": str(pen.id), "book": str(book.id), "copy": str(copy.id)}


def _events(db_session):
    rows = db_session.query(AuditEvent).filter_by(event_type="PRODUCT_CHANGED").order_by(AuditEvent.timestamp).all()
    return [(row.event_data["sku"], row.event_data["changed"]) for row in rows]


def test_a_new_price_is_recorded_with_the_old_one_and_who_did_it(login_as, db_session, goods):
    manager = login_as("inventory_manager", 1)
    assert manager.put(f"/inventory/products/{goods['pen']}", json={"base_price": 100}).status_code == 200
    assert manager.put(f"/inventory/products/{goods['pen']}", json={"base_price": 5_000}).status_code == 200

    assert _events(db_session) == [
        ("PEN", {"base_price": [5_000, 100]}), ("PEN", {"base_price": [100, 5_000]}),
    ]
    actor = db_session.query(AuditEvent).filter_by(event_type="PRODUCT_CHANGED").first().event_data["actor_user_id"]
    assert db_session.query(User).filter_by(role="inventory_manager").one().id.hex == actor.replace("-", "")


def test_saving_without_a_change_records_nothing(login_as, db_session, goods):
    owner = login_as("owner")
    same = {"name": "Pena", "base_price": 5_000, "cost_price": 2_000, "supplier": "Baru"}
    assert owner.put(f"/inventory/products/{goods['pen']}", json=same).status_code == 200
    assert _events(db_session) == []


def test_switching_off_and_deleting_are_recorded(login_as, db_session, goods):
    owner = login_as("owner")
    assert owner.put(f"/inventory/products/{goods['pen']}", json={"is_active": False}).status_code == 200
    assert owner.delete(f"/inventory/products/{goods['book']}").status_code == 200

    assert _events(db_session) == [("PEN", {"is_active": [True, False]}), ("BUKU", {"is_active": [True, False]})]


def test_a_service_price_and_its_tiers_are_recorded(login_as, db_session, goods):
    owner = login_as("owner")
    before = next(row for row in owner.get("/services").json() if row["id"] == goods["copy"])
    body = {key: before[key] for key in ("name", "category", "unit", "needs_waiting", "work_minutes") if key in before}
    changed = {**body, "price": 400, "tiers": [{"min_quantity": 100, "price": 300}]}
    response = owner.put(f"/services/{goods['copy']}", json=changed)
    assert response.status_code == 200, response.text

    ((sku, recorded),) = _events(db_session)
    assert (sku, recorded["base_price"]) == ("COPY", [500, 400])
    assert recorded["tiers"] == [[], [[100, 300]]]
