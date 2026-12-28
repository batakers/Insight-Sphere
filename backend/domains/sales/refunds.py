"""
Refund (SPEC 4.4): barang kembali, uang kembali lewat metode bayar asal, dan penjualan
asalnya tidak diubah.

Admin dan pemilik memproses langsung. Pengguna lain butuh username dan PIN atasan di
permintaan yang sama; tidak ada kode persetujuan seperti diskon, karena refund langsung
dicatat saat disetujui. Total yang dilihat atasan ikut dikirim, jadi refund yang nilainya
berubah sejak itu (misalnya sebagian barangnya baru saja di-refund orang lain) ditolak.
"""
from collections import Counter
from dataclasses import dataclass
from datetime import timedelta
from typing import Optional
from uuid import UUID

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from core import clock
from domains.finance.service import note_money_moved
from domains.identity import service as identity_service
from domains.identity.constants import ADMIN_OWNER_ROLES
from domains.inventory import repository as inv_repo
from domains.queue import service as queue_service
from domains.sales import discounts
from domains.sales import repository as sales_repo
from domains.sales.exceptions import (
    RefundApprovalRequiredError,
    RefundExpiredError,
    RefundIdReusedError,
    RefundItemUnknownError,
    RefundLimitError,
    RefundQuantityError,
    RefundTotalMismatchError,
    TransactionNotFoundError,
)
from domains.sales.models import REFUND_DAYS, Refund, Transaction, TransactionItem
from domains.sales.pricing import refund_amount
from domains.sales.schemas import PAYMENT_CASH, RefundCreate
from domains.sales.service import CheckoutActor, claim_open_shift, require_open_shift

EVENT_CREATED = "REFUND_CREATED"
EVENT_REJECTED = "REFUND_APPROVAL_REJECTED"
MAX_REFUNDS, MAX_REFUND_LINES = 50, 2_000  # per penjualan; semuanya dimuat setiap penjualannya dibuka


@dataclass(frozen=True)
class RefundLine:
    item: TransactionItem
    quantity: int
    amount: int
    damaged: bool


# --- Mencari penjualannya ---


def _visible(sale: Optional[Transaction], actor: CheckoutActor) -> Transaction:
    """Selain admin/owner hanya penjualan di cabangnya; penjualan cabang lain dijawab tidak ada."""
    if sale is None or (actor.role not in ADMIN_OWNER_ROLES and sale.store_nbr != actor.store_nbr):
        raise TransactionNotFoundError("Transaction not found.")
    return sale


def find_by_number(db: Session, number: str, actor: CheckoutActor) -> Transaction:
    """Penjualan dengan nomor struk ini, juga milik kasir lain di cabang yang sama."""
    return _visible(sales_repo.find_transaction_by_number(db, number.lower()), actor)


# --- Isi dan nilainya ---


def _plan(sale: Transaction, request: RefundCreate) -> list[RefundLine]:
    """Baris yang akan dicatat, setelah batas waktu, sisa jumlah, dan totalnya diperiksa."""
    if clock.today_wib() > sale.date + timedelta(days=REFUND_DAYS):
        raise RefundExpiredError(f"Refunds are possible up to {REFUND_DAYS} days after the sale.")
    refunded_lines = sum(len(refund.items) for refund in sale.refunds)
    if len(sale.refunds) >= MAX_REFUNDS or refunded_lines + len(request.items) > MAX_REFUND_LINES:
        raise RefundLimitError("This sale was refunded too many times.")
    items = {item.id: item for item in sale.items}
    lines = []
    for wanted in request.items:
        item = items.get(wanted.item_id)
        if item is None:
            raise RefundItemUnknownError("This item is not part of the sale.")
        left = item.quantity - item.refunded_quantity
        if wanted.quantity > left:
            raise RefundQuantityError(
                f"Only {left} left to refund.", product_id=str(item.product_id), available=left
            )
        lines.append(RefundLine(
            item=item,
            quantity=wanted.quantity,
            amount=refund_amount(item.subtotal, item.quantity, item.refunded_quantity, wanted.quantity),
            damaged=wanted.damaged,
        ))
    total = sum(line.amount for line in lines)
    if total != request.total_amount:
        raise RefundTotalMismatchError("The refund total changed.", total_amount=total)
    return lines


def _recorded(db: Session, sale: Transaction, request: RefundCreate, actor: CheckoutActor) -> Optional[Refund]:
    """Refund yang sudah tersimpan dengan `client_refund_id` ini, atau None. Isi yang berbeda ditolak (409)."""
    if not request.client_refund_id:
        return None
    stored = sales_repo.get_refund_by_client_id(db, request.client_refund_id)
    if stored is None:
        return None
    sent = {(item.item_id, item.quantity, item.damaged) for item in request.items}
    if (
        stored.transaction_id != sale.id
        or stored.processed_by != actor.user_id
        or {(item.transaction_item_id, item.quantity, item.damaged) for item in stored.items} != sent
    ):
        raise RefundIdReusedError("client_refund_id is already used by a different refund.")
    return stored


# --- Persetujuan ---


