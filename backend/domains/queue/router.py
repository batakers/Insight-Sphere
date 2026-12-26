from typing import Literal, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from core.database import get_db
from core.security import (
    get_current_user, get_current_user_payload, require_owner_or_admin, resolve_store_scope,
)
from domains.identity.models import User
from domains.queue import messages, service
from domains.queue.schemas import QueueBoardResponse, QueueMove, QueueOrderResponse, WhatsappState
from domains.sales.exceptions import CheckoutError

router = APIRouter(prefix="/queue", tags=["Queue"])


@router.get("", response_model=QueueBoardResponse)
def get_board(
    store_nbr: Optional[int] = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
    payload: dict = Depends(get_current_user_payload),
):
    """Papan antrian. Admin dan pemilik boleh melihat semua cabang; peran lain hanya cabangnya."""
    return service.get_board(db, resolve_store_scope(store_nbr, payload), user)


@router.get("/whatsapp", response_model=WhatsappState, dependencies=[Depends(require_owner_or_admin)])
def get_whatsapp_state(db: Session = Depends(get_db)):
    """Keadaan WhatsApp antrian untuk Pengaturan. Hanya admin dan pemilik."""
    return messages.get_state(db)


@router.post("/{order_id}/messages/{kind}/manual", response_model=QueueOrderResponse)
def mark_manual(
    order_id: UUID,
    kind: Literal["created", "ready"],
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
    payload: dict = Depends(get_current_user_payload),
):
    """Catat bahwa staf mengirim pesannya sendiri lewat WhatsApp."""
    try:
        messages.mark_manual(db, order_id, kind, user_id=user.id, store_nbr=resolve_store_scope(None, payload))
        return service.get_order(db, order_id, user)
    except CheckoutError as error:
        raise HTTPException(status_code=error.status_code, detail=error.to_detail())


@router.post("/{order_id}/status", response_model=QueueOrderResponse)
def move(
    order_id: UUID,
    request: QueueMove,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
    payload: dict = Depends(get_current_user_payload),
):
    """Maju atau mundur satu langkah. Semua pegawai di cabang itu boleh; orang dan jamnya dicatat."""
    try:
        return service.move(db, order_id, request, user=user, store_nbr=resolve_store_scope(None, payload))
    except CheckoutError as error:
        raise HTTPException(status_code=error.status_code, detail=error.to_detail())
