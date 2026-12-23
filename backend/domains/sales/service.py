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
from uuid import UUID, uuid4

from core import clock
from core.clock import WIB, now_wib
from domains.sales.models import Transaction
from domains.sales import discounts
from domains.sales import repository as sales_repo
from domains.sales.ledger import revenue
from domains.sales.pricing import PricedItem, best_promo, price_sale, tier_price
from domains.identity.constants import ADMIN_OWNER_ROLES
from domains.identity.models import User
from domains.sales.exceptions import (
    BranchInactiveError,
    BranchMismatchError,
    CashReceivedTooHighError,
    CheckoutError,
    ClientTxnIdReusedError,
    DiscountApprovalInvalidError,
    DiscountEmptyError,
    DiscountOfflineError,
    InsufficientStockError,
    PaymentMethodUnknownError,
    ProductUnavailableError,
    PromoChangedError,
    ShiftBranchMismatchError,
    ShiftRequiredError,
    StockVersionConflictError,
    StoreAccessDeniedError,
)
from domains.sales.schemas import (
    MAX_CHANGE,
    PAYMENT_CASH,
    PAYMENT_METHODS,
    DiscountApprovalRequest,
    DiscountedItem,
    TransactionCreate,
    TransactionBatchCreate,
    TransactionItemCreate,
    TransactionSummaryResponse,
)


from domains.branches import repository as branch_repo
from domains.finance import repository as finance_repo
from domains.finance.service import note_money_moved
from domains.inventory import repository as inv_repo
from domains.promos import service as promos_service
from domains.queue import service as queue_service
from domains.services import repository as services_repo
from domains.dataset.models import Store


@dataclass(frozen=True)
class CheckoutActor:
    """
    Pengguna yang login dan mencatat transaksi: `user_id` dari tabel users, `role` dan
    `store_nbr` dari JWT. `user` (baris tabel users) menentukan boleh tidaknya memberi
    diskon; tanpa `user`, diskon selalu butuh persetujuan.
    """

    user_id: UUID
    role: Optional[str]
    store_nbr: Optional[int]
    user: Optional[User] = None


def authorize_store(store_nbr: Optional[int], actor: CheckoutActor) -> Optional[int]:
    """
    Cabang penjualan untuk `actor`. Selain admin/owner hanya boleh tokonya sendiri, sama
    seperti `require_store_access`; `store_nbr` yang kosong diisi toko pengguna.
    """
    if actor.role in ADMIN_OWNER_ROLES:
        return store_nbr
    if store_nbr is None:
        store_nbr = actor.store_nbr
    if actor.store_nbr is None or store_nbr != actor.store_nbr:
        raise StoreAccessDeniedError(
            "Akses Ditolak. Anda hanya bisa mencatat transaksi untuk cabang (store) Anda sendiri."
        )
    return store_nbr


def authorize_checkout(transaction_data: TransactionCreate, actor: CheckoutActor) -> TransactionCreate:
    """
    Terapkan identitas pengguna yang login ke transaksi (salinan, bukan mutasi):

    - `cashier_id` selalu pengguna yang login; nilai kiriman client diabaikan.
    - Cabangnya dibatasi `authorize_store`.
    """
    store_nbr = authorize_store(transaction_data.store_nbr, actor)
    return transaction_data.model_copy(update={"cashier_id": actor.user_id, "store_nbr": store_nbr})


def settle_payment(transaction_data: TransactionCreate) -> TransactionCreate:
    """Metode bayar dalam penulisan yang disimpan (SPEC 4.2); uang diterima hanya untuk Tunai."""
    method = transaction_data.payment_method.strip().upper()
    if method not in PAYMENT_METHODS:
        raise PaymentMethodUnknownError("Payment method must be CASH or QRIS.")
    return transaction_data.model_copy(update={
        "payment_method": method,
        "cash_received": transaction_data.cash_received if method == PAYMENT_CASH else None,
    })


def check_cash_received(cash_received: Optional[float], total_amount: float) -> None:
    """
    Uang diterima yang kurang dari total tetap dicatat: harga bisa naik saat kasir membayar,
    dan uangnya sudah berpindah.
    """
    if cash_received is not None and cash_received > total_amount + MAX_CHANGE:
        raise CashReceivedTooHighError(
            "Cash received is far above the total.", cash_received=cash_received, total_amount=total_amount
        )


