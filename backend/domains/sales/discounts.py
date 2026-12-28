"""
Izin diskon (SPEC 4.1).

Admin, pemilik, dan manajer stok (di cabangnya) boleh memberi diskon langsung. Pengguna
lain butuh kode persetujuan: atasan memasukkan username dan PIN di layar kasir, lalu
server memberi kode yang berlaku 5 menit, sekali pakai, dan terikat pada kasir, cabang,
serta isi keranjang (barang, jumlah, dan persen diskon) yang disetujui. Tanpa ikatan ke
isi keranjang, persetujuan 50% untuk belanja kecil bisa dipakai untuk belanja besar.
Total yang dilihat atasan ikut disimpan, jadi kalau harga produk berubah dalam 5 menit
itu, persetujuannya tidak berlaku lagi.
"""
import hashlib
import secrets
from dataclasses import dataclass
from datetime import timedelta
from typing import Optional
from uuid import UUID

from sqlalchemy.orm import Session

from core import clock
from core.base_model import get_utc_now
from domains.branches import repository as branch_repo
from domains.identity import supervisor
from domains.identity.models import User
from domains.identity.names import name_for
from domains.notification.models import Notification, NotificationCategory, NotificationPriority
from domains.sales import repository as sales_repo
from domains.sales.exceptions import (
    ApproverLockedError,
    ApproverNotAllowedError,
    ApproverRejectedError,
    CheckoutError,
    DiscountApprovalInvalidError,
    DiscountApprovalMismatchError,
    DiscountApprovalRequiredError,
)
from domains.sales.models import DiscountApproval
from domains.sales.pricing import PricedSale
from domains.sales.schemas import DiscountApprovalRequest, TransactionCreate

APPROVAL_SECONDS = 5 * 60
EVENT_APPROVED = "DISCOUNT_APPROVED"
EVENT_REJECTED = "DISCOUNT_APPROVAL_REJECTED"


@dataclass(frozen=True)
class DiscountGrant:
    """Siapa yang bertanggung jawab atas diskon, dan persetujuan yang dipakai (kalau ada)."""

    approved_by: UUID
    approval_id: Optional[UUID] = None


def has_discount(cart) -> bool:
    return cart.discount_pct > 0 or any(item.discount_pct > 0 for item in cart.items)


def cart_snapshot(cart) -> dict:
    """
    Isi keranjang yang dibandingkan: jumlah per barang dan persen diskon, plus diskon
    transaksi. Urutan baris dan baris yang dipecah atau digabung tidak berpengaruh.
    """
    quantities: dict[tuple[str, float], int] = {}
    for item in cart.items:
        key = (str(item.product_id), float(item.discount_pct))
        quantities[key] = quantities.get(key, 0) + item.quantity
    return {
        "discount_pct": float(cart.discount_pct),
        "items": [
            {"product_id": product_id, "discount_pct": discount_pct, "quantity": quantity}
            for (product_id, discount_pct), quantity in sorted(quantities.items())
        ],
    }


def _hash_code(code: str) -> str:
    return hashlib.sha256(code.encode("utf-8")).hexdigest()


def verify_approver(
    db: Session,
    *,
    username: str,
    pin: str,
    store_nbr: int,
    cashier_id: UUID,
    ip_address: Optional[str],
    user_agent: Optional[str],
    rejected_event: str = EVENT_REJECTED,
) -> User:
    """Atasan dengan PIN yang benar dan berhak di cabang ini. Penolakan tercatat di audit."""
    error: CheckoutError
    cashier = db.get(User, cashier_id)
    try:
        approver = supervisor.verify_supervisor_pin(
            db, username=username, pin=pin, requested_by=cashier.username, ip_address=ip_address, user_agent=user_agent
        )
        if supervisor.can_approve_at(approver, store_nbr):
            return approver
        error = ApproverNotAllowedError("This account cannot approve at this branch.")
        tell_unused_approval(db, approver_id=approver.id, store_nbr=store_nbr, cashier_id=cashier_id)
    except supervisor.SupervisorPinLocked as locked:
        error = ApproverLockedError("Too many wrong approval PINs from this account. Try again later.", locked.wait)
    except supervisor.SupervisorPinRejected as rejected:
        error = ApproverRejectedError("Approver username or PIN is incorrect.")
        if rejected.guessed:
            _tell_guessing(db, approver=rejected.guessed, store_nbr=store_nbr, cashier=cashier)
    sales_repo.add_audit_event(db, store_nbr, rejected_event, {
        "cashier_id": str(cashier_id),
        "username_attempted": username,
        "reason": error.code,
        "ip_address": ip_address,
    })
    db.commit()
    raise error


def tell_approver(
    db: Session, *, approver_id: UUID, kind: str, amount: float, store_nbr: int, cashier_id: UUID
) -> None:
    """Kabari atasan bahwa PIN persetujuannya dipakai, supaya pemakaian orang lain cepat ketahuan. Pemanggil commit."""
    branch = branch_repo.get_branch_by_store_nbr(db, store_nbr)
    cashier = name_for(db, db.get(User, approver_id), db.get(User, cashier_id))
    label = {"discount": "Diskon", "refund": "Refund"}[kind]
    money = f"Rp {amount:,.0f}".replace(",", ".")
    db.add(Notification(
        recipient_id=approver_id,
        category=NotificationCategory.SYSTEM,
        priority=NotificationPriority.HIGH,
        title="PIN persetujuan kamu dipakai",
        message=(
            f"{label} {money} di {branch.name}, kasir {cashier or 'lain'}, "
            f"pukul {clock.now_wib():%H.%M}. Kalau bukan kamu, ganti PIN persetujuanmu di Profil."
        ),
        action_link="/profil",
        meta_data={"kind": kind, "amount": amount, "store_nbr": store_nbr, "cashier_id": str(cashier_id)},
    ))