def _approver_id(
    db: Session, sale: Transaction, request: RefundCreate, actor: CheckoutActor,
    ip_address: Optional[str], user_agent: Optional[str],
) -> UUID:
    """Peran dibaca dari tabel users, bukan dari token, jadi perubahan peran langsung berlaku."""
    user = actor.user
    if user is not None and identity_service.is_user_active(user) and user.role in ADMIN_OWNER_ROLES:
        return user.id
    if not request.username or not request.pin:
        raise RefundApprovalRequiredError("This refund needs a supervisor approval.")
    return discounts.verify_approver(
        db,
        username=request.username,
        pin=request.pin,
        store_nbr=sale.store_nbr,
        cashier_id=actor.user_id,
        ip_address=ip_address,
        user_agent=user_agent,
        rejected_event=EVENT_REJECTED,
    ).id


# --- Mencatat ---


def _return_to_stock(db: Session, sale: Transaction, lines: list[RefundLine], actor: CheckoutActor) -> None:
    """Stok tiap barang berubah satu kali, juga kalau barangnya ada di dua baris penjualan lama."""
    returned: Counter[UUID] = Counter()
    for line in lines:
        if not line.damaged and not line.item.is_service:
            returned[line.item.product_id] += line.quantity
    # Urut per barang, supaya dua refund yang bersamaan tidak saling menunggu.
    for product_id in sorted(returned, key=str):
        inventory = inv_repo.lock_stock(db, product_id, sale.store_nbr)
        inventory.current_stock += returned[product_id]
        inventory.version += 1
        inv_repo.create_movement(
            db,
            inventory_id=inventory.id,
            movement_type="IN",
            quantity=returned[product_id],
            stock_after=inventory.current_stock,
            reason="Refund",
            source="cashier",
            reference_id=sale.id,
            performed_by=actor.user_id,
        )


def create_refund(
    db: Session,
    transaction_id: UUID,
    request: RefundCreate,
    actor: CheckoutActor,
    *,
    ip_address: Optional[str],
    user_agent: Optional[str],
) -> Refund:
    """
    Catat refund, stok, dan uang laci dalam satu penyimpanan. Semua diperiksa sebelum PIN,
    jadi refund yang memang tidak mungkin tidak memakan jatah percobaan PIN, lalu diperiksa
    lagi setelah penjualannya dikunci.
    """
    sale = _visible(sales_repo.get_transaction_detail(db, transaction_id), actor)
    recorded = _recorded(db, sale, request, actor)
    if recorded is not None:
        return recorded
    _plan(sale, request)
    store_nbr = sale.store_nbr
    if sale.payment_method == PAYMENT_CASH:
        require_open_shift(db, store_nbr, actor.user_id)
    approved_by = _approver_id(db, sale, request, actor, ip_address, user_agent)

    try:
        shift = None
        if sale.payment_method == PAYMENT_CASH:
            shift = claim_open_shift(db, sale.store_nbr, actor.user_id)
            note_money_moved(shift)
        sale = sales_repo.lock_transaction_detail(db, transaction_id)
        # Kiriman kembar menunggu kunci tadi; yang pertama mungkin sudah tercatat.
        recorded = _recorded(db, sale, request, actor)
        if recorded is not None:
            unused = approved_by not in (actor.user_id, recorded.approved_by)
            db.rollback()
            if unused:
                discounts.tell_unused_approval(
                    db, approver_id=approved_by, store_nbr=store_nbr, cashier_id=actor.user_id
                )
                db.commit()
            return recorded

        lines = _plan(sale, request)
        now = clock.now_wib()
        refund = sales_repo.add_refund(
            db,
            lines,
            transaction_id=sale.id,
            store_nbr=sale.store_nbr,
            date=now.date(),
            time=now.time().replace(microsecond=0),
            total_amount=request.total_amount,
            payment_method=sale.payment_method,
            reason=request.reason,
            note=request.note,
            processed_by=actor.user_id,
            approved_by=approved_by,
            cash_session_id=shift.id if shift else None,
            client_refund_id=request.client_refund_id,
        )
        _return_to_stock(db, sale, lines, actor)
        queue_service.cancel_if_refunded(db, sale, user_id=actor.user_id)
        sales_repo.add_audit_event(db, sale.store_nbr, EVENT_CREATED, {
            "refund_id": str(refund.id),
            "transaction_id": str(sale.id),
            "total_amount": request.total_amount,
            "payment_method": sale.payment_method,
            "reason": request.reason,
            "processed_by": str(actor.user_id),
            "approved_by": str(approved_by),
            "items": [
                {"product_id": str(line.item.product_id), "quantity": line.quantity, "damaged": line.damaged}
                for line in lines
            ],
            "ip_address": ip_address,
        })
        if approved_by != actor.user_id:
            discounts.tell_approver(
                db, approver_id=approved_by, kind="refund", amount=request.total_amount, store_nbr=sale.store_nbr,
                cashier_id=actor.user_id,
            )
        db.commit()
    except Exception as error:
        db.rollback()
        if approved_by != actor.user_id:
            discounts.tell_unused_approval(
                db, approver_id=approved_by, store_nbr=store_nbr, cashier_id=actor.user_id
            )
            db.commit()
        if isinstance(error, IntegrityError):
            raise RefundIdReusedError("client_refund_id is already used by a different refund.") from error
        raise
    return refund
