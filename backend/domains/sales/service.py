"""
Sales Service — Business Logic Layer.
Semua logika bisnis transaksi hidup di sini.
Bisa di-test tanpa menyalakan server.
"""
from dataclasses import dataclass
from sqlalchemy.orm import Session
from sqlalchemy import func
from datetime import date, datetime
from typing import Iterable, Optional
from uuid import UUID

from core import clock
from core.clock import now_wib
from domains.sales.models import Transaction
from domains.sales import repository as sales_repo
from domains.identity.constants import ADMIN_OWNER_ROLES
from domains.sales.exceptions import (
    BranchInactiveError,
    BranchMismatchError,
    CheckoutError,
    ClientTxnIdReusedError,
    InsufficientStockError,
    ProductUnavailableError,
    StockVersionConflictError,
    StoreAccessDeniedError,
)
from domains.sales.schemas import (
    TransactionCreate,
    TransactionBatchCreate,
    TransactionItemCreate,
    TransactionSummaryResponse,
)


from domains.branches import repository as branch_repo
from domains.inventory import repository as inv_repo
from domains.dataset.models import Store


@dataclass(frozen=True)
class CheckoutActor:
    """Pengguna yang login dan mencatat transaksi: `user_id` dari tabel users, `role` dan `store_nbr` dari JWT."""

    user_id: UUID
    role: Optional[str]
    store_nbr: Optional[int]


def authorize_checkout(transaction_data: TransactionCreate, actor: CheckoutActor) -> TransactionCreate:
    """
    Terapkan identitas pengguna yang login ke transaksi (salinan, bukan mutasi):

    - `cashier_id` selalu pengguna yang login; nilai kiriman client diabaikan.
    - Selain admin/owner hanya boleh mencatat untuk tokonya sendiri, sama seperti
      `require_store_access`. `store_nbr` yang kosong diisi toko pengguna.
    """
    store_nbr = transaction_data.store_nbr
    if actor.role not in ADMIN_OWNER_ROLES:
        if store_nbr is None:
            store_nbr = actor.store_nbr
        if actor.store_nbr is None or store_nbr != actor.store_nbr:
            raise StoreAccessDeniedError(
                "Akses Ditolak. Anda hanya bisa mencatat transaksi untuk cabang (store) Anda sendiri."
            )
    return transaction_data.model_copy(update={"cashier_id": actor.user_id, "store_nbr": store_nbr})


def resolve_branch(db: Session, transaction_data: TransactionCreate) -> TransactionCreate:
    """
    Tetapkan cabang transaksi dari tabel `branches` (salinan, bukan mutasi).

    - `store_nbr` adalah kunci cabang. Kalau kosong (admin), diambil dari `branch_id`,
      yang boleh berupa `branches.id` atau `stores.id` lama.
    - `branch_id` kiriman client harus milik cabang itu, supaya omzet tidak bisa
      dibukukan ke cabang lain.
    - Kolom lama `transactions.branch_id` diisi `stores.id` kalau baris `stores`-nya
      ada (kompatibilitas sampai PR 2d), selain itu NULL.
    """
    store_nbr = transaction_data.store_nbr
    branch_id = transaction_data.branch_id
    if store_nbr is None:
        if branch_id is None:
            raise ValueError("store_nbr is required.")
        store_nbr = sales_repo.get_store_nbr_by_branch_id(db, branch_id)
        if store_nbr is None:
            raise ValueError(f"Branch {branch_id} not found.")

    branch = branch_repo.get_branch_by_store_nbr(db, store_nbr)
    if branch is None:
        raise ValueError(f"Store number {store_nbr} not found.")
    if not branch.is_active:
        raise BranchInactiveError(f"Branch {store_nbr} is inactive.", store_nbr=store_nbr)
    legacy_store_id = db.query(Store.id).filter(Store.store_nbr == store_nbr).scalar()
    if branch_id is not None and branch_id not in {branch.id, legacy_store_id}:
        raise BranchMismatchError(f"branch_id {branch_id} is not the branch of store {store_nbr}.")
    return transaction_data.model_copy(update={"store_nbr": store_nbr, "branch_id": legacy_store_id})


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


def _sale_lines(items: Iterable) -> dict[str, int]:
    """Jumlah per produk; baris yang sama dipecah atau digabung dianggap sama."""
    lines: dict[str, int] = {}
    for item in items:
        key = str(item.product_id)
        lines[key] = lines.get(key, 0) + item.quantity
    return lines


def is_same_sale(stored: Transaction, transaction_data: TransactionCreate) -> bool:
    """
    Kiriman ulang dianggap penjualan yang sama kalau cabang, metode bayar, dan
    jumlah per produk sama. Harga dan versi stok tidak dibandingkan: harga
    selalu dari server, dan versi stok berubah setelah penjualan pertama.
    """
    return (
        stored.store_nbr == transaction_data.store_nbr
        and stored.payment_method == transaction_data.payment_method
        and _sale_lines(stored.items) == _sale_lines(transaction_data.items)
    )


