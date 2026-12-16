"""
Sales Service — Business Logic Layer.
Semua logika bisnis transaksi hidup di sini.
Bisa di-test tanpa menyalakan server.
"""
from dataclasses import dataclass
from sqlalchemy.orm import Session
from sqlalchemy import func
from datetime import date, datetime, timezone
from typing import Iterable, Optional
from uuid import UUID

from domains.sales.models import Transaction
from domains.sales import repository as sales_repo
from domains.sales.exceptions import (
    CheckoutError,
    InsufficientStockError,
    ProductUnavailableError,
    StockVersionConflictError,
)
from domains.sales.schemas import (
    TransactionCreate,
    TransactionBatchCreate,
    TransactionItemCreate,
    TransactionSummaryResponse,
)


from domains.inventory import repository as inv_repo
from domains.dataset.models import Store


@dataclass(frozen=True)
class PricedItem:
    """Item keranjang dengan harga satuan dari tabel `products` (bukan dari client)."""

    product_id: UUID
    quantity: int
    unit_price: float


def price_items(db: Session, items: Iterable[TransactionItemCreate]) -> list[PricedItem]:
    """
    Tetapkan harga tiap item dari database. `unit_price_at_time` kiriman client
    diabaikan, jadi harga tidak bisa dimanipulasi dari kasir.
    """
    items = list(items)
    products = inv_repo.get_active_products_by_ids(db, [item.product_id for item in items])
    priced = []
    for item in items:
        product = products.get(item.product_id)
        if product is None:
            raise ProductUnavailableError(
                f"Product {item.product_id} is not available for sale.",
                product_id=str(item.product_id),
            )
        priced.append(PricedItem(product_id=item.product_id, quantity=item.quantity, unit_price=product.pos_price))
    return priced


def calculate_total_amount(items: Iterable[PricedItem]) -> float:
    """Hitung total di sisi server dari harga database."""
    return sum(item.quantity * item.unit_price for item in items)


def deduct_item_stock(db: Session, item: TransactionItemCreate, store_nbr: Optional[int]) -> None:
    """
    Kurangi stok satu item. Kalau gagal, bedakan stok tidak cukup dari
    version conflict supaya UI bisa menampilkan pesan yang tepat.
    """
    product_id = str(item.product_id)
    if inv_repo.deduct_stock_atomic(db, product_id, store_nbr, item.quantity, item.version_at_transaction):
        return

    snapshot = inv_repo.get_stock_snapshot(db, product_id, store_nbr)
    available = snapshot.current_stock if snapshot else 0
    if available < item.quantity:
        raise InsufficientStockError(
            f"Insufficient stock for product {product_id}: available {available}, requested {item.quantity}.",
            product_id=product_id,
            available=available,
            requested=item.quantity,
        )
    raise StockVersionConflictError(
        f"Stock version conflict for product {product_id}. Another transaction updated this stock.",
        product_id=product_id,
    )


def create_single_transaction(db: Session, transaction_data: TransactionCreate):
    """
    [HARDENED] Buat satu transaksi baru dengan atomic stock deduction.
    Menggunakan Optimistic Locking untuk menangani Race Condition, harga dari
    database, dan rollback eksplisit kalau ada item yang gagal.
    """
    # 1. Resolve branch_id if only store_nbr is provided
    branch_id = transaction_data.branch_id
    if not branch_id and transaction_data.store_nbr:
        store = db.query(Store).filter(Store.store_nbr == transaction_data.store_nbr).first()
        if not store:
            raise ValueError(f"Store number {transaction_data.store_nbr} not found.")
        branch_id = store.id

    # 2. Idempotency check 
    if transaction_data.client_txn_id:
        existing = sales_repo.get_transaction_by_client_id(db, transaction_data.client_txn_id)
        if existing:
            return existing

    # 3. ATOMIC PROCESS: stock deduction + transaction creation share one session.
    # Repository commit persists both operations together. Kalau satu item gagal,
    # rollback membatalkan pengurangan stok item sebelumnya di transaksi ini.
    try:
        priced_items = price_items(db, transaction_data.items)

        for item in transaction_data.items:
            deduct_item_stock(db, item, transaction_data.store_nbr)

        total = calculate_total_amount(priced_items)
        transaction_data.branch_id = branch_id

        return sales_repo.create_transaction(db, transaction_data, total, priced_items)
    except Exception:
        db.rollback()
        raise


