"""Business logic for operational branch management."""

from datetime import datetime, time, timezone
from typing import Any, Optional
from uuid import UUID

from sqlalchemy.orm import Session

from domains.branches import repository as branch_repo
from domains.branches.models import Branch
from domains.branches.schemas import (
    BranchChange,
    BranchCreate,
    BranchHistoryItem,
    BranchListItem,
    BranchStatus,
    BranchUpdate,
)
from domains.dataset.models import Store
from domains.identity.constants import ADMIN_OWNER_ROLES, STORE_SCOPED_ROLES
from domains.identity.models import User
from domains.inventory import repository as inv_repo
from domains.inventory import service as inv_service
from domains.inventory.exceptions import TooManyProductsError
from domains.observability.models import AuditEvent
from domains.settings import repository as settings_repo


EVENT_CREATED = "BRANCH_CREATED"
EVENT_UPDATED = "BRANCH_UPDATED"
EVENT_DEACTIVATED = "BRANCH_DEACTIVATED"
EVENT_REACTIVATED = "BRANCH_REACTIVATED"
BRANCH_EVENTS = (EVENT_CREATED, EVENT_UPDATED, EVENT_DEACTIVATED, EVENT_REACTIVATED)
HISTORY_LIMIT = 50
MAX_BRANCHES, MAX_DEMO_BRANCHES = 50, 10  # setiap barang punya baris stok per cabang
# Sudah terbaca dari jenis kejadiannya, jadi tidak diulang sebagai perubahan.
STATUS_FIELDS = ("is_active", "deleted_at")


class BranchNotFoundError(ValueError):
    pass


class BranchConflictError(ValueError):
    def __init__(self, detail: Any):
        super().__init__(str(detail))
        self.detail = detail


class BranchForbiddenError(ValueError):
    pass


class BranchValidationError(ValueError):
    def __init__(self, detail: Any):
        super().__init__(str(detail))
        self.detail = detail


def _check_ml_store(db: Session, ml_store_nbr: Optional[int]) -> None:
    if ml_store_nbr is not None and not branch_repo.kaggle_store_exists(db, ml_store_nbr):
        raise BranchValidationError(
            {
                "code": "ML_STORE_NOT_FOUND",
                "message": "ml_store_nbr is not a store in the forecasting data",
                "ml_store_nbr": ml_store_nbr,
            }
        )


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _as_json(value: Any) -> Any:
    if value is None or isinstance(value, (bool, int, float, str)):
        return value
    if isinstance(value, (datetime, time)):
        return value.isoformat()
    return str(value)


def _actor_id(actor: User) -> Optional[str]:
    return str(actor.id) if getattr(actor, "id", None) else None


def _record_audit(
    db: Session,
    *,
    branch: Branch,
    actor: User,
    event_type: str,
    changed_fields: dict[str, dict[str, Any]],
) -> None:
    db.add(
        AuditEvent(
            store_nbr=None,
            event_type=event_type,
            event_data={
                "branch_id": str(branch.id),
                "branch_store_nbr": branch.store_nbr,
                "actor_user_id": _actor_id(actor),
                "changed_fields": changed_fields,
            },
        )
    )


def _require_mutation_role(actor: User) -> None:
    if actor.role not in ADMIN_OWNER_ROLES:
        raise BranchForbiddenError("Requires owner or admin privileges")


def _require_read_all(payload: dict[str, Any]) -> None:
    if payload.get("role") not in ADMIN_OWNER_ROLES:
        raise BranchForbiddenError("Requires owner or admin privileges")


def _payload_store_nbr(payload: dict[str, Any]) -> Optional[int]:
    value = payload.get("store_nbr")
    if value is None:
        return None
    return int(value)


def _scope_store_nbr(payload: dict[str, Any]) -> Optional[int]:
    role = payload.get("role")
    if role in ADMIN_OWNER_ROLES:
        return None
    if role in STORE_SCOPED_ROLES:
        store_nbr = _payload_store_nbr(payload)
        if store_nbr is None:
            raise BranchForbiddenError("Store-scoped user has no branch assignment")
        return store_nbr
    raise BranchForbiddenError("Operation not permitted for this role")


def _check_unique_store_nbr(
    db: Session,
    *,
    store_nbr: int,
    exclude_branch_id: Optional[UUID] = None,
) -> None:
    existing = branch_repo.get_branch_by_store_nbr(db, store_nbr)
    if existing and existing.id != exclude_branch_id:
        raise BranchConflictError(
            {
                "code": "BRANCH_STORE_NBR_EXISTS",
                "message": "store_nbr already exists",
                "store_nbr": store_nbr,
            }
        )


