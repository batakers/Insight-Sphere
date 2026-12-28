"""
Inventory Service — Business Logic Layer.
Logika bisnis: status stok, sisa hari, deduct dari penjualan, validasi.
"""
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from typing import Optional
from datetime import date, datetime, time, timedelta, timezone
from uuid import UUID, uuid4, uuid5

from core import clock
from core.database import advisory_xact_lock
from core.heavy_work import server_busy
from domains.finance import repository as finance_repo
from domains.inventory import repository as inv_repo
from domains.inventory.exceptions import (
    BarcodeTakenError, BranchNotFoundError, CountLimitError, MovementIdReusedError, NotEnoughStockError,
    ProductNotFoundError, SkuTakenError, StockExistsError, StockNotFoundError, TooManyProductsError,
)
from domains.inventory.models import Inventory, Product, StockMovement
from domains.settings import repository as settings_repo
from domains.inventory.schemas import (
    ProductCreate, ProductUpdate, StockCountCreate, StockMovementCreate, StockStart, StockTransferCreate,
    InventoryResponse, StockSummaryResponse,
)


# ========================
# STOCK STATUS LOGIC
# ========================

def determine_stock_status(current: int, min_stock: int, max_stock: int, reorder_point: int) -> str:
    """Status stok satu barang di satu cabang (SPEC 4.6), satu aturan untuk semua layar.

    OUT_OF_STOCK = habis (stok ≤ 0), CRITICAL = kritis (stok ≤ minimum),
    LOW = pesan ulang (minimum < stok ≤ batas pesan; tidak pernah terjadi kalau
    batas pesan ≤ minimum), OVERSTOCK = stok ≥ maksimum, selain itu SAFE.
    `repository.stock_summary_counts` menghitung dengan urutan yang sama di SQL.
    """
    if current <= 0:
        return "OUT_OF_STOCK"
    if current <= min_stock:
        return "CRITICAL"
    if current <= reorder_point:
        return "LOW"
    if current >= max_stock:
        return "OVERSTOCK"
    return "SAFE"


def calculate_days_remaining(current_stock: int, avg_daily_demand: float) -> float:
    """Estimasi berapa hari stok bertahan berdasarkan rata-rata penjualan harian."""
    if avg_daily_demand <= 0:
        return 999.0
    return round(current_stock / avg_daily_demand, 1)


# ========================
# PRODUCT OPERATIONS
# ========================

FIRST_STOCK_REASON = "Stok awal"
# Tabel stok, ekspor, dan saran restok memuat semuanya sekaligus; 100.000 baris stok butuh sekitar 200 MB.
# Demo lebih kecil, karena siapa pun bisa mengisinya.
MAX_PRODUCTS, MAX_DEMO_PRODUCTS = 10_000, 2_000  # termasuk layanan
MAX_SERVICES, MAX_DEMO_SERVICES = 1_000, 200
MAX_STOCK_ROWS, MAX_DEMO_STOCK_ROWS = 100_000, 20_000  # barang dikali cabang
MAX_COUNTED_PER_DAY, MAX_DEMO_COUNTED_PER_DAY = 20_000, 5_000  # hasil hitung opname per akun
_ROOM_LOCK_SPACE, _COUNT_LOCK_SPACE = 7501, 7503  # lihat `advisory_xact_lock`
ROOM_WAIT_SECONDS = 2


def lock_room(db: Session) -> None:
    """Yang menambah barang, layanan, baris stok, atau cabang menunggu bergantian, sampai commit. Impor besar bisa
    memegangnya lama, dan yang menunggu memegang koneksi database yang juga dipakai kasir, jadi tunggunya singkat."""
    if not advisory_xact_lock(db, _ROOM_LOCK_SPACE, "barang dan cabang", wait_seconds=ROOM_WAIT_SECONDS):
        raise server_busy()