def tell_unused_approval(db: Session, *, approver_id: UUID, store_nbr: int, cashier_id: UUID) -> None:
    """Kabari atasan bahwa PIN persetujuannya diketik dengan benar walau tidak ada yang disetujui: jawaban yang
    berbeda dari PIN salah sudah cukup untuk memastikan sebuah PIN. Pemanggil commit."""
    branch = branch_repo.get_branch_by_store_nbr(db, store_nbr)
    cashier = name_for(db, db.get(User, approver_id), db.get(User, cashier_id))
    db.add(Notification(
        recipient_id=approver_id,
        category=NotificationCategory.SYSTEM,
        priority=NotificationPriority.HIGH,
        title="PIN persetujuan kamu diketik",
        message=(
            f"PIN-nya benar, tetapi tidak ada yang disetujui. Di {branch.name}, dari akun {cashier or 'lain'}, "
            f"pukul {clock.now_wib():%H.%M}. Kalau bukan kamu, ganti PIN persetujuanmu di Profil."
        ),
        action_link="/profil",
        meta_data={"kind": "unused", "store_nbr": store_nbr, "cashier_id": str(cashier_id)},
    ))


def _tell_guessing(db: Session, *, approver: User, store_nbr: int, cashier: User) -> None:
    """Kabari atasan bahwa PIN-nya ditebak sampai akun yang mengetik terkunci. Pemanggil commit."""
    branch = branch_repo.get_branch_by_store_nbr(db, store_nbr)
    db.add(Notification(
        recipient_id=approver.id,
        category=NotificationCategory.SYSTEM,
        priority=NotificationPriority.HIGH,
        title="PIN persetujuanmu salah diketik berkali-kali",
        message=(
            f"Dari akun {name_for(db, approver, cashier) or 'lain'} di {branch.name}, pukul {clock.now_wib():%H.%M}. "
            "Akun itu dikunci sementara dari persetujuan."
        ),
        action_link="/profil",
        meta_data={"kind": "guess", "store_nbr": store_nbr, "cashier_id": str(cashier.id)},
    ))


def grant_approval(
    db: Session,
    *,
    request: DiscountApprovalRequest,
    sale: PricedSale,
    approver: User,
    cashier_id: UUID,
    store_nbr: int,
    ip_address: Optional[str],
) -> tuple[str, DiscountApproval]:
    """Simpan persetujuan dan kembalikan kodenya. Kode asli hanya ada di jawaban ini."""
    code = secrets.token_urlsafe(32)
    cart = cart_snapshot(request)
    approval = sales_repo.add_discount_approval(
        db,
        code_hash=_hash_code(code),
        store_nbr=store_nbr,
        cashier_id=cashier_id,
        approved_by=approver.id,
        cart=cart,
        total_amount=sale.total_amount,
        expires_at=get_utc_now() + timedelta(seconds=APPROVAL_SECONDS),
    )
    sales_repo.add_audit_event(db, store_nbr, EVENT_APPROVED, {
        "approval_id": str(approval.id),
        "cashier_id": str(cashier_id),
        "approved_by": str(approver.id),
        "cart": cart,
        "subtotal_amount": sale.subtotal_amount,
        "promo_amount": sale.promo_amount,
        "discount_amount": sale.discount_amount,
        "total_amount": sale.total_amount,
        "ip_address": ip_address,
    })
    tell_approver(
        db, approver_id=approver.id, kind="discount", amount=sale.discount_amount, store_nbr=store_nbr,
        cashier_id=cashier_id,
    )
    db.commit()
    return code, approval


def authorize_discount(
    db: Session, transaction_data: TransactionCreate, sale: PricedSale, user: Optional[User]
) -> Optional[DiscountGrant]:
    """
    Izin untuk diskon di `transaction_data` (nilainya sudah dihitung di `sale`), atau None
    kalau tanpa diskon. Kode persetujuan ditandai terpakai di sesi ini; rollback penjualan
    membatalkannya.
    """
    if not has_discount(transaction_data):
        return None
    if user is not None and supervisor.can_approve_at(user, transaction_data.store_nbr):
        return DiscountGrant(approved_by=user.id)
    if not transaction_data.discount_approval_code:
        raise DiscountApprovalRequiredError("This discount needs a supervisor approval.")

    now = get_utc_now()
    approval = sales_repo.get_usable_approval(
        db,
        code_hash=_hash_code(transaction_data.discount_approval_code),
        cashier_id=transaction_data.cashier_id,
        store_nbr=transaction_data.store_nbr,
        now=now,
    )
    if approval is None:
        raise DiscountApprovalInvalidError("The discount approval is used, expired, or not for this sale.")
    if approval.cart != cart_snapshot(transaction_data) or approval.total_amount != sale.total_amount:
        raise DiscountApprovalMismatchError("The cart or a price changed after the discount was approved.")
    if not sales_repo.claim_approval(db, approval.id, now):
        raise DiscountApprovalInvalidError("The discount approval is used, expired, or not for this sale.")
    return DiscountGrant(approved_by=approval.approved_by, approval_id=approval.id)