def _check_unique_branch_code(
    db: Session,
    *,
    branch_code: str,
    exclude_branch_id: Optional[UUID] = None,
) -> None:
    existing = branch_repo.get_branch_by_code(db, branch_code)
    if existing and existing.id != exclude_branch_id:
        raise BranchConflictError(
            {
                "code": "BRANCH_CODE_EXISTS",
                "message": "branch_code already exists",
                "branch_code": branch_code,
            }
        )


def _active_user_count(db: Session, store_nbr: int) -> int:
    return (
        db.query(User)
        .filter(User.store_nbr == store_nbr, User.is_active.is_(True))
        .count()
    )


def _changed_fields_for_create(payload: BranchCreate) -> dict[str, dict[str, Any]]:
    return {
        key: {"old": None, "new": _as_json(value)}
        for key, value in payload.model_dump().items()
    }


def _changed_fields_for_update(
    branch: Branch,
    values: dict[str, Any],
) -> dict[str, dict[str, Any]]:
    changed: dict[str, dict[str, Any]] = {}
    for key, new_value in values.items():
        old_value = getattr(branch, key)
        if _as_json(old_value) != _as_json(new_value):
            changed[key] = {"old": _as_json(old_value), "new": _as_json(new_value)}
    return changed


def list_branches(
    db: Session,
    *,
    payload: dict[str, Any],
    status: BranchStatus = "active",
    search: Optional[str] = None,
    skip: int = 0,
    limit: int = 100,
) -> list[BranchListItem]:
    scoped_store_nbr = _scope_store_nbr(payload)
    branches = branch_repo.list_branches(
        db,
        status=status,
        search=search,
        skip=skip,
        limit=limit,
        store_nbr=scoped_store_nbr,
    )
    items = [BranchListItem.model_validate(branch) for branch in branches]
    if scoped_store_nbr is None:
        counts = branch_repo.active_user_counts(db, [branch.store_nbr for branch in branches])
        for item in items:
            item.active_user_count = counts.get(item.store_nbr, 0)
    return items


def list_ml_stores(db: Session, *, payload: dict[str, Any]) -> list[Store]:
    _require_read_all(payload)
    return branch_repo.list_kaggle_stores(db)


def branch_history(db: Session, *, branch_id: UUID, payload: dict[str, Any]) -> list[BranchHistoryItem]:
    """Riwayat perubahan dari catatan audit, terbaru dulu."""
    _require_read_all(payload)
    if branch_repo.get_branch_by_id(db, branch_id) is None:
        raise BranchNotFoundError("Branch not found")
    events = branch_repo.list_branch_events(
        db, branch_id=branch_id, event_types=BRANCH_EVENTS, limit=HISTORY_LIMIT
    )
    actor_ids = {event.event_data.get("actor_user_id") for event in events} - {None}
    names = branch_repo.user_names(db, {UUID(actor_id) for actor_id in actor_ids})
    return [
        BranchHistoryItem(
            id=event.id,
            event_type=event.event_type,
            timestamp=event.timestamp,
            actor_name=names.get(event.event_data.get("actor_user_id")),
            changes=[
                BranchChange(field=field, old=change.get("old"), new=change.get("new"))
                for field, change in (event.event_data.get("changed_fields") or {}).items()
                if field not in STATUS_FIELDS
            ]
            if event.event_type in (EVENT_UPDATED, EVENT_REACTIVATED)
            else [],
        )
        for event in events
    ]


def get_branch(db: Session, *, branch_id: UUID, payload: dict[str, Any]) -> Branch:
    branch = branch_repo.get_branch_by_id(db, branch_id)
    if not branch:
        raise BranchNotFoundError("Branch not found")

    scoped_store_nbr = _scope_store_nbr(payload)
    if scoped_store_nbr is not None:
        if branch.store_nbr != scoped_store_nbr or not branch.is_active:
            raise BranchForbiddenError("Branch is outside the user's scope")

    return branch


