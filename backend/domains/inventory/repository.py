"""
Inventory Repository — Data Access Layer.
Query database murni. Tidak ada logika bisnis.
"""
from sqlalchemy.orm import Session, joinedload
from sqlalchemy import and_, case, func
from typing import Optional
from uuid import UUID
from datetime import datetime

from domains.branches.models import Branch
from domains.inventory.models import Product, Inventory, StockMovement


def _coerce_uuid(value: str | UUID) -> Optional[UUID]:
    if isinstance(value, UUID):
        return value
    try:
        return UUID(str(value))
    except (TypeError, ValueError):
        return None


# ========================
# PRODUCT QUERIES
# ========================

def get_products(db: Session, family: Optional[str] = None, category: Optional[str] = None,
                 is_active: Optional[bool] = None, search: Optional[str] = None,
                 skip: int = 0, limit: int = 100, updated_since: Optional[datetime] = None):
    """List produk dengan filter opsional.
    
    Parameter `updated_since` dipakai untuk incremental sync offline cache (PWA).
    """
    query = db.query(Product)
    
    if family:
        query = query.filter(Product.family == family)
    if category:
        query = query.filter(Product.category == category)
    if is_active is not None:
        query = query.filter(Product.is_active == is_active)
    if search:
        query = query.filter(
            (Product.name.ilike(f"%{search}%")) | 
            (Product.sku.ilike(f"%{search}%"))
        )
    if updated_since is not None:
        query = query.filter(Product.updated_at > updated_since)
    
    return query.order_by(Product.name).offset(skip).limit(limit).all()


def get_product_by_id(db: Session, product_id: str) -> Optional[Product]:
    product_uuid = _coerce_uuid(product_id)
    if product_uuid is None:
        return None
    return db.query(Product).filter(
        Product.id == product_uuid,
        Product.is_active.is_(True),
        Product.deleted_at.is_(None),
    ).first()


def get_active_products_by_ids(db: Session, product_ids) -> dict[UUID, Product]:
    """Ambil banyak produk aktif (tidak dihapus) sekaligus dalam satu query, dipetakan per id."""
    uuids = {uuid for uuid in (_coerce_uuid(pid) for pid in product_ids) if uuid is not None}
    if not uuids:
        return {}
    products = db.query(Product).filter(
        Product.id.in_(uuids),
        Product.is_active.is_(True),
        Product.deleted_at.is_(None),
    ).all()
    return {product.id: product for product in products}


def get_product_by_sku(db: Session, sku: str) -> Optional[Product]:
    return db.query(Product).filter(Product.sku == sku).first()


def create_product(db: Session, product_data: dict) -> Product:
    db_product = Product(**product_data)
    db.add(db_product)
    return db_product


def update_product(db: Session, product: Product, update_data: dict) -> Product:
    for key, value in update_data.items():
        if value is not None:
            setattr(product, key, value)
    return product


def count_products(db: Session, is_active: Optional[bool] = None) -> int:
    query = db.query(func.count(Product.id))
    if is_active is not None:
        query = query.filter(Product.is_active == is_active)
    return query.scalar() or 0


def get_distinct_families(db: Session):
    """Ambil daftar family unik untuk filter dropdown."""
    return [row[0] for row in db.query(Product.family).distinct().order_by(Product.family).all()]


def get_distinct_categories(db: Session):
    """Ambil daftar kategori unik untuk filter dropdown."""
    return [row[0] for row in db.query(Product.category).distinct().order_by(Product.category).all()]


# ========================
# INVENTORY QUERIES
# ========================

def get_inventory_list(db: Session, store_nbr: Optional[int] = None, skip: int = 0, limit: int = 100):
    """List stok dengan eager load product info."""
    query = db.query(Inventory).options(joinedload(Inventory.product))
    
    if store_nbr is not None:
        query = query.filter(Inventory.store_nbr == store_nbr)
    
    return query.offset(skip).limit(limit).all()


def get_inventory_by_product_store(db: Session, product_id: str, store_nbr: int) -> Optional[Inventory]:
    product_uuid = _coerce_uuid(product_id)
    if product_uuid is None:
        return None
    return db.query(Inventory).filter(
        Inventory.product_id == product_uuid,
        Inventory.store_nbr == store_nbr
    ).first()


def get_inventory_by_id(db: Session, inventory_id: str) -> Optional[Inventory]:
    inventory_uuid = _coerce_uuid(inventory_id)
    if inventory_uuid is None:
        return None
    return db.query(Inventory).options(
        joinedload(Inventory.product)
    ).filter(Inventory.id == inventory_uuid).first()


def create_inventory(db: Session, inv_data: dict) -> Inventory:
    db_inv = Inventory(**inv_data)
    db.add(db_inv)
    return db_inv


def update_stock(db: Session, inventory: Inventory, new_stock: int):
    inventory.current_stock = new_stock


