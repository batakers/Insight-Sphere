from typing import Iterable, Optional
from uuid import UUID

from sqlalchemy import func
from sqlalchemy.orm import Session

from domains.inventory.models import Product
from domains.services.models import ServiceOffBranch, ServicePriceTier


def _services(db: Session):
    return db.query(Product).filter(Product.is_service.is_(True), Product.deleted_at.is_(None))


def list_services(db: Session) -> list[Product]:
    return _services(db).order_by(Product.category, Product.name, Product.id).all()


def find_service(db: Session, service_id: UUID, *, lock: bool = False) -> Optional[Product]:
    query = _services(db).filter(Product.id == service_id)
    return (query.with_for_update() if lock else query).first()


def list_tiers(db: Session, service_ids: Iterable[UUID]) -> dict[UUID, list]:
    """Tingkat harga per layanan, dari jumlah terkecil: baris (product_id, min_quantity, price)."""
    found: dict[UUID, list] = {}
    rows = db.query(
        ServicePriceTier.product_id, ServicePriceTier.min_quantity, ServicePriceTier.price
    ).filter(ServicePriceTier.product_id.in_(list(service_ids)))
    for row in rows.order_by(ServicePriceTier.min_quantity):
        found.setdefault(row.product_id, []).append(row)
    return found


def replace_tiers(db: Session, service_id: UUID, tiers: list[dict]) -> None:
    db.query(ServicePriceTier).filter_by(product_id=service_id).delete(synchronize_session=False)
    db.add_all(ServicePriceTier(product_id=service_id, **tier) for tier in tiers)


def list_off_branches(db: Session, service_ids: Iterable[UUID]) -> dict[UUID, list[int]]:
    found: dict[UUID, list[int]] = {}
    rows = db.query(ServiceOffBranch.product_id, ServiceOffBranch.store_nbr).filter(
        ServiceOffBranch.product_id.in_(list(service_ids))
    )
    for row in rows.order_by(ServiceOffBranch.store_nbr):
        found.setdefault(row.product_id, []).append(row.store_nbr)
    return found


def set_enabled(db: Session, service_id: UUID, store_nbr: int, enabled: bool) -> None:
    query = db.query(ServiceOffBranch).filter_by(product_id=service_id, store_nbr=store_nbr)
    if enabled:
        query.delete(synchronize_session=False)
    elif query.first() is None:
        db.add(ServiceOffBranch(product_id=service_id, store_nbr=store_nbr))


def find_category(db: Session, category: str) -> Optional[str]:
    """Ejaan kategori layanan yang sudah dipakai."""
    return (
        _services(db).filter(func.lower(Product.category) == category.lower())
        .with_entities(Product.category).order_by(Product.created_at).limit(1).scalar()
    )
