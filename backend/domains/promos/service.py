"""Promo otomatis (SPEC 4.1 dan 4.8). Waktunya disimpan UTC dan dibandingkan dengan jam server."""
from datetime import datetime, time, timezone
from typing import Iterable, Optional
from uuid import UUID

from sqlalchemy.orm import Session

from core import clock
from core.database import advisory_xact_lock
from domains.promos import repository
from domains.inventory.models import Product
from domains.promos.exceptions import (
    PromoBranchError, PromoDailyLimitError, PromoFinishedError, PromoLimitError, PromoNotFoundError, PromoPastError,
    PromoTargetError,
)
from domains.promos.models import Promo
from domains.promos.schemas import (
    ActivePromoResponse, PromoListResponse, PromoProduct, PromoResponse, PromoUpsert,
)
from domains.sales.pricing import PromoRule

MAX_OPEN_PROMOS = 200  # berjalan atau terjadwal
MAX_NEW_PROMOS_PER_DAY = 50  # promo yang selesai tetap tersimpan, jadi jumlahnya hanya bisa dibatasi saat dibuat
MAX_LISTED_PROMOS = 500
_PROMO_LOCK_SPACE = 7502  # lihat `advisory_xact_lock`


def _utc(value: datetime) -> datetime:
    """SQLite mengembalikan waktu tanpa zona; yang tersimpan selalu UTC."""
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)


def _now() -> datetime:
    return _utc(clock.now_wib())


def _status(promo: Promo, now: datetime) -> str:
    if now >= _utc(promo.ends_at):
        return "finished"
    return "running" if now >= _utc(promo.starts_at) else "scheduled"


def running_rules(db: Session, store_nbr: int, at: datetime, sold: Iterable[Product]) -> list[PromoRule]:
    """Promo yang berlaku untuk barang `sold` di cabang ini pada `at`, untuk menghitung harga."""
    return [
        PromoRule(
            id=promo.id, kind=promo.kind, value=promo.value,
            product_ids=frozenset(promo.product_ids), categories=frozenset(promo.categories),
        )
        for promo in list_active(db, store_nbr, at, sold)
    ]


def list_active(
    db: Session, store_nbr: int, at: datetime | None = None, sold: Optional[Iterable[Product]] = None
) -> list[ActivePromoResponse]:
    promos = repository.list_running(db, store_nbr, _utc(at) if at else _now())
    if not promos:
        return []
    targets = repository.list_targets(db, [promo.id for promo in promos], sold)
    return [
        ActivePromoResponse(
            id=promo.id, name=promo.name, kind=promo.kind, value=promo.value,
            product_ids=[row.product_id for row in targets.get(promo.id, ()) if row.product_id is not None],
            categories=[row.category for row in targets.get(promo.id, ()) if row.category is not None],
        )
        for promo in promos
    ]


def _responses(db: Session, promos: list[Promo], *, whole: bool) -> list[PromoResponse]:
    """`whole`: semua barang dan kategorinya; kalau tidak, yang pertama saja beserta jumlahnya."""
    ids = [promo.id for promo in promos]
    branches = repository.list_branches(db, ids)
    if whole:
        targets = repository.list_targets(db, ids)
        totals = {promo_id: len(rows) for promo_id, rows in targets.items()}
    else:
        first = repository.list_first_targets(db, ids)
        targets = {promo_id: [row] for promo_id, row in first.items()}
        totals = {promo_id: row.total for promo_id, row in first.items()}
    products = repository.products_by_id(
        db, {row.product_id for rows in targets.values() for row in rows if row.product_id is not None}
    )
    used, now = repository.usage(db), _now()
    return [
        PromoResponse(
            id=promo.id, name=promo.name, kind=promo.kind, value=promo.value, target=promo.target,
            products=[
                PromoProduct(id=row.product_id, name=products[row.product_id].name, unit=products[row.product_id].unit)
                for row in targets.get(promo.id, ()) if row.product_id is not None
            ],
            categories=[row.category for row in targets.get(promo.id, ()) if row.category is not None],
            target_count=totals.get(promo.id, 0),
            store_nbrs=branches.get(promo.id, []),
            starts_at=_utc(promo.starts_at), ends_at=_utc(promo.ends_at), status=_status(promo, now),
            sold_quantity=used[promo.id].quantity if promo.id in used else 0,
            promo_amount=used[promo.id].amount if promo.id in used else 0,
        )
        for promo in promos
    ]


