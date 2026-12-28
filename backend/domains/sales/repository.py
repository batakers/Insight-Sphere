"""
Sales Repository — Data Access Layer.
Hanya bertugas ngobrol dengan database. Tidak ada logika bisnis di sini.
"""
import secrets
from typing import Iterable, Optional
from datetime import date, datetime
from uuid import UUID, uuid4
from sqlalchemy import String, case, cast, func, or_, select
from sqlalchemy.orm import Session, joinedload, selectinload
from domains.sales.ledger import item_revenue, revenue
from domains.sales.models import DiscountApproval, Refund, RefundItem, Transaction, TransactionItem
from domains.sales.pricing import PricedSale
from domains.observability.models import AuditEvent
from domains.branches.models import Branch
from domains.identity.models import User
from domains.queue import service as queue_service
from domains.queue.models import QueueEvent, QueueOrder
from domains.dataset.models import Store


def list_transactions(
    db: Session,
    skip: int = 0,
    limit: int = 100,
    cashier_id: Optional[UUID] = None,
    date_from: Optional[date] = None,
    date_to: Optional[date] = None,
):
    """
    Penjualan tanpa barangnya, karena jawabannya tidak memuatnya.

    Filter opsional:
    - cashier_id : scope ke satu kasir (untuk /mine atau admin filter)
    - date_from  : tanggal awal (inklusif)
    - date_to    : tanggal akhir (inklusif)
    """
    q = db.query(Transaction).options(selectinload(Transaction.discount_approver))
    if cashier_id is not None:
        q = q.filter(Transaction.cashier_id == cashier_id)
    if date_from is not None:
        q = q.filter(Transaction.date >= date_from)
    if date_to is not None:
        q = q.filter(Transaction.date <= date_to)
    return q.order_by(Transaction.created_at.desc()).offset(skip).limit(limit).all()


# --- Riwayat dan rincian ---

_IS_CASH = Transaction.payment_method == "CASH"
_IS_QRIS = Transaction.payment_method == "QRIS"
_HAS_DISCOUNT = Transaction.discount_amount > 0
_TAB_FILTERS = {"cash": _IS_CASH, "qris": _IS_QRIS, "discount": _HAS_DISCOUNT}


def history_scope(
    *,
    day: Optional[date],
    cashier_id: Optional[UUID],
    cash_session_id: Optional[UUID],
    store_nbr: Optional[int] = None,
) -> list:
    """Batas data yang boleh dilihat dan dihitung: hari, shift, pemiliknya, dan cabang."""
    scope = []
    if day is not None:
        scope.append(Transaction.date == day)
    if cashier_id is not None:
        scope.append(Transaction.cashier_id == cashier_id)
    if cash_session_id is not None:
        scope.append(Transaction.cash_session_id == cash_session_id)
    if store_nbr is not None:
        scope.append(Transaction.store_nbr == store_nbr)
    return scope


def refund_scope(
    *,
    day: Optional[date],
    processed_by: Optional[UUID],
    cash_session_id: Optional[UUID],
    store_nbr: Optional[int] = None,
) -> list:
    """Sama seperti `history_scope`, tetapi untuk refund: harinya, pemrosesnya, lacinya, dan cabangnya."""
    scope = []
    if day is not None:
        scope.append(Refund.date == day)
    if processed_by is not None:
        scope.append(Refund.processed_by == processed_by)
    if cash_session_id is not None:
        scope.append(Refund.cash_session_id == cash_session_id)
    if store_nbr is not None:
        scope.append(Refund.store_nbr == store_nbr)
    return scope


def refunded_sales(scope: list):
    """Filter penjualan yang punya refund di `refund_scope` ini."""
    return Transaction.id.in_(select(Refund.transaction_id).where(*scope))


def count_refunds(db: Session, scope: list) -> dict:
    """Jumlah penjualan yang di-refund dan total uangnya."""
    row = (
        db.query(
            func.count(func.distinct(Refund.transaction_id)).label("count"),
            func.coalesce(func.sum(Refund.total_amount), 0).label("amount"),
        )
        .filter(*scope)
        .one()
    )
    return dict(row._mapping)


