"""Layanan: menambah, mengubah harga, dan mematikan per cabang (SPEC 4.8)."""
from typing import Optional
from uuid import UUID, uuid4

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from domains.inventory import repository as inv_repo
from domains.inventory.exceptions import BranchNotFoundError, ProductNotFoundError, SkuTakenError
from domains.inventory.models import Product
from domains.inventory.service import require_room
from domains.services import repository
from domains.services.schemas import ServiceCreate, ServiceUpdate

# Family AI untuk semua layanan: tidak ada di data latih, jadi layanan tidak ikut diprediksi.
SERVICE_FAMILY = "LAYANAN"


def _responses(db: Session, services: list[Product], *, store_nbr: Optional[int], with_cost: bool) -> list[dict]:
    ids = [service.id for service in services]
    tiers = repository.list_tiers(db, ids)
    off = repository.list_off_branches(db, ids)
    return [
        {
            "id": service.id,
            "sku": service.sku,
            "name": service.name,
            "category": service.category,
            "unit": service.unit,
            "price": service.base_price,
            "cost_price": (service.cost_price or None) if with_cost else None,
            "needs_waiting": service.needs_waiting,
            "work_minutes": service.work_minutes,
            "tiers": tiers.get(service.id, []),
            "off_branches": [nbr for nbr in off.get(service.id, []) if store_nbr in (None, nbr)],
        }
        for service in services
    ]


def list_services(db: Session, *, store_nbr: Optional[int], with_cost: bool) -> list[dict]:
    """Semua layanan. `store_nbr` membatasi keterangan cabang ke satu cabang (peran cabang)."""
    return _responses(db, repository.list_services(db), store_nbr=store_nbr, with_cost=with_cost)


def _values(db: Session, data: ServiceUpdate) -> dict:
    return {
        "name": data.name,
        "category": repository.find_category(db, data.category) or data.category,
        "unit": data.unit,
        "base_price": data.price,
        "cost_price": data.cost_price,
        "needs_waiting": data.needs_waiting,
        "work_minutes": data.work_minutes,
    }


def _tiers(data: ServiceUpdate) -> list[dict]:
    return [tier.model_dump() for tier in data.tiers]


def create_service(db: Session, data: ServiceCreate) -> dict:
    if inv_repo.get_product_by_sku(db, data.sku):
        raise SkuTakenError(f"SKU '{data.sku}' is already used.")
    require_room(db, services=1)
    try:
        service = inv_repo.create_product(
            db, {"id": uuid4(), "sku": data.sku, "is_service": True, "family": SERVICE_FAMILY, **_values(db, data)}
        )
        db.flush()
        repository.replace_tiers(db, service.id, _tiers(data))
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise SkuTakenError(f"SKU '{data.sku}' is already used.") from error
    except Exception:
        db.rollback()
        raise
    return _responses(db, [service], store_nbr=None, with_cost=True)[0]


def _find(db: Session, service_id: UUID) -> Product:
    """Dikunci, supaya dua perubahan bersamaan tidak mencampur tingkat harganya."""
    service = repository.find_service(db, service_id, lock=True)
    if service is None:
        raise ProductNotFoundError("Service not found.")
    return service


def update_service(db: Session, service_id: UUID, data: ServiceUpdate, actor_id: UUID) -> dict:
    service = _find(db, service_id)
    old = [[tier.min_quantity, tier.price] for tier in repository.list_tiers(db, [service.id]).get(service.id, [])]
    new = sorted([tier.min_quantity, tier.price] for tier in data.tiers)
    try:
        inv_repo.update_product(
            db, service, _values(db, data), actor_id=actor_id,
            also_changed={"tiers": [old, new]} if sorted(old) != new else None,
        )
        repository.replace_tiers(db, service.id, _tiers(data))
        db.commit()
    except Exception:
        db.rollback()
        raise
    return _responses(db, [service], store_nbr=None, with_cost=True)[0]


def switch_branch(
    db: Session, service_id: UUID, store_nbr: int, enabled: bool, *, scope: Optional[int]
) -> dict:
    """Nyalakan atau matikan layanan di satu cabang. `scope` membatasi jawabannya seperti `list_services`."""
    service = _find(db, service_id)
    if not inv_repo.list_counted_branches(db, store_nbr):
        raise BranchNotFoundError(f"Branch {store_nbr} is not available.")
    try:
        repository.set_enabled(db, service.id, store_nbr, enabled)
        db.commit()
    except Exception:
        db.rollback()
        raise
    return _responses(db, [service], store_nbr=scope, with_cost=True)[0]
