"""
Inventory Repository — Data Access Layer.
Query database murni. Tidak ada logika bisnis.
"""
from sqlalchemy.orm import Session, contains_eager
from sqlalchemy import and_, case, func, literal_column, or_, select, tuple_
from typing import Iterable, Optional
from uuid import UUID
from datetime import datetime

from core.base_model import get_utc_now
from domains.branches.models import Branch
from domains.identity.models import User
from domains.identity.names import shown_name_column
from domains.inventory.models import Product, Inventory, StockMovement
from domains.observability.models import AuditEvent, DeadLetterQueue, ETLJobLog


# Kategori menentukan promo, dan barcode menentukan barang yang masuk keranjang.
AUDITED_FIELDS = ("name", "category", "barcode", "base_price", "cost_price", "is_active")
MAX_CATEGORIES = 5_000  # barang yang dihapus ikut dibaca, dan jumlahnya tidak dibatasi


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
    """List barang (tanpa layanan) dengan filter opsional.
    
    Parameter `updated_since` dipakai untuk incremental sync offline cache (PWA).
    """
    query = db.query(Product).filter(Product.is_service.is_(False))
    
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
    """Barang aktif. Layanan tidak ikut: harganya hanya diubah lewat `domains.services`."""
    product_uuid = _coerce_uuid(product_id)
    if product_uuid is None:
        return None
    return db.query(Product).filter(
        Product.id == product_uuid,
        Product.is_service.is_(False),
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
    """Barang dengan SKU itu, termasuk yang nonaktif. Huruf besar dan kecil dianggap sama."""
    return db.query(Product).filter(func.lower(Product.sku) == sku.lower()).first()


def get_product_by_barcode(db: Session, barcode: str) -> Optional[Product]:
    """Barang yang tidak dihapus dengan barcode itu. Huruf besar dan kecil dianggap sama."""
    return (
        db.query(Product)
        .filter(func.lower(Product.barcode) == barcode.lower(), Product.deleted_at.is_(None))
        .first()
    )


def find_category(db: Session, category: str):
    """(category, family) yang paling banyak dipakai untuk kategori itu, atau None kalau belum pernah dipakai."""
    return (
        db.query(Product.category, Product.family)
        .filter(func.lower(Product.category) == category.lower(), Product.is_service.is_(False))
        .group_by(Product.category, Product.family)
        .order_by(func.count(Product.id).desc(), Product.category, Product.family)
        .first()
    )


def known_categories(db: Session) -> dict[str, tuple[str, str]]:
    """Setiap kategori (huruf kecil) dengan ejaan dan family yang paling banyak dipakai, seperti `find_category`."""
    rows = (
        db.query(Product.category, Product.family)
        .filter(Product.is_service.is_(False))
        .group_by(Product.category, Product.family)
        .order_by(func.count(Product.id).desc(), Product.category, Product.family)
        .limit(MAX_CATEGORIES)
    )
    found: dict[str, tuple[str, str]] = {}
    for row in rows:
        found.setdefault(row.category.lower(), (row.category, row.family))
    return found


def list_used_skus(db: Session, skus: set[str]) -> set[str]:
    """SKU (huruf kecil) yang sudah dipakai, termasuk oleh barang yang dihapus."""
    return {row.sku.lower() for row in db.query(Product.sku).filter(func.lower(Product.sku).in_(skus))}


def list_barcode_holders(db: Session, barcodes: set[str]) -> dict[str, str]:
    """Barcode (huruf kecil) yang sudah dipakai, dengan nama barangnya."""
    rows = db.query(Product.barcode, Product.name).filter(
        func.lower(Product.barcode).in_(barcodes), Product.deleted_at.is_(None)
    )
    return {row.barcode.lower(): row.name for row in rows}


def add_import_job(
    db: Session, *, job_id: UUID, job_name: str, started: datetime, started_by: UUID, processed: int,
    failed: list[dict],
):
    """Catatan satu impor dan baris yang gagal. Pemanggil yang commit."""
    db.add(ETLJobLog(
        id=job_id, job_name=job_name, start_time=started, end_time=get_utc_now(), started_by=started_by,
        records_processed=processed, records_failed=len(failed), status="success",
    ))
    db.add_all(DeadLetterQueue(job_id=job_id, **letter) for letter in failed)


def _delete_failed_rows(db: Session, jobs) -> int:
    return (
        db.query(DeadLetterQueue).filter(DeadLetterQueue.job_id.in_(jobs)).delete(synchronize_session=False)
    )


def keep_last_failed_imports(db: Session, job_name: str, started_by: UUID, kept: int) -> None:
    """Hapus baris gagal dari impor akun ini, kecuali `kept` yang terakhir. Pemanggil yang commit."""
    with_failures = (
        db.query(ETLJobLog.id)
        .filter(ETLJobLog.job_name == job_name, ETLJobLog.started_by == started_by, ETLJobLog.records_failed > 0)
        .order_by(ETLJobLog.start_time.desc())
    )
    _delete_failed_rows(db, [row.id for row in with_failures.offset(kept).limit(100)])


def delete_failed_rows_before(db: Session, job_name: str, before: datetime) -> int:
    """Hapus baris gagal dari impor sebelum `before`; berapa yang dihapus. Pemanggil yang commit."""
    return _delete_failed_rows(
        db, select(ETLJobLog.id).where(ETLJobLog.job_name == job_name, ETLJobLog.start_time < before)
    )


def list_failed_import_rows(db: Session, job_id: UUID, job_name: str) -> list[DeadLetterQueue]:
    return (
        db.query(DeadLetterQueue)
        .join(ETLJobLog, DeadLetterQueue.job_id == ETLJobLog.id)
        .filter(ETLJobLog.id == job_id, ETLJobLog.job_name == job_name)
        .all()
    )


def create_product(db: Session, product_data: dict) -> Product:
    db_product = Product(**product_data)
    db.add(db_product)
    return db_product


def update_product(
    db: Session, product: Product, update_data: dict, *, actor_id: UUID, also_changed: Optional[dict] = None
) -> Product:
    """
    Isi kolomnya, dan catat yang memengaruhi harga di kasir di audit: `{kolom: [lama, baru]}`.
    `also_changed`: perubahan di tabel lain yang ikut dicatat, misalnya tingkat harga layanan.
    """
    old = {key: getattr(product, key) for key in AUDITED_FIELDS} | {"base_price": product.pos_price}
    changed = {
        key: [old[key], update_data[key]]
        for key in AUDITED_FIELDS
        if key in update_data and update_data[key] != old[key]
    } | (also_changed or {})
    for key, value in update_data.items():
        setattr(product, key, value)
    if changed:
        db.add(AuditEvent(event_type="PRODUCT_CHANGED", event_data={
            "product_id": str(product.id), "sku": product.sku, "changed": changed, "actor_user_id": str(actor_id),
        }))
    return product


def count_products(db: Session) -> int:
    """Barang dan layanan yang belum dihapus."""
    return db.query(func.count(Product.id)).filter(Product.deleted_at.is_(None)).scalar()


def count_services(db: Session) -> int:
    return (
        db.query(func.count(Product.id)).filter(Product.deleted_at.is_(None), Product.is_service.is_(True)).scalar()
    )


def count_stock_rows(db: Session, store_nbr: Optional[int] = None) -> int:
    """Baris stok barang yang belum dihapus, di semua cabang yang buka atau di satu cabang (juga yang tutup)."""
    query = (
        db.query(func.count(Inventory.id))
        .join(Product, Inventory.product_id == Product.id)
        .filter(Product.deleted_at.is_(None))
    )
    if store_nbr is not None:
        return query.filter(Inventory.store_nbr == store_nbr).scalar()
    return query.join(Branch, Inventory.store_nbr == Branch.store_nbr).filter(Branch.deleted_at.is_(None)).scalar()


# ========================
# INVENTORY QUERIES
# ========================

def get_inventory_list(db: Session, store_nbr: Optional[int] = None, skip: int = 0, limit: int = 100):
    """List stok barang aktif, urut nama, dengan eager load product info."""
    query = (
        db.query(Inventory)
        .join(Product, Inventory.product_id == Product.id)
        .options(contains_eager(Inventory.product))
        .filter(*_counted_product())
        .order_by(Product.name, Inventory.id)
    )
    
    if store_nbr is not None:
        query = query.filter(Inventory.store_nbr == store_nbr)
    
    return query.offset(skip).limit(limit).all()


def create_inventory(db: Session, inv_data: dict) -> Inventory:
    db_inv = Inventory(**inv_data)
    db.add(db_inv)
    return db_inv


def list_stocked_branches(db: Session, product_id: UUID) -> set[int]:
    """Nomor cabang yang sudah punya baris stok barang ini."""
    return {row.store_nbr for row in db.query(Inventory.store_nbr).filter(Inventory.product_id == product_id)}


def set_stock_limits(
    db: Session, product_id: UUID, min_stock: int, reorder_point: int, store_nbr: Optional[int] = None
) -> None:
    """Minimum dan batas pesan di semua cabang barang ini, atau satu cabang. Jumlah stok tidak berubah."""
    query = db.query(Inventory).filter(Inventory.product_id == product_id)
    if store_nbr is not None:
        query = query.filter(Inventory.store_nbr == store_nbr)
    query.update({"min_stock": min_stock, "reorder_point": reorder_point}, synchronize_session=False)


def lock_active_stock(db: Session, product_id: UUID, store_nbr: int) -> Optional[Inventory]:
    """Baris stok barang aktif di cabang aktif, dikunci sampai commit atau rollback.

    Dibaca ulang dari database (`populate_existing`), jadi jumlahnya yang terbaru
    walaupun baris itu tadi ditunggu dari penjualan lain.
    """
    return (
        db.query(Inventory)
        .join(Product, Inventory.product_id == Product.id)
        .join(Branch, Inventory.store_nbr == Branch.store_nbr)
        .filter(
            Inventory.product_id == product_id,
            Inventory.store_nbr == store_nbr,
            *_counted_product(),
            *_counted_branch(),
        )
        .populate_existing()
        .with_for_update(of=Inventory)
        .first()
    )


def list_branch_stock(db: Session, product_id: UUID):
    """Stok satu barang aktif di setiap cabang aktif yang menjualnya: baris (store_nbr, name, current_stock)."""
    return (
        db.query(Branch.store_nbr, Branch.name, Inventory.current_stock)
        .select_from(Inventory)
        .join(Product, Inventory.product_id == Product.id)
        .join(Branch, Inventory.store_nbr == Branch.store_nbr)
        .filter(Inventory.product_id == product_id, *_counted_product(), *_counted_branch())
        .order_by(Branch.store_nbr)
        .all()
    )


def lock_stock(db: Session, product_id: UUID, store_nbr: int) -> Inventory:
    """Baris stok yang dikunci sampai commit, juga untuk barang yang sudah dinonaktifkan (refund)."""
    return (
        db.query(Inventory)
        .filter(Inventory.product_id == product_id, Inventory.store_nbr == store_nbr)
        .populate_existing()
        .with_for_update()
        .one()
    )


def lock_stocks(db: Session, product_ids: list[UUID], store_nbr: int) -> dict[UUID, Inventory]:
    """Baris stok beberapa barang di satu cabang, dikunci urut `product_id` sampai commit.

    Kasir dan refund mengunci dengan urutan yang sama, jadi tidak saling menunggu.
    """
    rows = (
        db.query(Inventory)
        .filter(Inventory.product_id.in_(product_ids), Inventory.store_nbr == store_nbr)
        .order_by(Inventory.product_id)
        .populate_existing()
        .with_for_update()
        .all()
    )
    return {row.product_id: row for row in rows}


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
    """Ambil (id, current_stock, version) terbaru langsung dari database, tanpa identity map."""
    product_uuid = _coerce_uuid(product_id)
    if product_uuid is None:
        return None
    return db.query(Inventory.id, Inventory.current_stock, Inventory.version).filter(
        Inventory.product_id == product_uuid,
        Inventory.store_nbr == store_nbr,
    ).first()


def _counted_product():
    """Barang yang ikut dihitung di ringkasan stok dan matriks Inventaris: aktif, tidak dihapus, bukan layanan."""
    return (Product.is_active.is_(True), Product.deleted_at.is_(None), Product.is_service.is_(False))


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
    (id, sku, barcode, name, category, unit, default_price, base_price, cost_price, supplier, pack_size,
    image_url, store_nbr, current_stock, min_stock, reorder_point, version), urut nama
    barang lalu nomor cabang. Barang tanpa baris stok di cabang itu muncul sekali dengan
    kolom stok None.
    """
    stock_join = and_(Inventory.product_id == Product.id, Inventory.store_nbr.in_(store_nbrs))
    return (
        db.query(
            Product.id,
            Product.sku,
            Product.barcode,
            Product.name,
            Product.category,
            Product.unit,
            Product.default_price,
            Product.base_price,
            Product.cost_price,
            Product.supplier,
            Product.pack_size,
            Product.image_url,
            Inventory.store_nbr,
            Inventory.current_stock,
            Inventory.min_stock,
            Inventory.reorder_point,
            Inventory.version,
        )
        .outerjoin(Inventory, stock_join)
        .filter(*_counted_product())
        .order_by(Product.name.asc(), Product.id.asc(), Inventory.store_nbr.asc())
        .all()
    )


def list_stock_levels(db: Session, store_nbr: Optional[int] = None):
    """Angka stok setiap barang aktif di cabang aktif, urut nama lalu cabang. Tanpa teks, karena barisnya banyak."""
    query = (
        db.query(
            Inventory.product_id,
            Inventory.store_nbr,
            Inventory.current_stock,
            Inventory.min_stock,
            Inventory.created_at,
            Product.pack_size,
        )
        .join(Product, Inventory.product_id == Product.id)
        .join(Branch, Inventory.store_nbr == Branch.store_nbr)
        .filter(*_counted_product(), *_counted_branch())
        .order_by(func.lower(Product.name), Inventory.store_nbr)
    )
    if store_nbr is not None:
        query = query.filter(Inventory.store_nbr == store_nbr)
    return query.all()


def list_stock_to_restock(db: Session, wanted: Iterable[tuple[UUID, int]]):
    """Rincian (barang, cabang) yang diminta dan masih aktif, untuk saran restok dan daftar belanja (SPEC 4.7)."""
    return (
        db.query(
            Product.id.label("product_id"),
            Product.sku,
            Product.name,
            Product.category,
            Product.unit,
            Product.supplier,
            Product.pack_size,
            Product.cost_price,
            Inventory.store_nbr,
            Branch.name.label("branch_name"),
            Inventory.current_stock,
            Inventory.min_stock,
            Inventory.reorder_point,
            Inventory.max_stock,
        )
        .select_from(Inventory)
        .join(Product, Inventory.product_id == Product.id)
        .join(Branch, Inventory.store_nbr == Branch.store_nbr)
        .filter(
            *_counted_product(), *_counted_branch(),
            tuple_(Inventory.product_id, Inventory.store_nbr).in_(list(wanted)),
        )
        .all()
    )


# ========================
# STOCK MOVEMENT QUERIES
# ========================

def count_adjustments_since(db: Session, performed_by: UUID, start: datetime) -> int:
    """Barang yang dihitung akun ini sejak `start` (UTC)."""
    return (
        db.query(func.count(StockMovement.id))
        .filter(
            StockMovement.performed_by == performed_by,
            StockMovement.movement_type == "ADJUSTMENT",
            StockMovement.created_at >= start,
        )
        .scalar()
    )


def create_movement(db: Session, **values) -> StockMovement:
    """Tambah satu catatan stok di sesi ini. Pemanggil yang commit."""
    movement = StockMovement(**values)
    db.add(movement)
    return movement


def find_movements(db: Session, movement_ids: list[UUID]) -> dict[UUID, StockMovement]:
    """Catatan yang sudah ada di antara `movement_ids`."""
    return {row.id: row for row in db.query(StockMovement).filter(StockMovement.id.in_(movement_ids))}


_IS_TRANSFER = StockMovement.source == "transfer"
# Jenis yang tampil di daftar dan ringkasan: kiriman antar cabang bukan barang masuk atau pemakaian.
_LISTED_TYPE = case((_IS_TRANSFER, literal_column("'TRANSFER'")), else_=StockMovement.movement_type)


def _movement_rows(db: Session):
    """Catatan beserta barang, cabang, dan pencatatnya. Barang dan cabang yang sudah nonaktif tetap ikut."""
    name = shown_name_column(db)
    return (
        db.query(
            StockMovement.id,
            _LISTED_TYPE.label("movement_type"),
            case((_IS_TRANSFER, "staff"), else_=StockMovement.source).label("source"),
            StockMovement.quantity,
            StockMovement.stock_after,
            StockMovement.reason,
            StockMovement.reference_id,
            StockMovement.created_at,
            case((name.is_not(None), StockMovement.performed_by)).label("performed_by"),
            Product.id.label("product_id"),
            Product.name.label("product_name"),
            Product.sku.label("product_sku"),
            Product.unit.label("product_unit"),
            Inventory.store_nbr,
            Branch.name.label("branch_name"),
            name.label("performed_by_name"),
        )
        .select_from(StockMovement)
        .join(Inventory, StockMovement.inventory_id == Inventory.id)
        .join(Product, Inventory.product_id == Product.id)
        .join(Branch, Inventory.store_nbr == Branch.store_nbr)
        .outerjoin(User, StockMovement.performed_by == User.id)
    )


def get_movement_row(db: Session, movement_id: UUID):
    """Satu catatan dalam bentuk baris daftar, atau None."""
    return _movement_rows(db).filter(StockMovement.id == movement_id).first()


def get_movement_rows(db: Session, movement_ids: list[UUID]) -> dict:
    """Beberapa catatan dalam bentuk baris daftar, per id."""
    return {row.id: row for row in _movement_rows(db).filter(StockMovement.id.in_(movement_ids))}


def list_movements(
    db: Session,
    *,
    start: Optional[datetime] = None,
    end: Optional[datetime] = None,
    store_nbr: Optional[int] = None,
    product_id: Optional[UUID] = None,
    source: Optional[str] = None,
    search: Optional[str] = None,
    movement_type: Optional[str] = None,
    skip: int = 0,
    limit: int = 50,
):
    """(baris satu halaman, ringkasan per jenis). `start` inklusif, `end` eksklusif.

    Ringkasan memakai semua filter kecuali `movement_type`, untuk angka di tab. Transfer tampil
    sekali: tanpa `store_nbr` sebagai kiriman keluar, dengan `store_nbr` sebagai bagian cabang itu.
    """
    filters = []
    if start is not None:
        filters.append(StockMovement.created_at >= start)
    if end is not None:
        filters.append(StockMovement.created_at < end)
    if store_nbr is not None:
        filters.append(Inventory.store_nbr == store_nbr)
    else:
        filters.append(or_(~_IS_TRANSFER, StockMovement.quantity < 0))
    if product_id is not None:
        filters.append(Inventory.product_id == product_id)
    if source == "staff":
        filters.append(StockMovement.source != "cashier")
    elif source is not None:
        filters.append(StockMovement.source == source)
    if search:
        filters.append(
            or_(Product.name.icontains(search, autoescape=True), Product.sku.icontains(search, autoescape=True))
        )

    cost = func.coalesce(Product.cost_price, 0)
    summary = (
        db.query(
            _LISTED_TYPE.label("movement_type"),
            func.count(StockMovement.id).label("count"),
            func.sum(func.abs(StockMovement.quantity) * cost).label("value"),
            func.sum(case((cost <= 0, 1), else_=0)).label("without_cost"),
        )
        .select_from(StockMovement)
        .join(Inventory, StockMovement.inventory_id == Inventory.id)
        .join(Product, Inventory.product_id == Product.id)
        .filter(*filters)
        .group_by(_LISTED_TYPE)
        .order_by(_LISTED_TYPE)
        .all()
    )

    page = _movement_rows(db).filter(*filters)
    if movement_type is not None:
        page = page.filter(_LISTED_TYPE == movement_type)
    rows = page.order_by(StockMovement.created_at.desc(), StockMovement.id.desc()).offset(skip).limit(limit).all()
    return rows, summary
