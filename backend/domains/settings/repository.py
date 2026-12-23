from typing import Optional
from uuid import UUID

from sqlalchemy import func
from sqlalchemy.orm import Session

from domains.identity.models import User
from domains.observability.models import AuditEvent
from domains.settings.models import SETTINGS_ID, StoreSettings


def find(db: Session) -> Optional[StoreSettings]:
    return db.get(StoreSettings, SETTINGS_ID)


def is_demo(db: Session) -> bool:
    return bool(db.query(StoreSettings.is_demo).filter_by(id=SETTINGS_ID).scalar())


def find_for_update(db: Session) -> Optional[StoreSettings]:
    return db.query(StoreSettings).filter_by(id=SETTINGS_ID).populate_existing().with_for_update().first()


def add(db: Session) -> StoreSettings:
    row = StoreSettings(id=SETTINGS_ID)
    db.add(row)
    db.flush()  # mengisi nilai bawaan
    return row


def user_name(db: Session, user_id: Optional[UUID]) -> Optional[str]:
    return db.query(func.coalesce(User.full_name, User.username)).filter(User.id == user_id).scalar()


def record_change(db: Session, event_type: str, actor_id: UUID, changed_fields: dict) -> None:
    db.add(AuditEvent(
        store_nbr=None,
        event_type=event_type,
        event_data={"actor_user_id": str(actor_id), "changed_fields": changed_fields},
    ))