def require_room(db: Session, *, products: int = 0, services: int = 0, stock_rows: int = 0) -> None:
    """Tambahan sebanyak ini masih muat. Terkunci sampai commit, jadi dua kiriman bersamaan tidak sama-sama lolos."""
    lock_room(db)
    demo = settings_repo.is_demo(db)
    for extra, count, most in (
        (products + services, inv_repo.count_products, MAX_DEMO_PRODUCTS if demo else MAX_PRODUCTS),
        (services, inv_repo.count_services, MAX_DEMO_SERVICES if demo else MAX_SERVICES),
        (stock_rows, inv_repo.count_stock_rows, MAX_DEMO_STOCK_ROWS if demo else MAX_STOCK_ROWS),
    ):
        if extra and count(db) + extra > most:
            raise TooManyProductsError(f"At most {most}.", most=most)


def _check_first_stock(db: Session, stocks: list[StockStart], product_id: Optional[UUID] = None) -> None:
    """Cabangnya harus aktif dan belum punya stok barang ini. Dipanggil sebelum ada yang ditulis."""
    if not stocks:
        return
    wanted = {stock.store_nbr for stock in stocks}
    missing = wanted - {branch.store_nbr for branch in inv_repo.list_counted_branches(db)}
    if missing:
        raise BranchNotFoundError(f"No active branch: {sorted(missing)}.", store_nbrs=sorted(missing))
    taken = wanted & inv_repo.list_stocked_branches(db, product_id) if product_id else set()
    if taken:
        raise StockExistsError(f"Product already has stock at: {sorted(taken)}.", store_nbrs=sorted(taken))


def new_stock_row(db: Session, product_id: UUID, stock: StockStart) -> Inventory:
    """Baris stok baru di satu cabang. Pemanggil yang commit."""
    return inv_repo.create_inventory(
        db,
        {
            "id": uuid4(),
            "product_id": product_id,
            "store_nbr": stock.store_nbr,
            "current_stock": stock.quantity,
            "min_stock": stock.min_stock,
            "reorder_point": stock.reorder_point,
            "last_restock_date": clock.today_wib() if stock.quantity else None,
        },
    )


def record_first_stock(db: Session, row: Inventory, performed_by: UUID) -> None:
    """Stok awal di atas 0 dicatat sebagai barang masuk (SPEC 4.6). Pemanggil yang commit."""
    if row.current_stock:
        inv_repo.create_movement(
            db,
            inventory_id=row.id,
            movement_type="IN",
            quantity=row.current_stock,
            stock_after=row.current_stock,
            reason=FIRST_STOCK_REASON,
            source="staff",
            performed_by=performed_by,
        )


def _add_first_stock(db: Session, product: Product, stocks: list[StockStart], performed_by: UUID) -> None:
    """Baris stok baru per cabang beserta catatannya. Pemanggil yang commit."""
    for stock in stocks:
        row = new_stock_row(db, product.id, stock)
        try:
            db.flush()
        except IntegrityError as error:
            # Stok awal cabang yang sama dikirim dua kali bersamaan: yang kedua ditolak oleh index unik.
            raise StockExistsError(
                f"Product already has stock at: [{stock.store_nbr}].", store_nbrs=[stock.store_nbr]
            ) from error
        record_first_stock(db, row, performed_by)


def _settle_category(db: Session, values: dict) -> None:
    """Kategori memakai ejaan yang sudah ada, dan family AI ikut barang lain di kategori itu.

    Kategori yang belum pernah dipakai menjadi family-nya sendiri, jadi barangnya
    tidak ikut diprediksi sampai family-nya diisi.
    """
    known = inv_repo.find_category(db, values["category"])
    if known is not None:
        values["category"] = known.category
    if not values.get("family"):
        values["family"] = known.family if known is not None else values["category"]


def _check_barcode(db: Session, barcode: Optional[str], product_id: Optional[UUID] = None) -> None:
    holder = inv_repo.get_product_by_barcode(db, barcode) if barcode else None
    if holder is not None and holder.id != product_id:
        raise BarcodeTakenError(f"Barcode '{barcode}' is already used.", product_name=holder.name)


