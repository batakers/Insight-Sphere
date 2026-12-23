from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from core.database import get_db
from core.security import get_current_user, get_current_user_payload, require_owner_or_admin
from domains.identity.models import User
from domains.settings import repository, service
from domains.settings.schemas import PublicSettingsResponse, StoreSettingsResponse, StoreSettingsUpdate

router = APIRouter(prefix="/settings", tags=["Settings"])


@router.get("", response_model=StoreSettingsResponse, dependencies=[Depends(get_current_user_payload)])
def get_settings(db: Session = Depends(get_db)):
    """Pengaturan toko dan struk; semua peran membacanya untuk struk."""
    return service.get_settings(db)


@router.put("", response_model=StoreSettingsResponse, dependencies=[Depends(require_owner_or_admin)])
def update_settings(
    data: StoreSettingsUpdate, db: Session = Depends(get_db), user: User = Depends(get_current_user)
):
    """Ubah pengaturan. Hanya admin dan pemilik."""
    return service.update_settings(db, data, actor_id=user.id)


@router.get("/public", response_model=PublicSettingsResponse)
def get_public_settings(db: Session = Depends(get_db)):
    """Nama toko untuk layar masuk, dan apakah ini demo (tanpa login)."""
    return {"store_name": service.get_store_name(db), "is_demo": repository.is_demo(db)}