def deduct_stock_atomic(db: Session, product_id: str, store_nbr: int, quantity: int, expected_version: int) -> bool:
    """
    Mengurangi stok menggunakan Optimistic Locking dalam satu UPDATE.
    Return True jika sukses. False jika baris tidak ada, versi tidak cocok,
    atau stok kurang dari `quantity` (stok tidak pernah dibuat minus).
    Pemanggil membedakan penyebabnya lewat `get_stock_snapshot`.
    """
    product_uuid = _coerce_uuid(product_id)
    if product_uuid is None:
        return False

    result = db.query(Inventory).filter(
        Inventory.product_id == product_uuid,
        Inventory.store_nbr == store_nbr,
        Inventory.version == expected_version,
        Inventory.current_stock >= quantity,
    ).update({
        "current_stock": Inventory.current_stock - quantity,
        "version": Inventory.version + 1
    }, synchronize_session=False)

    return result > 0


def get_stock_snapshot(db: Session, product_id: str, store_nbr: int):
    """Ambil (current_stock, version) terbaru langsung dari database, tanpa identity map."""
    product_uuid = _coerce_uuid(product_id)
    if product_uuid is None:
        return None
    return db.query(Inventory.current_stock, Inventory.version).filter(
        Inventory.product_id == product_uuid,
        Inventory.store_nbr == store_nbr,
    ).first()


def _counted_product():
    """Barang yang ikut dihitung di ringkasan stok dan matriks Inventaris: aktif dan tidak dihapus."""
    return (Product.is_active.is_(True), Product.deleted_at.is_(None))


def _counted_branch():
    """Cabang yang ikut dihitung di ringkasan stok dan matriks Inventaris: aktif dan tidak dihapus."""
    return (Branch.is_active.is_(True), Branch.deleted_at.is_(None))


def stock_summary_counts(db: Session, store_nbr: Optional[int] = None):
    """Ringkasan stok dalam satu query agregat, untuk barang aktif di cabang aktif.

    Baris yang dihitung sama dengan sel di `list_products_with_stock` (matriks
    Inventaris), jadi angka kritis di Beranda, menu, dan Inventaris selalu sama.
    Urutan status sama dengan `service.determine_stock_status` (SPEC 4.6):
    habis ≤ 0, kritis ≤ minimum, pesan ulang (LOW) ≤ batas pesan, overstock ≥ maks.
    """
    current = Inventory.current_stock
    out = current <= 0
    critical = and_(current > 0, current <= Inventory.min_stock)
    low = and_(current > Inventory.min_stock, current <= Inventory.reorder_point)
    overstock = and_(
        current > Inventory.min_stock,
        current > Inventory.reorder_point,
        current >= Inventory.max_stock,
    )

    def count_when(condition):
        return func.coalesce(func.sum(case((condition, 1), else_=0)), 0)

    query = (
        db.query(
            func.count(Inventory.id).label("total"),
            count_when(out).label("out_of_stock"),
            count_when(critical).label("critical"),
            count_when(low).label("low"),
            count_when(overstock).label("overstock"),
            func.coalesce(func.sum(current * func.coalesce(Product.cost_price, 0)), 0).label("value"),
        )
        .select_from(Inventory)
        .join(Product, Inventory.product_id == Product.id)
        .join(Branch, Inventory.store_nbr == Branch.store_nbr)
        .filter(*_counted_product(), *_counted_branch())
    )
    if store_nbr is not None:
        query = query.filter(Inventory.store_nbr == store_nbr)
    return query.one()


def list_counted_branches(db: Session, store_nbr: Optional[int] = None):
    """Cabang aktif dalam cakupan, urut nomor: baris (store_nbr, name)."""
    query = db.query(Branch.store_nbr, Branch.name).filter(*_counted_branch())
    if store_nbr is not None:
        query = query.filter(Branch.store_nbr == store_nbr)
    return query.order_by(Branch.store_nbr.asc()).all()


def list_products_with_stock(db: Session, store_nbrs: list[int]):
    """Barang aktif beserta baris stoknya di `store_nbrs`, dalam satu query.

    Hanya kolom yang dipakai matriks (tanpa memuat objek ORM): baris
    (id, sku, name, category, unit, default_price, base_price, cost_price, supplier,
    image_url, store_nbr, current_stock, min_stock, reorder_point), urut nama barang
    lalu nomor cabang. Barang tanpa baris stok di cabang itu muncul sekali dengan
    kolom stok None.
    """
    stock_join = and_(Inventory.product_id == Product.id, Inventory.store_nbr.in_(store_nbrs))
    return (
        db.query(
            Product.id,
            Product.sku,
            Product.name,
            Product.category,
            Product.unit,
            Product.default_price,
            Product.base_price,
            Product.cost_price,
            Product.supplier,
            Product.image_url,
            Inventory.store_nbr,
            Inventory.current_stock,
            Inventory.min_stock,
            Inventory.reorder_point,
        )
        .outerjoin(Inventory, stock_join)
        .filter(*_counted_product())
        .order_by(Product.name.asc(), Product.id.asc(), Inventory.store_nbr.asc())
        .all()
    )


# ========================
# STOCK MOVEMENT QUERIES
# ========================

def create_movement(db: Session, movement_data: dict) -> StockMovement:
    db_movement = StockMovement(**movement_data)
    db.add(db_movement)
    return db_movement


def get_movements_by_inventory(db: Session, inventory_id: str, limit: int = 50):
    return db.query(StockMovement).filter(
        StockMovement.inventory_id == inventory_id
    ).order_by(StockMovement.created_at.desc()).limit(limit).all()
