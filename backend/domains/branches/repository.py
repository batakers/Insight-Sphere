"""Query helpers for operational branches."""

from typing import Optional
from uuid import UUID

from sqlalchemy import String, cast, func, or_
from sqlalchemy.orm import Session

from domains.branches.models import Branch
from domains.dataset.models import Store
from domains.branches.schemas import BranchStatus
from domains.identity.models import User
from domains.observability.models import AuditEvent


def count_branches(db: Session) -> int:
    return db.query(Branch.id).filter(Branch.deleted_at.is_(None)).count()


def get_branch_by_id(db: Session, branch_id: UUID) -> Optional[Branch]:
    return db.query(Branch).filter(Branch.id == branch_id).first()


def lock_branch(db: Session, branch_id: UUID) -> Optional[Branch]:
    """Cabang yang akan ditutup; menunggu akun yang sedang ditugaskan ke sana (`lock_open_branch`)."""
    return db.query(Branch).filter(Branch.id == branch_id).populate_existing().with_for_update().first()


def get_branch_by_store_nbr(db: Session, store_nbr: int) -> Optional[Branch]:
    return db.query(Branch).filter(Branch.store_nbr == store_nbr).first()


def lock_assigned_branch(db: Session, store_nbr: int) -> Optional[Branch]:
    """Cabang untuk akun baru atau pindahan; tidak bisa ditutup sampai akunnya tersimpan."""
    return (
        db.query(Branch).filter(Branch.store_nbr == store_nbr).populate_existing().with_for_update(read=True).first()
    )


def get_branch_by_code(db: Session, branch_code: str) -> Optional[Branch]:
    return db.query(Branch).filter(Branch.branch_code == branch_code).first()


def list_branches(
    db: Session,
    *,
    status: BranchStatus = "active",
    search: Optional[str] = None,
    skip: int = 0,
    limit: int = 100,
    store_nbr: Optional[int] = None,
) -> list[Branch]:
    query = db.query(Branch)

    if store_nbr is not None:
        query = query.filter(Branch.store_nbr == store_nbr)

    if status == "active":
        query = query.filter(Branch.is_active.is_(True), Branch.deleted_at.is_(None))
    elif status == "inactive":
        query = query.filter(Branch.is_active.is_(False))

    if search:
        needle = f"%{search.strip()}%"
        query = query.filter(
            or_(
                Branch.name.ilike(needle),
                Branch.branch_code.ilike(needle),
                cast(Branch.store_nbr, String).like(needle),
            )
        )

    return (
        query.order_by(Branch.is_active.desc(), Branch.store_nbr.asc())
        .offset(skip)
        .limit(limit)
        .all()
    )


def kaggle_store_exists(db: Session, store_nbr: int) -> bool:
    """True kalau `store_nbr` ada di data toko Kaggle (`stores`), referensi prediksi ML."""
    return db.query(Store.id).filter(Store.store_nbr == store_nbr).first() is not None


def list_kaggle_stores(db: Session) -> list[Store]:
    return db.query(Store).order_by(Store.store_nbr.asc()).all()


def active_user_counts(db: Session, store_nbrs: list[int]) -> dict[int, int]:
    """Jumlah pengguna aktif per nomor cabang; cabang tanpa pengguna tidak ada di hasil."""
    if not store_nbrs:
        return {}
    rows = (
        db.query(User.store_nbr, func.count(User.id))
        .filter(User.store_nbr.in_(store_nbrs), User.is_active.is_(True))
        .group_by(User.store_nbr)
        .all()
    )
    return {store_nbr: count for store_nbr, count in rows}


def list_branch_events(db: Session, *, branch_id: UUID, event_types: tuple[str, ...], limit: int) -> list[AuditEvent]:
    return (
        db.query(AuditEvent)
        .filter(
            AuditEvent.event_type.in_(event_types),
            AuditEvent.event_data["branch_id"].as_string() == str(branch_id),
        )
        .order_by(AuditEvent.timestamp.desc())
        .limit(limit)
        .all()
    )


def user_names(db: Session, user_ids: set[UUID]) -> dict[str, str]:
    if not user_ids:
        return {}
    rows = db.query(User.id, User.full_name, User.username).filter(User.id.in_(user_ids)).all()
    return {str(user_id): full_name or username for user_id, full_name, username in rows}
