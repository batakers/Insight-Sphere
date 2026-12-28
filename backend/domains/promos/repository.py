from datetime import date, datetime
from typing import Iterable, NamedTuple, Optional
from uuid import UUID

from sqlalchemy import Row, func, or_
from sqlalchemy.orm import Session

from domains.branches.models import Branch
from domains.inventory.models import Product
from domains.observability.models import AuditEvent
from domains.promos.models import Promo, PromoBranch, PromoTarget
from domains.sales.models import Transaction, TransactionItem


class Usage(NamedTuple):
    quantity: int
    amount: float


def _promos(db: Session):
    return db.query(Promo).filter(Promo.deleted_at.is_(None))


def find_promo(db: Session, promo_id: UUID) -> Optional[Promo]:
    return _promos(db).filter(Promo.id == promo_id).first()


def count_created_since(db: Session, start: datetime) -> int:
    """Promo yang dibuat sejak `start` (UTC), termasuk yang sudah dibatalkan."""
    return db.query(Promo.id).filter(Promo.created_at >= start).count()


def list_promos(db: Session, limit: int) -> list[Promo]:
    """Yang paling baru mulai lebih dulu."""
    return _promos(db).order_by(Promo.starts_at.desc(), Promo.id).limit(limit).all()


def count_open(db: Session, now: datetime) -> int:
    """Promo yang berjalan atau terjadwal pada `now` (UTC)."""
    return _promos(db).filter(Promo.ends_at > now).count()


def list_running(db: Session, store_nbr: int, now: datetime) -> list[Promo]:
    """Promo yang berjalan di cabang ini pada `now` (UTC), dari yang dibuat lebih dulu."""
    chosen = db.query(PromoBranch.promo_id)
    return (
        _promos(db)
        .filter(
            Promo.starts_at <= now,
            Promo.ends_at > now,
            or_(Promo.id.not_in(chosen), Promo.id.in_(chosen.filter(PromoBranch.store_nbr == store_nbr))),
        )
        .order_by(Promo.created_at, Promo.id)
        .all()
    )


def find_for_update(db: Session, promo_id: UUID) -> Optional[Promo]:
    return _promos(db).filter(Promo.id == promo_id).with_for_update().first()


def list_targets(
    db: Session, promo_ids: Iterable[UUID], sold: Optional[Iterable[Product]] = None
) -> dict[UUID, list]:
    """Barang dan kategori tiap promo. `sold`: hanya yang mengenai barang ini, untuk menghitung satu penjualan."""
    found: dict[UUID, list] = {}
    rows = db.query(PromoTarget.promo_id, PromoTarget.product_id, PromoTarget.category).filter(
        PromoTarget.promo_id.in_(list(promo_ids))
    )
    if sold is not None:
        products = list(sold)
        rows = rows.filter(or_(
            PromoTarget.product_id.in_([product.id for product in products]),
            PromoTarget.category.in_({product.category for product in products}),
        ))
    for row in rows.order_by(PromoTarget.created_at, PromoTarget.id):
        found.setdefault(row.promo_id, []).append(row)
    return found


def list_first_targets(db: Session, promo_ids: Iterable[UUID]) -> dict[UUID, Row]:
    """Barang atau kategori pertama tiap promo, dan `total` semuanya. Satu daftar bisa punya 100.000 pilihan."""
    ranked = (
        db.query(
            PromoTarget.promo_id, PromoTarget.product_id, PromoTarget.category,
            func.row_number().over(
                partition_by=PromoTarget.promo_id, order_by=(PromoTarget.created_at, PromoTarget.id)
            ).label("place"),
            func.count().over(partition_by=PromoTarget.promo_id).label("total"),
        )
        .filter(PromoTarget.promo_id.in_(list(promo_ids)))
        .subquery()
    )
    return {row.promo_id: row for row in db.query(ranked).filter(ranked.c.place == 1)}


def list_branches(db: Session, promo_ids: Iterable[UUID]) -> dict[UUID, list[int]]:
    found: dict[UUID, list[int]] = {}
    rows = db.query(PromoBranch.promo_id, PromoBranch.store_nbr).filter(PromoBranch.promo_id.in_(list(promo_ids)))
    for row in rows.order_by(PromoBranch.store_nbr):
        found.setdefault(row.promo_id, []).append(row.store_nbr)
    return found


def products_by_id(db: Session, product_ids: Iterable[UUID]) -> dict[UUID, Product]:
    return {row.id: row for row in db.query(Product).filter(Product.id.in_(list(product_ids)))}


def count_products(db: Session, product_ids: list[UUID], *, is_service: bool) -> int:
    return (
        db.query(Product.id)
        .filter(Product.id.in_(product_ids), Product.is_service.is_(is_service), Product.deleted_at.is_(None))
        .count()
    )


def known_categories(db: Session, categories: list[str]) -> set[str]:
    rows = db.query(Product.category).filter(Product.category.in_(categories), Product.deleted_at.is_(None))
    return {row.category for row in rows.distinct()}


def known_branches(db: Session, store_nbrs: list[int]) -> set[int]:
    rows = db.query(Branch.store_nbr).filter(Branch.store_nbr.in_(store_nbrs), Branch.deleted_at.is_(None))
    return {row.store_nbr for row in rows}


def replace_details(
    db: Session, promo_id: UUID, *, product_ids: list[UUID], categories: list[str], store_nbrs: list[int]
) -> None:
    for model in (PromoTarget, PromoBranch):
        db.query(model).filter_by(promo_id=promo_id).delete(synchronize_session=False)
    db.add_all(PromoTarget(promo_id=promo_id, product_id=product_id) for product_id in product_ids)
    db.add_all(PromoTarget(promo_id=promo_id, category=category) for category in categories)
    db.add_all(PromoBranch(promo_id=promo_id, store_nbr=store_nbr) for store_nbr in store_nbrs)


def usage(db: Session) -> dict[UUID, Usage]:
    rows = (
        db.query(
            TransactionItem.promo_id,
            func.sum(TransactionItem.quantity),
            func.sum(TransactionItem.promo_amount),
        )
        .filter(TransactionItem.promo_id.is_not(None))
        .group_by(TransactionItem.promo_id)
    )
    return {promo_id: Usage(int(quantity), float(amount)) for promo_id, quantity, amount in rows}


def amount_since(db: Session, first_day: date) -> float:
    return float(
        db.query(func.sum(Transaction.promo_amount)).filter(Transaction.date >= first_day).scalar() or 0
    )


def add_event(db: Session, event_type: str, promo: Promo, actor_id: UUID) -> None:
    db.add(AuditEvent(event_type=event_type, event_data={
        "promo_id": str(promo.id), "name": promo.name, "kind": promo.kind, "value": promo.value,
        "starts_at": promo.starts_at.isoformat(), "ends_at": promo.ends_at.isoformat(), "actor_user_id": str(actor_id),
    }))