def list_history(
    db: Session,
    scope: list,
    *,
    tab: str,
    number: str,
    cashier_id: Optional[UUID],
    limit: int,
    offset: int,
) -> tuple[list[Transaction], int]:
    """Satu halaman penjualan terbaru dulu dan jumlah semua yang cocok. `number`: nomor tanpa tanda hubung."""
    query = db.query(Transaction).filter(*scope)
    if tab in _TAB_FILTERS:
        query = query.filter(_TAB_FILTERS[tab])
    if cashier_id is not None:
        query = query.filter(Transaction.cashier_id == cashier_id)
    if number:
        # Nomor di struk adalah 8 huruf pertama id; id lengkap yang ditempel juga cocok.
        digits = func.replace(cast(Transaction.id, String), "-", "")
        query = query.filter(
            or_(
                func.substr(digits, 1, 8).contains(number, autoescape=True),
                digits.startswith(number, autoescape=True),
            )
        )
    items = (
        query.options(
            joinedload(Transaction.cashier),
            joinedload(Transaction.branch),
            joinedload(Transaction.discount_approver),
            joinedload(Transaction.queue),
            selectinload(Transaction.refunds),
        )
        .order_by(
            Transaction.date.desc(), Transaction.time.desc(), Transaction.created_at.desc(), Transaction.id.desc()
        )
        .offset(offset)
        .limit(limit)
        .all()
    )
    return items, query.count()


def count_history(db: Session, scope: list) -> dict:
    """Jumlah per tab dan ringkasan uang seluruh `scope`."""
    row = (
        db.query(
            func.count(Transaction.id).label("all"),
            func.coalesce(func.sum(case((_IS_CASH, 1), else_=0)), 0).label("cash"),
            func.coalesce(func.sum(case((_IS_QRIS, 1), else_=0)), 0).label("qris"),
            func.coalesce(func.sum(case((_HAS_DISCOUNT, 1), else_=0)), 0).label("discounted"),
            func.count(func.distinct(Transaction.store_nbr)).label("branches"),
            func.coalesce(func.sum(Transaction.total_amount), 0).label("revenue"),
            func.coalesce(func.sum(Transaction.discount_amount), 0).label("discount"),
        )
        .filter(*scope)
        .one()
    )
    return dict(row._mapping)


def history_cashiers(db: Session, scope: list, chosen: Optional[UUID]) -> Iterable[User]:
    """Kasir yang berjualan di `scope`, ditambah yang sedang dipilih di filter."""
    sold = db.query(Transaction.cashier_id).filter(*scope, Transaction.cashier_id.is_not(None))
    return db.query(User).filter(or_(User.id.in_(sold), User.id == chosen)).all()


def history_branches(db: Session, scope: list, chosen: Optional[int]) -> list[Branch]:
    """Cabang yang berjualan di `scope`, ditambah yang sedang dipilih di filter."""
    sold = db.query(Transaction.store_nbr).filter(*scope)
    return (
        db.query(Branch)
        .filter(or_(Branch.store_nbr.in_(sold), Branch.store_nbr == chosen))
        .order_by(Branch.store_nbr)
        .all()
    )


def _details(db: Session):
    """Transaksi beserta barang, nama produk, dan refundnya; produk yang sudah dihapus tetap terbaca."""
    refunds = selectinload(Transaction.refunds)
    return db.query(Transaction).options(
        selectinload(Transaction.items).joinedload(TransactionItem.product),
        selectinload(Transaction.items).selectinload(TransactionItem.refund_items),
        joinedload(Transaction.cashier),
        joinedload(Transaction.branch),
        joinedload(Transaction.discount_approver),
        joinedload(Transaction.queue).selectinload(QueueOrder.events).joinedload(QueueEvent.user),
        joinedload(Transaction.queue).selectinload(QueueOrder.messages),
        refunds.joinedload(Refund.processor),
        refunds.joinedload(Refund.approver),
        refunds.selectinload(Refund.items),
    )


def get_transaction_detail(db: Session, transaction_id: UUID) -> Optional[Transaction]:
    return _details(db).filter(Transaction.id == transaction_id).first()


def find_transaction_by_number(db: Session, number: str) -> Optional[Transaction]:
    """Penjualan dengan nomor struk ini: 8 huruf pertama id, dicari lewat rentang id."""
    first, last = UUID(number + "0" * 24), UUID(number + "f" * 24)
    return (
        _details(db).filter(Transaction.id.between(first, last)).order_by(Transaction.created_at.desc()).first()
    )


def find_transaction_by_receipt_code(db: Session, code: str) -> Optional[Transaction]:
    """Hanya yang tampil di struk digital: tanpa refund dan riwayat antrian, karena halamannya terbuka untuk umum."""
    return (
        db.query(Transaction)
        .options(
            selectinload(Transaction.items).joinedload(TransactionItem.product),
            joinedload(Transaction.cashier),
            joinedload(Transaction.branch),
            joinedload(Transaction.queue),
        )
        .filter(Transaction.receipt_code == code)
        .first()
    )


