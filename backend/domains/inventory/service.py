"""
Inventory Service — Business Logic Layer.
Logika bisnis: status stok, sisa hari, deduct dari penjualan, validasi.
"""
from sqlalchemy.orm import Session
from typing import Optional
from datetime import date, datetime, time, timedelta, timezone
from uuid import UUID, uuid4

from core import clock
from domains.inventory import repository as inv_repo
from domains.inventory.exceptions import MovementIdReusedError, NotEnoughStockError, StockNotFoundError
from domains.inventory.models import Inventory, StockMovement
from domains.inventory.schemas import (
    ProductCreate, ProductUpdate, StockMovementCreate, InventoryResponse, StockSummaryResponse,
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

def create_product(db: Session, product_data: ProductCreate):
    """Buat produk baru. Tolak jika SKU sudah ada."""
    existing = inv_repo.get_product_by_sku(db, product_data.sku)
    if existing:
        raise ValueError(f"Product with SKU '{product_data.sku}' already exists.")
    
    product = inv_repo.create_product(db, product_data.model_dump())
    db.commit()
    db.refresh(product)
    return product


def update_product(db: Session, product_id: str, update_data: ProductUpdate):
    """Update produk. Hanya field yang dikirim yang diubah."""
    product = inv_repo.get_product_by_id(db, product_id)
    if not product:
        raise ValueError("Product not found.")
    
    inv_repo.update_product(db, product, update_data.model_dump(exclude_unset=True))
    db.commit()
    db.refresh(product)
    return product


def delete_product(db: Session, product_id: str):
    """Soft delete produk (set is_active = False)."""
    product = inv_repo.get_product_by_id(db, product_id)
    if not product:
        raise ValueError("Product not found.")
    
    product.is_active = False
    product.deleted_at = datetime.now(timezone.utc)
    db.commit()
    return {"detail": "Product deactivated."}


def get_products(
    db: Session, family=None, category=None, is_active=None, search=None, skip=0, limit=100, updated_since=None
):
    return inv_repo.get_products(db, family, category, is_active, search, skip, limit, updated_since)


def get_product_by_id(db: Session, product_id: str):
    product = inv_repo.get_product_by_id(db, product_id)
    if not product:
        raise ValueError("Product not found.")
    return product


def get_filter_options(db: Session):
    """Ambil daftar family & category unik untuk dropdown filter."""
    return {
        "families": inv_repo.get_distinct_families(db),
        "categories": inv_repo.get_distinct_categories(db)
    }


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
                "name": row.name,
                "category": row.category,
                "unit": row.unit,
                "price": float(row.default_price or row.base_price),
                "cost_price": float(row.cost_price or 0.0),
                "supplier": row.supplier,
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


def _is_same_record(stored: StockMovement, inventory: Inventory, data: StockMovementCreate) -> bool:
    sent = data.quantity == (stored.stock_after if data.movement_type == "ADJUSTMENT" else abs(stored.quantity))
    return (
        stored.inventory_id == inventory.id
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
        if not _is_same_record(stored, inventory, data):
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


def list_stock_movements(db: Session, *, day: Optional[date] = None, movement_type: Optional[str] = None, **filters):
    """Satu halaman pergerakan stok, terbaru di atas. `day` adalah tanggal WIB; tanpa `day` semua tanggal."""
    start = end = None
    if day is not None:
        # UTC, sama seperti yang tersimpan.
        start = datetime.combine(day, time.min, clock.WIB).astimezone(timezone.utc)
        end = start + timedelta(days=1)
    rows, summary = inv_repo.list_movements(db, start=start, end=end, movement_type=movement_type, **filters)
    return {
        "items": rows,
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
