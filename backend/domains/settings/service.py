"""Pengaturan toko dan struk (SPEC 4.15)."""
from uuid import UUID

from sqlalchemy.orm import Session

from domains.identity.models import User
from domains.identity.names import shown_name
from domains.settings import repository
from domains.settings.schemas import StoreSettingsResponse, StoreSettingsUpdate

EVENT_UPDATED = "STORE_SETTINGS_UPDATED"

_DEFAULTS = {
    "store_name": "", "receipt_name": "", "receipt_thanks": "",
    "receipt_show_cashier": True, "receipt_auto_print": False,
}


def _values(row) -> dict:
    return {name: getattr(row, name) for name in _DEFAULTS} if row else dict(_DEFAULTS)


def get_settings(db: Session) -> StoreSettingsResponse:
    row = repository.find(db)
    saved = row is not None and row.updated_by is not None
    return StoreSettingsResponse(
        **_values(row),
        updated_at=row.updated_at if saved else None,
        updated_by_name=shown_name(db.get(User, row.updated_by)) if saved else None,
    )


def get_store_name(db: Session) -> str:
    return _values(repository.find(db))["store_name"]


def update_settings(db: Session, data: StoreSettingsUpdate, actor_id: UUID) -> StoreSettingsResponse:
    """Simpan semua isian. Yang berubah dicatat di audit; tanpa perubahan tidak ada yang ditulis."""
    try:
        row = repository.find_for_update(db) or repository.add(db)
        before, after = _values(row), data.model_dump()
        changed = {
            name: {"before": before[name], "after": after[name]} for name in after if before[name] != after[name]
        }
        if changed:
            for name, value in after.items():
                setattr(row, name, value)
            row.updated_by = actor_id
            repository.record_change(db, EVENT_UPDATED, actor_id, changed)
        db.commit()
    except Exception:
        db.rollback()
        raise
    return get_settings(db)