def list_promos(db: Session) -> PromoListResponse:
    first_day = clock.today_wib().replace(day=1)
    return PromoListResponse(
        items=_responses(db, repository.list_promos(db, MAX_LISTED_PROMOS), whole=False),
        month_amount=repository.amount_since(db, first_day),
    )


def get_promo(db: Session, promo_id: UUID) -> PromoResponse:
    promo = repository.find_promo(db, promo_id)
    if promo is None:
        raise PromoNotFoundError("Promo not found.")
    return _responses(db, [promo], whole=True)[0]


def _require_room(db: Session) -> None:
    """Terkunci sampai commit, supaya dua promo bersamaan tidak sama-sama lolos."""
    advisory_xact_lock(db, _PROMO_LOCK_SPACE, "promo")
    if repository.count_open(db, _now()) >= MAX_OPEN_PROMOS:
        raise PromoLimitError("Too many running and scheduled promos.", most=MAX_OPEN_PROMOS)
    today = _utc(datetime.combine(clock.today_wib(), time.min, clock.WIB))
    if repository.count_created_since(db, today) >= MAX_NEW_PROMOS_PER_DAY:
        raise PromoDailyLimitError("Too many new promos today.", most=MAX_NEW_PROMOS_PER_DAY)


def _check(db: Session, data: PromoUpsert) -> None:
    if _utc(data.ends_at) <= _now():
        raise PromoPastError("The end of the promo has already passed.")
    if data.product_ids:
        found = repository.count_products(db, data.product_ids, is_service=data.target == "service")
        if found != len(data.product_ids):
            raise PromoTargetError("Some chosen items do not exist.")
    if data.categories and repository.known_categories(db, data.categories) != set(data.categories):
        raise PromoTargetError("Some chosen categories do not exist.")
    if data.store_nbrs and repository.known_branches(db, data.store_nbrs) != set(data.store_nbrs):
        raise PromoBranchError("Some chosen branches do not exist.")


def _open_promo(db: Session, promo_id: UUID) -> Promo:
    promo = repository.find_for_update(db, promo_id)
    if promo is None:
        raise PromoNotFoundError("Promo not found.")
    if _status(promo, _now()) == "finished":
        raise PromoFinishedError("This promo is finished.")
    return promo


def save_promo(db: Session, data: PromoUpsert, actor_id: UUID, promo_id: UUID | None = None) -> PromoResponse:
    """Promo baru, atau ganti semua isian promo yang belum selesai. Penjualan lama tidak berubah."""
    try:
        if promo_id is None:
            _require_room(db)
        promo = Promo(created_by=actor_id) if promo_id is None else _open_promo(db, promo_id)
        _check(db, data)
        promo.name, promo.kind, promo.value, promo.target = data.name, data.kind, data.value, data.target
        promo.starts_at, promo.ends_at = _utc(data.starts_at), _utc(data.ends_at)
        db.add(promo)
        db.flush()
        repository.replace_details(
            db, promo.id, product_ids=data.product_ids, categories=data.categories, store_nbrs=data.store_nbrs
        )
        repository.add_event(db, "PROMO_CREATED" if promo_id is None else "PROMO_UPDATED", promo, actor_id)
        db.commit()
    except Exception:
        db.rollback()
        raise
    return _responses(db, [promo], whole=True)[0]


def stop_promo(db: Session, promo_id: UUID, actor_id: UUID) -> None:
    """Promo yang berjalan berakhir sekarang; yang belum mulai dibatalkan dan hilang dari daftar."""
    try:
        promo, now = _open_promo(db, promo_id), _now()
        if _status(promo, now) == "running":
            promo.ends_at = now
        else:
            promo.deleted_at = now
        repository.add_event(db, "PROMO_STOPPED", promo, actor_id)
        db.commit()
    except Exception:
        db.rollback()
        raise
