"""Akun demo (SPEC 4.14). Hanya ada di database yang ditandai demo (`store_settings.is_demo`)."""
from typing import Optional

from fastapi import Depends, HTTPException, status
from sqlalchemy.orm import Session

from core.database import DB_SESSION
from core.security import get_current_user_payload
from domains.identity.constants import ROLE_CASHIER, ROLE_INVENTORY_MANAGER, ROLE_OWNER
from domains.settings import repository as settings_repo

DEMO_ACCOUNTS = {
    ROLE_OWNER: "demo_pemilik",
    ROLE_CASHIER: "demo_kasir",
    ROLE_INVENTORY_MANAGER: "demo_stok",
}
# Semua orang di data contoh (`scripts/demo/catalog.py`). Pengunjung demo hanya melihat nama mereka.
SAMPLE_PEOPLE = frozenset({
    *DEMO_ACCOUNTS.values(), "kasir_melati", "kasir_kenanga", "stok_kenanga", "kasir_dahlia", "stok_dahlia",
})
# Bukan rahasia: akun ini memang terbuka untuk pengunjung. Dipakai untuk mencoba persetujuan atasan.
DEMO_PIN = "2468"


def is_demo_account(db: Session, username: Optional[str]) -> bool:
    return username in DEMO_ACCOUNTS.values() and settings_repo.is_demo(db)


def forbid_demo_account(payload: dict = Depends(get_current_user_payload), db: Session = DB_SESSION) -> None:
    """Dipasang di semua endpoint yang mengubah akun, supaya satu pengunjung tidak mengunci yang lain."""
    if is_demo_account(db, payload.get("sub")):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"code": "AKUN_DEMO", "message": "Akun demo tidak bisa mengubah akun."},
        )