def _is_barcode_clash(error: IntegrityError) -> bool:
    """Dua kiriman barcode yang sama bersamaan: yang kedua ditolak oleh index unik."""
    return "barcode" in str(error.orig)


def create_product(db: Session, product_data: ProductCreate, performed_by: UUID):
    """Buat barang beserta stok awalnya dalam satu penyimpanan. SKU tidak membedakan huruf besar kecil."""
    if inv_repo.get_product_by_sku(db, product_data.sku):
        raise SkuTakenError(f"SKU '{product_data.sku}' is already used.")
    require_room(db, products=1, stock_rows=len(product_data.initial_stocks))
    _check_barcode(db, product_data.barcode)
    _check_first_stock(db, product_data.initial_stocks)

    values = product_data.model_dump(exclude={"initial_stocks"})
    _settle_category(db, values)
    try:
        product = inv_repo.create_product(db, values)
        try:
            db.flush()
        except IntegrityError as error:
            if _is_barcode_clash(error):
                raise BarcodeTakenError(f"Barcode '{product_data.barcode}' is already used.") from error
            # Dua kiriman SKU yang sama bersamaan: yang kedua ditolak oleh index unik.
            raise SkuTakenError(f"SKU '{product_data.sku}' is already used.") from error
        _add_first_stock(db, product, product_data.initial_stocks, performed_by)
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(product)
    return product


# Kolom yang boleh dikosongkan; null di kolom lain berarti tidak diubah.
CLEARABLE = {"supplier", "image_url", "barcode", "pack_size"}


def update_product(
    db: Session, product_id: str, update_data: ProductUpdate, performed_by: UUID, store_nbr: Optional[int] = None
):
    """Ubah field yang dikirim. `store_nbr` membatasi minimum dan batas pesan ke satu cabang (manajer stok)."""
    product = get_product_by_id(db, product_id)
    _check_barcode(db, update_data.barcode, product.id)
    _check_first_stock(db, update_data.initial_stocks, product.id)
    if update_data.initial_stocks:
        require_room(db, stock_rows=len(update_data.initial_stocks))
    values = {
        key: value
        for key, value in update_data.model_dump(
            exclude_unset=True, exclude={"initial_stocks", "min_stock", "reorder_point"}
        ).items()
        if value is not None or key in CLEARABLE
    }
    if values.get("category"):
        known = inv_repo.find_category(db, values["category"])
        # Ganti kategori ikut mengganti family AI; menyimpan kategori yang sama tidak mengubahnya.
        if values["category"].casefold() != product.category.casefold():
            _settle_category(db, values)
        elif known is not None:
            values["category"] = known.category
    if "base_price" in values:
        # Satu harga jual: harga khusus kasir yang lama tidak boleh menahan harga baru.
        values["default_price"] = None

    try:
        inv_repo.update_product(db, product, values, actor_id=performed_by)
        if update_data.min_stock is not None:
            inv_repo.set_stock_limits(db, product.id, update_data.min_stock, update_data.reorder_point, store_nbr)
        _add_first_stock(db, product, update_data.initial_stocks, performed_by)
        db.commit()
    except IntegrityError as error:
        db.rollback()
        if _is_barcode_clash(error):
            raise BarcodeTakenError(f"Barcode '{update_data.barcode}' is already used.") from error
        raise
    except Exception:
        db.rollback()
        raise
    db.refresh(product)
    return product


def delete_product(db: Session, product_id: str, actor_id: UUID):
    """Soft delete produk (set is_active = False)."""
    product = inv_repo.get_product_by_id(db, product_id)
    if not product:
        raise ProductNotFoundError("Product not found.")
    
    values = {"is_active": False, "deleted_at": datetime.now(timezone.utc)}
    inv_repo.update_product(db, product, values, actor_id=actor_id)
    db.commit()
    return {"detail": "Product deactivated."}


