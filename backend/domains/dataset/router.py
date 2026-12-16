from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from typing import List

from core.database import get_db
from core.security import get_current_user_payload
from domains.dataset.models import Store
from domains.dataset.schemas import StoreResponse
from domains.identity.constants import ADMIN_OWNER_ROLES

router = APIRouter(prefix="/stores", tags=["Stores"])

@router.get("/", response_model=List[StoreResponse])
def get_stores(
    payload: dict = Depends(get_current_user_payload),
    db: Session = Depends(get_db),
):
    """
    Mengambil daftar toko (cabang) dataset. Wajib login (JWT).

    Admin/owner melihat seluruh toko; role lain hanya melihat toko miliknya
    sendiri (`store_nbr` di token), sama seperti aturan `require_store_access`.
    User non-admin tanpa `store_nbr` mendapat list kosong.

    Tidak dipakai sebelum login: tidak ada halaman frontend yang memanggilnya,
    dan proxy `/api/backend/*` menolak request tanpa cookie sesi.
    """
    query = db.query(Store)
    if payload.get("role") not in ADMIN_OWNER_ROLES:
        store_nbr = payload.get("store_nbr")
        if store_nbr is None:
            return []
        query = query.filter(Store.store_nbr == int(store_nbr))
    return query.all()