def _require_room(db: Session, reopened: Optional[Branch] = None) -> None:
    """Satu cabang lagi masih muat, juga dengan stok yang dulu dimiliki cabang yang dibuka lagi."""
    inv_service.lock_room(db)
    most = MAX_DEMO_BRANCHES if settings_repo.is_demo(db) else MAX_BRANCHES
    if branch_repo.count_branches(db) >= most:
        raise BranchConflictError({"code": "TOO_MANY_BRANCHES", "message": f"At most {most} branches."})
    if reopened is not None:
        try:
            inv_service.require_room(db, stock_rows=inv_repo.count_stock_rows(db, reopened.store_nbr))
        except TooManyProductsError as error:
            raise BranchConflictError({"code": "TOO_MANY_STOCK_ROWS", "message": str(error)}) from error


def create_branch(db: Session, *, payload: BranchCreate, actor: User) -> Branch:
    _require_mutation_role(actor)
    _require_room(db)
    _check_unique_store_nbr(db, store_nbr=payload.store_nbr)
    _check_unique_branch_code(db, branch_code=payload.branch_code)

    values = payload.model_dump()
    if "ml_store_nbr" not in payload.model_fields_set:
        # Default keputusan Opsi A: cabang bernomor sama dengan toko Kaggle dipetakan ke toko itu.
        values["ml_store_nbr"] = payload.store_nbr if branch_repo.kaggle_store_exists(db, payload.store_nbr) else None
    _check_ml_store(db, values["ml_store_nbr"])

    branch = Branch(**values)
    db.add(branch)
    db.flush()
    _record_audit(
        db,
        branch=branch,
        actor=actor,
        event_type=EVENT_CREATED,
        changed_fields=_changed_fields_for_create(payload),
    )
    db.commit()
    db.refresh(branch)
    return branch


def update_branch(
    db: Session,
    *,
    branch_id: UUID,
    payload: BranchUpdate,
    actor: User,
) -> Branch:
    _require_mutation_role(actor)
    branch = branch_repo.get_branch_by_id(db, branch_id)
    if not branch:
        raise BranchNotFoundError("Branch not found")

    values = payload.model_dump(exclude_unset=True)
    if not values:
        return branch

    if values.get("store_nbr") is not None and values["store_nbr"] != branch.store_nbr:
        # store_nbr adalah kunci cabang yang dirujuk stok, transaksi, dan sesi kas.
        raise BranchConflictError(
            {
                "code": "BRANCH_STORE_NBR_IMMUTABLE",
                "message": "store_nbr cannot be changed after the branch is created",
                "store_nbr": branch.store_nbr,
            }
        )
    if values.get("ml_store_nbr") is not None:
        _check_ml_store(db, values["ml_store_nbr"])
    if values.get("branch_code") is not None:
        _check_unique_branch_code(
            db,
            branch_code=values["branch_code"],
            exclude_branch_id=branch.id,
        )

    if values.get("is_active") is False and branch.is_active:
        return deactivate_branch(db, branch_id=branch.id, actor=actor)

    if values.get("is_active") is True and not branch.is_active:
        _require_room(db, reopened=branch)
        values["deleted_at"] = None

    reactivated = values.get("is_active") is True and not branch.is_active
    changed_fields = _changed_fields_for_update(branch, values)
    for key, value in values.items():
        setattr(branch, key, value)

    if changed_fields:
        event_type = EVENT_REACTIVATED if reactivated else EVENT_UPDATED
        _record_audit(
            db,
            branch=branch,
            actor=actor,
            event_type=event_type,
            changed_fields=changed_fields,
        )
        db.commit()
        db.refresh(branch)

    return branch


def deactivate_branch(db: Session, *, branch_id: UUID, actor: User) -> Branch:
    _require_mutation_role(actor)
    branch = branch_repo.lock_branch(db, branch_id)
    if not branch:
        raise BranchNotFoundError("Branch not found")

    if not branch.is_active:
        return branch

    active_users = _active_user_count(db, branch.store_nbr)
    if active_users:
        raise BranchConflictError(
            {
                "code": "BRANCH_HAS_ACTIVE_USERS",
                "message": "Branch has active users",
                "active_user_count": active_users,
            }
        )

    now = _utc_now()
    changed_fields = {
        "is_active": {"old": True, "new": False},
        "deleted_at": {"old": _as_json(branch.deleted_at), "new": _as_json(now)},
    }
    branch.is_active = False
    branch.deleted_at = now
    _record_audit(
        db,
        branch=branch,
        actor=actor,
        event_type=EVENT_DEACTIVATED,
        changed_fields=changed_fields,
    )
    db.commit()
    db.refresh(branch)
    return branch