# --- Refund ---


def lock_transaction_detail(db: Session, transaction_id: UUID) -> Transaction:
    """Transaksi yang dikunci sampai commit, dibaca ulang supaya refund yang baru tercatat ikut terhitung."""
    db.query(Transaction.id).filter(Transaction.id == transaction_id).with_for_update().one()
    return _details(db).filter(Transaction.id == transaction_id).populate_existing().one()


def get_refund_by_client_id(db: Session, client_refund_id: str) -> Optional[Refund]:
    return db.query(Refund).filter(Refund.client_refund_id == client_refund_id).first()


def add_refund(db: Session, lines: Iterable, **values) -> Refund:
    """Simpan refund dan barisnya di sesi ini. Pemanggil yang commit."""
    refund = Refund(**values)
    db.add(refund)
    db.flush()
    db.add_all(
        RefundItem(
            refund_id=refund.id,
            transaction_item_id=line.item.id,
            quantity=line.quantity,
            amount=line.amount,
            damaged=line.damaged,
        )
        for line in lines
    )
    return refund


def get_store_nbr_by_branch_id(db: Session, branch_id: UUID) -> Optional[int]:
    """`store_nbr` cabang untuk `branch_id` (`branches.id`, atau `stores.id` lama); None bila tidak dikenal."""
    store_nbr = db.query(Branch.store_nbr).filter(Branch.id == branch_id).scalar()
    if store_nbr is None:
        store_nbr = db.query(Store.store_nbr).filter(Store.id == branch_id).scalar()
    return store_nbr


def get_transaction_by_client_id(db: Session, client_txn_id: str):
    """Ambil transaksi berdasarkan client_txn_id untuk cek idempotency."""
    return db.query(Transaction).filter(Transaction.client_txn_id == client_txn_id).first()


def summarize_transactions(
    db: Session,
    date_from: date,
    date_to: date,
    group_by: str = "day",
    store_nbr: Optional[int] = None,
) -> dict:
    """Omzet (setelah refund) dalam range, per periode dan per metode bayar."""
    def in_range(rows) -> list:
        scope = [rows.c.date >= date_from, rows.c.date <= date_to]
        return scope if store_nbr is None else [*scope, rows.c.store_nbr == store_nbr]

    rows = (
        db.query(
            revenue.c.date,
            revenue.c.payment_method,
            func.sum(revenue.c.amount).label("revenue"),
            func.sum(revenue.c.sales).label("transactions"),
        )
        .filter(*in_range(revenue))
        .group_by(revenue.c.date, revenue.c.payment_method)
        .order_by(revenue.c.date, revenue.c.payment_method)
        .all()
    )
    series: dict[str, dict] = {}
    payment_methods: dict[str, dict] = {}
    for row in rows:
        bucket = _summary_bucket(row.date, group_by)
        series_item = series.setdefault(bucket, {"date": bucket, "revenue": 0.0, "transactions": 0})
        series_item["revenue"] += row.revenue
        series_item["transactions"] += row.transactions

        payment_item = payment_methods.setdefault(
            row.payment_method, {"method": row.payment_method, "count": 0, "total": 0.0}
        )
        payment_item["count"] += row.transactions
        payment_item["total"] += row.revenue

    return {
        "total_revenue": round(sum(row.revenue for row in rows), 2),
        "total_transactions": sum(row.transactions for row in rows),
        "total_items": db.query(func.sum(item_revenue.c.quantity)).filter(*in_range(item_revenue)).scalar() or 0,
        "payment_methods": list(payment_methods.values()),
        "series": list(series.values()),
    }


def _summary_bucket(value: date, group_by: str) -> str:
    if group_by == "month":
        return value.strftime("%Y-%m")
    if group_by == "week":
        iso_year, iso_week, _ = value.isocalendar()
        return f"{iso_year}-W{iso_week:02d}"
    return value.isoformat()


def add_audit_event(db: Session, store_nbr: Optional[int], event_type: str, event_data: dict) -> None:
    """Catat audit event di sesi ini. Pemanggil yang commit."""
    db.add(AuditEvent(store_nbr=store_nbr, event_type=event_type, event_data=event_data))