def get_products(
    db: Session, family=None, category=None, is_active=None, search=None, skip=0, limit=100, updated_since=None
):
    return inv_repo.get_products(db, family, category, is_active, search, skip, limit, updated_since)


def get_product_by_id(db: Session, product_id: str):
    product = inv_repo.get_product_by_id(db, product_id)
    if not product:
        raise ProductNotFoundError("Product not found.")
    return product


# ========================
# INVENTORY OPERATIONS
# ========================

def get_stock_list(db: Session, store_nbr: Optional[int] = None, skip: int = 0, limit: int = 100):
    """Ambil daftar stok beserta status otomatis per item."""
    items = inv_repo.get_inventory_list(db, store_nbr, skip, limit)
    
    enriched = []
    for inv in items:
        status = determine_stock_status(inv.current_stock, inv.min_stock, inv.max_stock, inv.reorder_point)
        days = calculate_days_remaining(inv.current_stock, 5.0)  # TODO: avg dari data nyata
        
        response = InventoryResponse(
            id=inv.id,
            product_id=inv.product_id,
            store_nbr=inv.store_nbr,
            current_stock=inv.current_stock,
            min_stock=inv.min_stock,
            max_stock=inv.max_stock,
            reorder_point=inv.reorder_point,
            location=inv.location,
            last_restock_date=inv.last_restock_date,
            version=inv.version,
            created_at=inv.created_at,
            updated_at=inv.updated_at,
            status=status,
            days_remaining=days,
            product_name=inv.product.name if inv.product else None,
            product_sku=inv.product.sku if inv.product else None,
            product_barcode=inv.product.barcode if inv.product else None,
            product_category=inv.product.category if inv.product else None,
            product_family=inv.product.family if inv.product else None,
            product_unit=inv.product.unit if inv.product else None,
            product_price=inv.product.pos_price if inv.product else None,
            product_image_url=inv.product.image_url if inv.product else None,
        )
        enriched.append(response)
    
    return enriched


def get_stock_summary(db: Session, store_nbr: Optional[int] = None) -> StockSummaryResponse:
    """Ringkasan stok per status (SPEC 4.6) dan nilai stok harga modal, dari satu query agregat."""
    row = inv_repo.stock_summary_counts(db, store_nbr)
    total = int(row.total or 0)
    out_of_stock = int(row.out_of_stock or 0)
    critical = int(row.critical or 0)
    low = int(row.low or 0)
    overstock = int(row.overstock or 0)
    return StockSummaryResponse(
        total_products=total,
        safe=total - out_of_stock - critical - low - overstock,
        low=low,
        critical=critical,
        overstock=overstock,
        out_of_stock=out_of_stock,
        total_inventory_value=round(float(row.value or 0), 2),
    )


def get_stock_matrix(db: Session, store_nbr: Optional[int] = None) -> dict:
    """Barang aktif × cabang aktif dalam cakupan, untuk tabel Inventaris (R8).

    Dua query, berapa pun jumlah cabang dan barangnya: cabang, lalu barang beserta
    baris stoknya (hanya kolom yang dipakai, dibangun sebagai dict biasa). Baris
    stok yang dikirim sama dengan yang dihitung `get_stock_summary`. Bentuknya
    mengikuti `StockMatrixResponse`.
    """
    branches = inv_repo.list_counted_branches(db, store_nbr)
    store_nbrs = [branch.store_nbr for branch in branches]
    rows = inv_repo.list_products_with_stock(db, store_nbrs)

    products: list[dict] = []
    current: dict | None = None
    current_id = None
    for row in rows:
        if row.id != current_id:
            current_id = row.id
            current = {
                "product_id": str(row.id),
                "sku": row.sku,
                "barcode": row.barcode,
                "name": row.name,
                "category": row.category,
                "unit": row.unit,
                "price": float(row.default_price or row.base_price),
                "cost_price": float(row.cost_price or 0.0),
                "supplier": row.supplier,
                "pack_size": row.pack_size,
                "image_url": row.image_url,
                "stocks": [],
            }
            products.append(current)
        if row.store_nbr is not None:
            current["stocks"].append(
                {
                    "store_nbr": row.store_nbr,
                    "current_stock": row.current_stock,
                    "min_stock": row.min_stock,
                    "reorder_point": row.reorder_point,
                    "version": row.version,
                }
            )

    return {
        "branches": [{"store_nbr": branch.store_nbr, "name": branch.name} for branch in branches],
        "products": products,
    }