def require_open_branch(db: Session, store_nbr: int):
    """Cabang `store_nbr` yang ada dan aktif, dari tabel `branches`."""
    branch = branch_repo.get_branch_by_store_nbr(db, store_nbr)
    if branch is None:
        raise ValueError(f"Store number {store_nbr} not found.")
    if not branch.is_active:
        raise BranchInactiveError(f"Branch {store_nbr} is inactive.", store_nbr=store_nbr)
    return branch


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

    branch = require_open_branch(db, store_nbr)
    legacy_store_id = db.query(Store.id).filter(Store.store_nbr == store_nbr).scalar()
    if branch_id is not None and branch_id not in {branch.id, legacy_store_id}:
        raise BranchMismatchError(f"branch_id {branch_id} is not the branch of store {store_nbr}.")
    return transaction_data.model_copy(update={"store_nbr": store_nbr, "branch_id": legacy_store_id})


def price_items(
    db: Session, items: Iterable[DiscountedItem], store_nbr: int, at: Optional[datetime] = None
) -> list[PricedItem]:
    """
    Tetapkan harga tiap item dari database. `unit_price_at_time` kiriman client
    diabaikan, jadi harga tidak bisa dimanipulasi dari kasir. Harga layanan ikut
    jumlahnya, dan layanan yang mati di cabang ini tidak bisa dijual (SPEC 4.8). Promo
    diambil dari yang berjalan di cabang ini pada `at` (jam penjualan, default sekarang).
    """
    items = list(items)
    products = inv_repo.get_active_products_by_ids(db, [item.product_id for item in items])
    service_ids = [product_id for product_id, product in products.items() if product.is_service]
    tiers = services_repo.list_tiers(db, service_ids) if service_ids else {}
    off_branches = services_repo.list_off_branches(db, service_ids) if service_ids else {}
    promos = promos_service.running_rules(db, store_nbr, at or now_wib())
    priced = []
    for item in items:
        product = products.get(item.product_id)
        if product is None or store_nbr in off_branches.get(item.product_id, ()):
            raise ProductUnavailableError(
                f"Product {item.product_id} is not available for sale.",
                product_id=str(item.product_id),
            )
        unit_price = tier_price(
            product.pos_price,
            ((tier.min_quantity, tier.price) for tier in tiers.get(item.product_id, ())),
            item.quantity,
        )
        promo_id, promo_unit = best_promo(promos, product.id, product.category, unit_price)
        priced.append(
            PricedItem(
                product_id=item.product_id,
                quantity=item.quantity,
                unit_price=unit_price,
                discount_pct=item.discount_pct,
                unit_cost=product.cost_price or None,
                is_service=product.is_service,
                work_minutes=product.work_minutes,
                promo_id=promo_id,
                promo_unit=promo_unit,
            )
        )
    return priced


def deduct_item_stock(
    db: Session,
    item: TransactionItemCreate,
    store_nbr: Optional[int],
    *,
    transaction_id: UUID,
    cashier_id: UUID,
) -> None:
    """
    Kurangi stok satu item dan tulis catatannya di `stock_movements` (SPEC 4.6).
    Kalau gagal, bedakan stok tidak cukup dari version conflict supaya UI bisa
    menampilkan pesan yang tepat.
    """
    product_id = str(item.product_id)
    if inv_repo.deduct_stock_atomic(db, product_id, store_nbr, item.quantity, item.version_at_transaction):
        # Barisnya masih dikunci UPDATE tadi, jadi sisa stok ini pasti milik penjualan ini.
        left = inv_repo.get_stock_snapshot(db, product_id, store_nbr)
        inv_repo.create_movement(
            db,
            inventory_id=left.id,
            movement_type="OUT",
            quantity=-item.quantity,
            stock_after=left.current_stock,
            reason="Penjualan kasir",
            source="cashier",
            reference_id=transaction_id,
            performed_by=cashier_id,
        )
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