def sync_offline_transactions(db: Session, batch: TransactionBatchCreate) -> dict:
    """
    Proses batch transaksi dari kasir yang sempat offline.
    Mengembalikan laporan sukses/gagal/duplicate per transaksi.
    Idempotent via client_txn_id — retry aman tanpa duplikat.
    """
    results = {"synced": 0, "failed": 0, "duplicate": 0, "details": []}
    
    for tx in batch.transactions:
        try:
            # Cek idempotency dulu sebelum create
            if tx.client_txn_id:
                existing = sales_repo.get_transaction_by_client_id(db, tx.client_txn_id)
                if existing:
                    results["duplicate"] += 1
                    results["details"].append({
                        "status": "duplicate",
                        "client_txn_id": tx.client_txn_id,
                        "id": str(existing.id),
                    })
                    continue
            
            saved = create_single_transaction(db, tx)
            results["synced"] += 1
            results["details"].append({
                "status": "success",
                "client_txn_id": tx.client_txn_id,
                "id": str(saved.id),
            })
        except Exception as e:
            # Error DB di luar blok try create_single_transaction (cek idempotency,
            # lookup toko) membuat transaksi Postgres "aborted"; rollback supaya
            # transaksi offline berikutnya di batch tetap bisa diproses.
            db.rollback()
            results["failed"] += 1
            results["details"].append({
                "status": "failed",
                "client_txn_id": getattr(tx, "client_txn_id", None),
                "error": str(e),
                "error_code": e.code if isinstance(e, CheckoutError) else None,
            })
            
    return results


def get_today_summary(
    db: Session,
    branch_id: Optional[UUID] = None,
    store_nbr: Optional[int] = None,
) -> dict:
    """
    Hitung omzet hari ini menggunakan agregasi langsung tingkat DB.
    Memanfaatkan Index filter date untuk efisiensi query.
    `branch_id` di response: filter cabang ("GLOBAL" = tanpa filter cabang);
    `store_nbr`: filter toko (None = semua toko).
    """
    today_date = datetime.now(timezone.utc).date()
    
    query = db.query(
        func.count(Transaction.id).label("total_transactions"),
        func.sum(Transaction.total_amount).label("total_revenue")
    ).select_from(Transaction).filter(Transaction.date == today_date)
    
    if branch_id:
        query = query.filter(Transaction.branch_id == branch_id)
    if store_nbr is not None:
        query = query.join(Store, Transaction.branch_id == Store.id).filter(Store.store_nbr == store_nbr)

    result = query.first()
    
    return {
        "date": today_date,
        "branch_id": branch_id or "GLOBAL",
        "store_nbr": store_nbr,
        "total_transactions": result.total_transactions or 0,
        "total_revenue": result.total_revenue or 0.0
    }


def get_transaction_summary(
    db: Session,
    date_from: date,
    date_to: date,
    group_by: str = "day",
    store_nbr: Optional[int] = None,
) -> TransactionSummaryResponse:
    """Ringkasan transaksi untuk reporting dashboard dan tab penjualan."""
    if date_from > date_to:
        raise ValueError("date_from must be before or equal to date_to")

    normalized_group = group_by if group_by in {"day", "week", "month"} else "day"
    data = sales_repo.summarize_transactions(
        db,
        date_from=date_from,
        date_to=date_to,
        group_by=normalized_group,
        store_nbr=store_nbr,
    )
    return TransactionSummaryResponse(**data)