# ========================
# STOCK MOVEMENT OPERATIONS
# ========================

def _signed_change(movement_type: str, quantity: int, current: int) -> int:
    """Perubahan stok bertanda: IN menambah, OUT dan WASTE mengurangi, ADJUSTMENT menetapkan jumlah baru."""
    if movement_type == "IN":
        return quantity
    if movement_type == "ADJUSTMENT":
        return quantity - current
    return -quantity


def _is_same_record(
    stored: StockMovement, inventory: Inventory, data: StockMovementCreate, performed_by: UUID
) -> bool:
    """Hanya catatan staf milik akun ini. Catatan kasir membawa nomor penjualan yang mungkin belum boleh dilihat."""
    sent = data.quantity == (stored.stock_after if data.movement_type == "ADJUSTMENT" else abs(stored.quantity))
    return (
        stored.source == "staff"
        and stored.performed_by == performed_by
        and stored.inventory_id == inventory.id
        and stored.movement_type == data.movement_type
        and stored.reason == data.reason
        and sent
    )


def record_stock_movement(db: Session, data: StockMovementCreate, performed_by: UUID):
    """Catat pergerakan dan ubah stoknya dalam satu penyimpanan (SPEC 4.6).

    Baris stok dikunci dulu, jadi penjualan atau catatan lain yang bersamaan menunggu
    dan sisa stoknya benar. Kunci lepas saat commit, atau saat sesi ditutup kalau ditolak.
    `version` naik supaya keranjang kasir tahu stok berubah.
    """
    inventory = inv_repo.lock_active_stock(db, data.product_id, data.store_nbr)
    if inventory is None:
        raise StockNotFoundError(f"Product {data.product_id} has no active stock at branch {data.store_nbr}.")

    # Setelah kunci didapat, supaya dua kiriman yang sama tidak sama-sama lolos.
    stored = db.get(StockMovement, data.client_id) if data.client_id else None
    if stored is not None:
        if not _is_same_record(stored, inventory, data, performed_by):
            raise MovementIdReusedError("client_id is already used by a different record.")
        return inv_repo.get_movement_row(db, stored.id)

    change = _signed_change(data.movement_type, data.quantity, inventory.current_stock)
    stock_after = inventory.current_stock + change
    if stock_after < 0:
        raise NotEnoughStockError(
            f"Insufficient stock: available {inventory.current_stock}, requested {data.quantity}.",
            available=inventory.current_stock,
        )

    movement_id = data.client_id or uuid4()
    try:
        inventory.current_stock = stock_after
        inventory.version += 1
        if data.movement_type == "IN":
            inventory.last_restock_date = clock.today_wib()
        inv_repo.create_movement(
            db,
            id=movement_id,
            inventory_id=inventory.id,
            movement_type=data.movement_type,
            quantity=change,
            stock_after=stock_after,
            reason=data.reason,
            source="staff",
            performed_by=performed_by,
        )
        db.commit()
    except Exception:
        db.rollback()
        raise
    return inv_repo.get_movement_row(db, movement_id)


def _transfer_part(transfer_id: UUID, movement_type: str) -> UUID:
    """Id catatan OUT atau IN sebuah transfer, jadi pasangannya ditemukan lewat id transfernya."""
    return uuid5(transfer_id, movement_type)