def is_same_sale(stored: Transaction, transaction_data: TransactionCreate) -> bool:
    """
    Kiriman ulang dianggap penjualan yang sama kalau cabang, metode bayar, serta
    jumlah dan persen diskon per produk sama. Harga dan versi stok tidak dibandingkan:
    harga selalu dari server, dan versi stok berubah setelah penjualan pertama.
    """
    return (
        stored.store_nbr == transaction_data.store_nbr
        and stored.payment_method == transaction_data.payment_method
        and discounts.cart_snapshot(stored) == discounts.cart_snapshot(transaction_data)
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


def claim_open_shift(db: Session, store_nbr: int, cashier_id: UUID):
    """
    Shift terbuka milik yang login di cabang ini (SPEC 4.3), dikunci sampai penjualannya
    tersimpan supaya shift tidak bisa ditutup di tengah penjualan.
    """
    shift = finance_repo.lock_open_session_by_cashier(db, cashier_id)
    if shift is None:
        raise ShiftRequiredError("Open a shift before selling.")
    if shift.store_nbr != store_nbr:
        raise ShiftBranchMismatchError(
            f"The open shift belongs to branch {shift.store_nbr}.", store_nbr=shift.store_nbr
        )
    return shift


def create_single_transaction(db: Session, transaction_data: TransactionCreate, actor: CheckoutActor):
    """
    [HARDENED] Buat satu transaksi baru atas nama `actor` dengan atomic stock deduction.
    Menggunakan Optimistic Locking untuk menangani Race Condition, harga dari
    database, dan rollback eksplisit kalau ada item yang gagal.
    """
    # Checkout biasa: jam ditentukan server, bukan jam perangkat kasir.
    transaction_data = settle_payment(stamp_time(transaction_data, now_wib()))
    return _create_authorized_transaction(db, authorize_checkout(transaction_data, actor), actor)


def _create_authorized_transaction(db: Session, transaction_data: TransactionCreate, actor: CheckoutActor):
    """Buat transaksi yang sudah melewati `authorize_checkout` dan `settle_payment`."""
    # 1. Cabang transaksi dari tabel branches; tolak branch_id milik toko lain
    transaction_data = resolve_branch(db, transaction_data)

    # 2. Idempotency check: kiriman ulang penjualan yang sama mengembalikan
    #    transaksi lama; id yang sama untuk penjualan lain ditolak (409).
    existing = find_recorded_sale(db, transaction_data)
    if existing:
        return existing

    # 3. ATOMIC PROCESS: shift, persetujuan diskon, stok, dan transaksi memakai satu session.
    # Repository commit persists all of them together. Kalau satu item gagal, rollback
    # membatalkan pengurangan stok item sebelumnya, dan kode persetujuan bisa dipakai lagi.
    try:
        shift = claim_open_shift(db, transaction_data.store_nbr, actor.user_id)
        # Kiriman kembar menunggu kunci shift tadi; yang pertama mungkin sudah tercatat.
        existing = find_recorded_sale(db, transaction_data)
        if existing:
            db.rollback()
            return existing
        transaction_data = transaction_data.model_copy(update={"cash_session_id": shift.id})
        note_money_moved(shift)

        sold_at = datetime.combine(transaction_data.date, transaction_data.time, WIB)
        priced = price_items(db, transaction_data.items, transaction_data.store_nbr, sold_at)
        sale = price_sale(priced, transaction_data.discount_pct)
        if transaction_data.promo_amount is not None and transaction_data.promo_amount != sale.promo_amount:
            raise PromoChangedError("A promo changed since the cart was priced.", promo_amount=sale.promo_amount)
        check_cash_received(transaction_data.cash_received, sale.total_amount)
        grant = discounts.authorize_discount(db, transaction_data, sale, actor.user)

        # Dibuat di sini supaya catatan stok bisa menunjuk ke transaksinya.
        transaction_id = uuid4()
        service_ids = {item.product_id for item in priced if item.is_service}
        work_minutes = {item.product_id: item.work_minutes for item in priced}
        queue = queue_service.plan(
            transaction_data.queue,
            {item.product_id: work_minutes[item.product_id] for item in transaction_data.items if item.queued},
            service_ids,
            sold_at,
        )
        goods = [item for item in transaction_data.items if item.product_id not in service_ids]
        # Urutan kunci stoknya sama dengan refund dan opname, supaya tidak saling menunggu.
        for item in sorted(goods, key=lambda item: str(item.product_id)):
            deduct_item_stock(
                db, item, transaction_data.store_nbr, transaction_id=transaction_id, cashier_id=actor.user_id
            )

        return sales_repo.create_transaction(
            db,
            transaction_data,
            sale,
            transaction_id=transaction_id,
            discount_approved_by=grant.approved_by if grant else None,
            discount_approval_id=grant.approval_id if grant else None,
            queue=queue,
        )
    except (DiscountApprovalInvalidError, StockVersionConflictError, InsufficientStockError):
        db.rollback()
        # Kiriman ulang yang tiba saat kiriman pertama masih diproses: kode dan stoknya sudah
        # dipakai oleh penjualan ini sendiri. Jawab dengan penjualan yang tercatat; kalau
        # dijawab gagal, kasir akan mencatat penjualan kedua.
        existing = find_recorded_sale(db, transaction_data)
        if existing:
            return existing
        raise
    except Exception:
        db.rollback()
        raise


def request_discount_approval(
    db: Session,
    request: DiscountApprovalRequest,
    actor: CheckoutActor,
    *,
    ip_address: Optional[str],
    user_agent: Optional[str],
) -> dict:
    """
    Atasan menyetujui diskon untuk keranjang `actor` (SPEC 4.1). Isi keranjang dan
    cabangnya diperiksa sebelum PIN, jadi keranjang yang salah tidak memakan jatah
    percobaan PIN. Mengembalikan kode sekali pakai dan angka yang akan dicatat server.
    """
    if not discounts.has_discount(request):
        raise DiscountEmptyError("There is no discount to approve.")
    store_nbr = authorize_store(request.store_nbr, actor)
    if store_nbr is None:
        raise ValueError("store_nbr is required.")
    require_open_branch(db, store_nbr)
    sale = price_sale(price_items(db, request.items, store_nbr), request.discount_pct)

    approver = discounts.verify_approver(
        db,
        username=request.username,
        pin=request.pin,
        store_nbr=store_nbr,
        cashier_id=actor.user_id,
        ip_address=ip_address,
        user_agent=user_agent,
    )
    code, approval = discounts.grant_approval(
        db,
        request=request,
        sale=sale,
        approver=approver,
        cashier_id=actor.user_id,
        store_nbr=store_nbr,
        ip_address=ip_address,
    )
    return {
        "approval_code": code,
        "expires_at": approval.expires_at,
        "expires_in_seconds": discounts.APPROVAL_SECONDS,
        "approved_by": {"id": approver.id, "name": approver.full_name or approver.username, "role": approver.role},
        "subtotal_amount": sale.subtotal_amount,
        "promo_amount": sale.promo_amount,
        "discount_pct": sale.discount_pct,
        "discount_amount": sale.discount_amount,
        "total_amount": sale.total_amount,
        "items": sale.lines,
    }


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
            tx = settle_payment(authorize_checkout(tx, actor))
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
            
            if discounts.has_discount(tx):
                raise DiscountOfflineError("Offline sales cannot carry a discount.")
            saved = _create_authorized_transaction(db, tx, actor)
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
    Hitung omzet hari ini (setelah refund) menggunakan agregasi langsung tingkat DB.
    Memanfaatkan Index filter date untuk efisiensi query.
    `branch_id` di response: filter cabang ("GLOBAL" = tanpa filter cabang);
    `store_nbr`: filter toko (None = semua toko).
    """
    today_date = clock.today_wib()
    
    query = db.query(
        func.sum(revenue.c.sales).label("total_transactions"),
        func.sum(revenue.c.amount).label("total_revenue")
    ).filter(revenue.c.date == today_date)
    
    if branch_id:
        # branches.id atau stores.id lama; tidak dikenal -> tidak ada transaksi (bukan global)
        query = query.filter(revenue.c.store_nbr == sales_repo.get_store_nbr_by_branch_id(db, branch_id))
    if store_nbr is not None:
        query = query.filter(revenue.c.store_nbr == store_nbr)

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
