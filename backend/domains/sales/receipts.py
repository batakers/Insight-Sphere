"""Struk digital (SPEC 4.9): isi struk untuk pembeli, tanpa login dan tanpa data pembeli."""
from datetime import timedelta

from sqlalchemy.orm import Session

from core import clock
from domains.identity.names import is_outsider, printed_name
from domains.sales import repository as sales_repo
from domains.sales.exceptions import TransactionNotFoundError
from domains.sales.schemas import PublicReceipt, PublicReceiptLine, PublicReceiptQueue
from domains.settings import service as settings_service

RECEIPT_DAYS = 30


def get_public_receipt(db: Session, code: str) -> PublicReceipt:
    """Kode yang salah dan yang sudah lewat dijawab sama, supaya tidak ada yang bisa ditebak dari jawabannya."""
    sale = sales_repo.find_transaction_by_receipt_code(db, code)
    if sale is None or clock.today_wib() > sale.date + timedelta(days=RECEIPT_DAYS):
        raise TransactionNotFoundError("Receipt not found.")
    settings = settings_service.get_settings(db)
    names_cashier = settings.receipt_show_cashier and sale.cashier is not None and not is_outsider(db, sale.cashier)
    return PublicReceipt(
        store_name=settings.receipt_name or settings.store_name,
        thanks=settings.receipt_thanks,
        branch_name=sale.branch_name,
        cashier_name=printed_name(sale.cashier) if names_cashier else None,
        number=sale.id.hex[:8].upper(),
        date=sale.date,
        time=sale.time,
        lines=[
            PublicReceiptLine(
                name=item.product_name,
                quantity=item.quantity,
                unit=item.product.unit,
                price=item.unit_price_at_time,
                amount=item.subtotal + item.promo_amount + item.discount_amount + item.transaction_discount_amount,
                discount_pct=item.discount_pct,
                discount_amount=item.discount_amount,
            )
            for item in sorted(sale.items, key=lambda item: item.product_name.lower())
        ],
        promo_amount=sale.promo_amount,
        order_discount_pct=sale.discount_pct,
        order_discount_amount=sum(item.transaction_discount_amount for item in sale.items),
        total_amount=sale.total_amount,
        payment_method=sale.payment_method,
        cash_received=sale.cash_received,
        change_amount=sale.change_amount,
        queue=PublicReceiptQueue(code=sale.queue.code, due_at=sale.queue.due_at) if sale.queue else None,
        valid_until=sale.date + timedelta(days=RECEIPT_DAYS),
    )