def _with_other_branch(db: Session, rows: list, *, show_stock: bool) -> list:
    """Baris daftar; transfer ditambah nama cabang lawannya, dan sisa stoknya kalau `show_stock`."""
    parts = {
        row.id: _transfer_part(row.reference_id, "IN" if row.quantity < 0 else "OUT")
        for row in rows
        if row.movement_type == "TRANSFER"
    }
    others = inv_repo.get_movement_rows(db, list(parts.values())) if parts else {}
    return [
        {
            **row._mapping,
            "other_branch_name": others[parts[row.id]].branch_name,
            "other_stock_after": others[parts[row.id]].stock_after if show_stock else None,
        }
        if row.id in parts
        else row
        for row in rows
    ]


def record_stock_transfer(db: Session, data: StockTransferCreate, performed_by: UUID):
    """Pindahkan stok satu barang antar cabang: OUT dan IN dalam satu penyimpanan (SPEC 4.6)."""
    # Dikunci urut nomor cabang, supaya dua kiriman yang berlawanan arah tidak saling menunggu.
    stocks = {
        store_nbr: inv_repo.lock_active_stock(db, data.product_id, store_nbr)
        for store_nbr in sorted((data.from_store, data.to_store))
    }
    for store_nbr, inventory in stocks.items():
        if inventory is None:
            raise StockNotFoundError(f"Product {data.product_id} has no active stock at branch {store_nbr}.")
    sender, receiver = stocks[data.from_store], stocks[data.to_store]

    # Setelah kunci didapat, supaya dua kiriman yang sama tidak sama-sama lolos.
    transfer_id = data.client_id or uuid4()
    out_id, in_id = _transfer_part(transfer_id, "OUT"), _transfer_part(transfer_id, "IN")
    recorded = inv_repo.find_movements(db, [out_id, in_id])
    if recorded:
        sent = (recorded[out_id].inventory_id, recorded[in_id].inventory_id, recorded[in_id].quantity)
        if sent != (sender.id, receiver.id, data.quantity) or recorded[out_id].reason != data.reason:
            raise MovementIdReusedError("client_id is already used by a different transfer.")
        return _with_other_branch(db, [inv_repo.get_movement_row(db, out_id)], show_stock=True)[0]

    if data.quantity > sender.current_stock:
        raise NotEnoughStockError(
            f"Insufficient stock: available {sender.current_stock}, requested {data.quantity}.",
            available=sender.current_stock,
        )

    try:
        for movement_id, inventory, movement_type, change in (
            (out_id, sender, "OUT", -data.quantity),
            (in_id, receiver, "IN", data.quantity),
        ):
            inventory.current_stock += change
            inventory.version += 1
            inv_repo.create_movement(
                db,
                id=movement_id,
                inventory_id=inventory.id,
                movement_type=movement_type,
                quantity=change,
                stock_after=inventory.current_stock,
                reason=data.reason,
                source="transfer",
                reference_id=transfer_id,
                performed_by=performed_by,
            )
        db.commit()
    except Exception:
        db.rollback()
        raise
    return _with_other_branch(db, [inv_repo.get_movement_row(db, out_id)], show_stock=True)[0]


def list_transfer_destinations(db: Session, product_id: UUID, from_store: int) -> list:
    """Cabang lain yang menjual barang ini, dengan stok barang itu saja."""
    stocks = inv_repo.list_branch_stock(db, product_id)
    if from_store not in {row.store_nbr for row in stocks}:
        raise StockNotFoundError(f"Product {product_id} has no active stock at branch {from_store}.")
    return [row for row in stocks if row.store_nbr != from_store]


def _require_count_room(db: Session, performed_by: UUID, items: int) -> None:
    advisory_xact_lock(db, _COUNT_LOCK_SPACE, str(performed_by))
    most = MAX_DEMO_COUNTED_PER_DAY if settings_repo.is_demo(db) else MAX_COUNTED_PER_DAY
    today = datetime.combine(clock.today_wib(), time.min, clock.WIB).astimezone(timezone.utc)
    if inv_repo.count_adjustments_since(db, performed_by, today) + items > most:
        raise CountLimitError(f"At most {most} counted items per day.", most=most)