def find_recorded_sale(db: Session, transaction_data: TransactionCreate) -> Optional[Transaction]:
    """
    Idempotency: transaksi yang sudah tercatat dengan `client_txn_id` ini, atau
    None. Kalau id yang sama dipakai untuk penjualan lain, tolak dengan 409
    supaya kasir tidak menerima penjualan lama sebagai penjualan barunya.
    Id dan total penjualan lama hanya dikirim kalau cabangnya sama.
    """
    if not transaction_data.client_txn_id:
        return None
    existing = sales_repo.get_transaction_by_client_id(db, transaction_data.client_txn_id)
    if existing is None or is_same_sale(existing, transaction_data):
        return existing
    detail: dict = {"client_txn_id": transaction_data.client_txn_id}
    if existing.store_nbr == transaction_data.store_nbr:
        detail.update(transaction_id=str(existing.id), total_amount=existing.total_amount)
    raise ClientTxnIdReusedError(
        "client_txn_id is already recorded for a different sale; this sale was not recorded.",
        **detail,
    )


def stamp_time(transaction_data: TransactionCreate, now: datetime) -> TransactionCreate:
    """Salinan transaksi dengan tanggal dan jam dari `now` (WIB, tanpa mikrodetik)."""
    return transaction_data.model_copy(update={"date": now.date(), "time": now.time().replace(microsecond=0)})


def create_single_transaction(db: Session, transaction_data: TransactionCreate, actor: CheckoutActor):
    """
    [HARDENED] Buat satu transaksi baru atas nama `actor` dengan atomic stock deduction.
    Menggunakan Optimistic Locking untuk menangani Race Condition, harga dari
    database, dan rollback eksplisit kalau ada item yang gagal.
    """
    # Checkout biasa: jam ditentukan server, bukan jam perangkat kasir.
    transaction_data = stamp_time(transaction_data, now_wib())
    return _create_authorized_transaction(db, authorize_checkout(transaction_data, actor))


def _create_authorized_transaction(db: Session, transaction_data: TransactionCreate):
    """Buat transaksi yang sudah melewati `authorize_checkout`."""
    # 1. Cabang transaksi dari tabel branches; tolak branch_id milik toko lain
    transaction_data = resolve_branch(db, transaction_data)

    # 2. Idempotency check: kiriman ulang penjualan yang sama mengembalikan
    #    transaksi lama; id yang sama untuk penjualan lain ditolak (409).
    existing = find_recorded_sale(db, transaction_data)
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

        return sales_repo.create_transaction(db, transaction_data, total, priced_items)
    except Exception:
        db.rollback()
        raise


def sync_offline_transactions(db: Session, batch: TransactionBatchCreate, actor: CheckoutActor) -> dict:
    """
    Proses batch transaksi dari kasir yang sempat offline, atas nama `actor`.
    Mengembalikan laporan sukses/gagal/duplicate per transaksi; transaksi untuk
    toko yang tidak boleh diakses `actor` gagal sendiri tanpa menghentikan batch.
    Idempotent via client_txn_id — retry aman tanpa duplikat.
    """
    results = {"synced": 0, "failed": 0, "duplicate": 0, "details": []}
    
    for tx in batch.transactions:
        try:
            # Otorisasi dulu supaya cek duplikat tidak membuka id transaksi toko lain.
            tx = authorize_checkout(tx, actor)
            # Penjualan offline memakai jam perangkat; server mengisi hanya kalau kosong.
            if tx.date is None or tx.time is None:
                tx = stamp_time(tx, now_wib())
            # Cek idempotency dulu sebelum create. Cabang dipastikan dulu supaya
            # perbandingan dengan penjualan tersimpan memakai store_nbr yang sama.
            existing = find_recorded_sale(db, resolve_branch(db, tx)) if tx.client_txn_id else None
            if existing:
                results["duplicate"] += 1
                results["details"].append({
                    "status": "duplicate",
                    "client_txn_id": tx.client_txn_id,
                    "id": str(existing.id),
                })
                continue
            
            saved = _create_authorized_transaction(db, tx)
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
    today_date = clock.today_wib()
    
    query = db.query(
        func.count(Transaction.id).label("total_transactions"),
        func.sum(Transaction.total_amount).label("total_revenue")
    ).select_from(Transaction).filter(Transaction.date == today_date)
    
    if branch_id:
        # branches.id atau stores.id lama; tidak dikenal -> tidak ada transaksi (bukan global)
        query = query.filter(Transaction.store_nbr == sales_repo.get_store_nbr_by_branch_id(db, branch_id))
    if store_nbr is not None:
        query = query.filter(Transaction.store_nbr == store_nbr)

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