def add_discount_approval(db: Session, **values) -> DiscountApproval:
    """Simpan persetujuan diskon di sesi ini (flush, supaya id-nya ada). Pemanggil yang commit."""
    approval = DiscountApproval(**values)
    db.add(approval)
    db.flush()
    return approval


def _usable_approvals(db: Session, now: datetime):
    return db.query(DiscountApproval).filter(
        DiscountApproval.used_at.is_(None), DiscountApproval.expires_at > now
    )


def get_usable_approval(
    db: Session, *, code_hash: str, cashier_id: UUID, store_nbr: int, now: datetime
) -> Optional[DiscountApproval]:
    """Persetujuan yang belum dipakai dan belum kedaluwarsa milik kasir dan cabang ini, atau None."""
    return (
        _usable_approvals(db, now)
        .filter(
            DiscountApproval.code_hash == code_hash,
            DiscountApproval.cashier_id == cashier_id,
            DiscountApproval.store_nbr == store_nbr,
        )
        .first()
    )


def claim_approval(db: Session, approval_id: UUID, now: datetime) -> bool:
    """
    Tandai terpakai dalam satu UPDATE bersyarat, jadi dua penjualan serentak dengan kode
    yang sama tidak mungkin sama-sama berhasil. False kalau sudah didahului.
    """
    claimed = (
        _usable_approvals(db, now)
        .filter(DiscountApproval.id == approval_id)
        .update({"used_at": now}, synchronize_session=False)
    )
    return claimed > 0


def create_transaction(
    db: Session,
    transaction_data,
    sale: PricedSale,
    transaction_id: Optional[UUID] = None,
    discount_approved_by: Optional[UUID] = None,
    discount_approval_id: Optional[UUID] = None,
    queue: Optional[queue_service.QueuePlan] = None,
):
    """
    Menyimpan transaksi + items + audit event secara atomic. Harga, diskon, dan total
    (`sale`) sudah ditetapkan service layer dari database. `discount_approval_id` adalah
    persetujuan yang sudah ditandai terpakai di sesi yang sama; di sini dihubungkan ke
    transaksinya. `queue` adalah antrian yang dibuka bersama penjualan ini.
    """
    try:
        db_transaction = Transaction(
            id=transaction_id or uuid4(),
            store_nbr=transaction_data.store_nbr,
            date=transaction_data.date,
            time=transaction_data.time,
            promo_amount=sale.promo_amount,
            discount_pct=sale.discount_pct,
            discount_amount=sale.discount_amount,
            total_amount=sale.total_amount,
            discount_approved_by=discount_approved_by,
            payment_method=transaction_data.payment_method,
            cash_received=transaction_data.cash_received,
            cashier_id=getattr(transaction_data, "cashier_id", None),
            cash_session_id=getattr(transaction_data, "cash_session_id", None),
            client_txn_id=getattr(transaction_data, "client_txn_id", None),
            receipt_code=secrets.token_urlsafe(16),
        )
        db.add(db_transaction)
        db.flush()
        
        db_items = [
            TransactionItem(
                transaction_id=db_transaction.id,
                product_id=line.product_id,
                quantity=line.quantity,
                unit_price_at_time=line.unit_price_at_time,
                promo_id=line.promo_id,
                promo_amount=line.promo_amount,
                discount_pct=line.discount_pct,
                discount_amount=line.discount_amount,
                transaction_discount_amount=line.transaction_discount_amount,
                subtotal=line.subtotal,
                unit_cost_at_time=line.unit_cost,
            )
            for line in sale.lines
        ]
        db.add_all(db_items)
        if queue is not None:
            db.flush()
            queue_service.open_order(db, db_transaction, db_items, queue)

        if discount_approval_id is not None:
            db.query(DiscountApproval).filter(DiscountApproval.id == discount_approval_id).update(
                {"transaction_id": db_transaction.id}, synchronize_session=False
            )

        add_audit_event(db, transaction_data.store_nbr, "TRANSACTION_CREATED", {
            "store_nbr": transaction_data.store_nbr,
            "total_amount": sale.total_amount,
            "promo_amount": sale.promo_amount,
            "discount_amount": sale.discount_amount,
            "discount_approved_by": str(discount_approved_by) if discount_approved_by else None,
            "items_count": len(sale.lines),
            "payment_method": transaction_data.payment_method,
            "client_txn_id": getattr(transaction_data, "client_txn_id", None),
        })

        db.commit()
        db.refresh(db_transaction)
        return db_transaction

    except Exception as e:
        db.rollback()
        raise e