def record_stock_count(db: Session, data: StockCountCreate, performed_by: UUID) -> dict:
    """Simpan lembar hitung opname (SPEC 4.6).

    Barang yang `version`-nya masih sama dicatat sebagai ADJUSTMENT, juga kalau cocok,
    supaya terlihat sudah dihitung. Yang stoknya berubah sejak lembar dibuka tidak disimpan
    dan dikembalikan untuk dihitung ulang. Id catatan dibuat dari id lembar dan barangnya,
    jadi kiriman ulang tidak mencatat dua kali.
    """
    if not inv_repo.list_counted_branches(db, data.store_nbr):
        raise BranchNotFoundError(f"Branch {data.store_nbr} is not available.")

    _require_count_room(db, performed_by, len(data.items))
    stocks = inv_repo.lock_stocks(db, [item.product_id for item in data.items], data.store_nbr)
    for item in data.items:
        if item.product_id not in stocks:
            raise StockNotFoundError(f"Product {item.product_id} has no stock at branch {data.store_nbr}.")
    movement_ids = {item.product_id: uuid5(data.client_id, str(item.product_id)) for item in data.items}
    # Setelah kunci didapat, supaya dua kiriman yang sama tidak sama-sama lolos.
    recorded = inv_repo.find_movements(db, list(movement_ids.values()))

    saved = 0
    changed = []
    try:
        for item in data.items:
            inventory = stocks[item.product_id]
            movement_id = movement_ids[item.product_id]
            stored = recorded.get(movement_id)
            if stored is not None and stored.stock_after == item.quantity:
                saved += 1
                continue
            if stored is not None or inventory.version != item.version:
                changed.append(
                    {
                        "product_id": item.product_id,
                        "current_stock": inventory.current_stock,
                        "version": inventory.version,
                    }
                )
                continue
            change = item.quantity - inventory.current_stock
            if change:
                inventory.current_stock = item.quantity
                inventory.version += 1
            inv_repo.create_movement(
                db,
                id=movement_id,
                inventory_id=inventory.id,
                movement_type="ADJUSTMENT",
                quantity=change,
                stock_after=item.quantity,
                reason=data.note or "Hitung stok",
                source="staff",
                performed_by=performed_by,
            )
            saved += 1
        db.commit()
    except Exception:
        db.rollback()
        raise
    return {"saved": saved, "changed": changed}


def list_stock_movements(
    db: Session,
    *,
    day: Optional[date] = None,
    movement_type: Optional[str] = None,
    store_nbr: Optional[int] = None,
    hide_uncounted: bool = False,
    **filters,
):
    """Satu halaman pergerakan stok, terbaru di atas. `day` adalah tanggal WIB; tanpa `day` semua tanggal.

    Sisa stok cabang lawan di transfer hanya ikut kalau semua cabang ditampilkan, jadi manajer
    stok tidak pernah menerimanya. `hide_uncounted`: tanpa nomor penjualan dari laci yang belum
    dihitung (SPEC 4.3).
    """
    start = end = None
    if day is not None:
        # UTC, sama seperti yang tersimpan.
        start = datetime.combine(day, time.min, clock.WIB).astimezone(timezone.utc)
        end = start + timedelta(days=1)
    rows, summary = inv_repo.list_movements(
        db, start=start, end=end, movement_type=movement_type, store_nbr=store_nbr, **filters
    )
    items = _with_other_branch(db, rows, show_stock=store_nbr is None)
    if hide_uncounted:
        hidden = finance_repo.uncounted_sale_ids(db, {row.reference_id for row in rows if row.source == "cashier"})
        items = [
            {**row._mapping, "reference_id": None} if row.reference_id in hidden else item
            for row, item in zip(rows, items)
        ]
    return {
        "items": items,
        "total": sum(row.count for row in summary if movement_type in (None, row.movement_type)),
        "summary": [
            {
                "movement_type": row.movement_type,
                "count": row.count,
                "value": round(float(row.value or 0), 2),
                "without_cost": row.without_cost,
            }
            for row in summary
        ],
    }
