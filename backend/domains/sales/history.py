"""
Riwayat dan rincian transaksi (SPEC 4.2). Admin/owner melihat semua penjualan; peran lain
hanya penjualannya sendiri dan yang refundnya ia proses, tanpa uang dari laci yang belum
dihitung (SPEC 4.3).
"""
import re
from datetime import date, timezone
from typing import Optional
from uuid import UUID

from sqlalchemy.orm import Session

from core import clock
from domains.finance import repository as finance_repo
from domains.finance.models import CashSession
from domains.identity.constants import ADMIN_OWNER_ROLES
from domains.identity.names import shown_name
from domains.sales import repository as sales_repo
from domains.sales.exceptions import TransactionAccessDeniedError, TransactionNotFoundError
from domains.sales.models import Transaction
from domains.sales.schemas import TransactionHistoryRow
from domains.sales.service import CheckoutActor


def _opened_on(shift: CashSession) -> date:
    started = shift.start_time if shift.start_time.tzinfo else shift.start_time.replace(tzinfo=timezone.utc)
    return started.astimezone(clock.WIB).date()


def _row(sale: Transaction, uncounted: Optional[UUID]) -> TransactionHistoryRow:
    """Satu baris riwayat; `uncounted`: shift yang uangnya belum boleh terlihat."""
    row = TransactionHistoryRow.model_validate(sale)
    if uncounted is None or uncounted not in (
        sale.cash_session_id, *(refund.cash_session_id for refund in sale.refunds)
    ):
        return row
    return row.model_copy(update={
        **dict.fromkeys((
            "subtotal_amount", "promo_amount", "discount_amount", "total_amount", "refunded_amount",
            "cash_received", "change_amount",
        )),
        "amounts_hidden": True,
    })


def list_history(
    db: Session,
    actor: CheckoutActor,
    *,
    day: Optional[date] = None,
    tab: str = "all",
    query: str = "",
    store_nbr: Optional[int] = None,
    cashier_id: Optional[UUID] = None,
    cash_session_id: Optional[UUID] = None,
    limit: int = 10,
    offset: int = 0,
) -> dict:
    """
    Satu halaman riwayat untuk `day` (WIB), atau untuk satu shift kalau `cash_session_id`
    diisi. Tanpa keduanya: hari ini.
    """
    own = None if actor.role in ADMIN_OWNER_ROLES else actor.user_id
    if own is not None:
        cashier_id = own
    if day is None and cash_session_id is None:
        day = clock.today_wib()
    everywhere = sales_repo.history_scope(day=day, cashier_id=own, cash_session_id=cash_session_id)
    # Cabang yang dipilih adalah dasar semua angka (SPEC 4.5), bukan saringan daftar.
    scope = sales_repo.history_scope(day=day, cashier_id=own, cash_session_id=cash_session_id, store_nbr=store_nbr)

    # Refund dihitung di hari refund, oleh yang memprosesnya, jadi penjualannya bisa dari hari lain.
    refund_scope = sales_repo.refund_scope(
        day=day, processed_by=own, cash_session_id=cash_session_id, store_nbr=store_nbr
    )
    if tab == "refund":
        listed, cashier_id = [sales_repo.refunded_sales(refund_scope)], None if own is not None else cashier_id
    else:
        listed = scope

    items, total = sales_repo.list_history(
        db,
        listed,
        tab=tab,
        number=re.sub(r"[\s#-]", "", query).lower(),
        cashier_id=cashier_id,
        limit=limit,
        offset=offset,
    )
    shift = None if own is None else finance_repo.get_uncounted_session_by_cashier(db, own)
    hidden = shift is not None and (
        cash_session_id == shift.id
        or (cash_session_id is None and day >= _opened_on(shift))
    )
    numbers = sales_repo.count_history(db, scope)
    refunds = sales_repo.count_refunds(db, refund_scope)
    cashiers = [
        {"id": user.id, "name": name}
        for user in sales_repo.history_cashiers(db, scope, cashier_id)
        if (name := shown_name(user))
    ]
    return {
        "items": [_row(sale, shift.id if shift else None) for sale in items],
        "amounts_hidden": hidden,
        "total": total,
        "counts": {
            "all": numbers["all"],
            "cash": numbers["cash"],
            "qris": numbers["qris"],
            "discount": numbers["discounted"],
            "refund": refunds["count"],
        },
        "summary": {
            "count": numbers["all"],
            "branches": numbers["branches"],
            "revenue": None if hidden else numbers["revenue"] - refunds["amount"],
            "discount": None if hidden else numbers["discount"],
            "refund": None if hidden else refunds["amount"],
        },
        "cashiers": sorted(cashiers, key=lambda cashier: cashier["name"].casefold()),
        "branches": sales_repo.history_branches(db, everywhere, store_nbr if own is None else None),
    }


def get_detail(db: Session, transaction_id: UUID, actor: CheckoutActor) -> Transaction:
    transaction = sales_repo.get_transaction_detail(db, transaction_id)
    if transaction is None:
        raise TransactionNotFoundError("Transaction not found.")
    handled = {transaction.cashier_id, *(refund.processed_by for refund in transaction.refunds)}
    if actor.role not in ADMIN_OWNER_ROLES and actor.user_id not in handled:
        raise TransactionAccessDeniedError("You can only open your own sales.")
    return transaction
