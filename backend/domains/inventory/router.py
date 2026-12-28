"""
Inventory Router — HTTP Endpoint Layer.
8 Endpoint: CRUD Products + Stock per Cabang + Movement.
"""
from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, UploadFile
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session
from typing import List, Optional
from datetime import date, datetime
from uuid import UUID

from core.database import DB_SESSION
from core.heavy_work import HEAVY_WORK
from core.spreadsheet import DOWNLOAD, send
from core.rate_limit import account_rate_limit_key, limiter
from core.security import (
    get_current_user,
    get_current_user_payload,
    require_owner_or_admin,
    require_roles,
    require_store_access,
    resolve_store_scope,
)
from domains.identity.constants import ADMIN_OWNER_ROLES, STOCK_ROLES, STORE_SCOPED_ROLES
from domains.identity.models import User
from domains.inventory.models import Product
from domains.inventory.schemas import (
    ProductCreate, ProductUpdate, ProductResponse, ProductImportResponse,
    InventoryResponse, StockSummaryResponse, StockMatrixResponse,
    ListedMovementType, MovementSource, StockCountCreate, StockCountResponse,
    StockMovementCreate, StockMovementListResponse, StockMovementResponse, StockTransferCreate, TransferDestination,
)
from domains.inventory import product_export, product_import
from domains.inventory import service as inv_service
from domains.inventory.exceptions import InventoryError

# Batas tanggal daftar pergerakan: di luar ini pasti salah ketik.
FIRST_DAY, LAST_DAY = date(2000, 1, 1), date(2100, 1, 1)

router = APIRouter(
    prefix="/inventory",
    tags=["Inventory"]
)



# ========================
# PRODUCT ENDPOINTS
# ========================

def _product_for(product: Product, payload: dict) -> ProductResponse:
    """Harga modal, supplier, dan isi per dus hanya untuk peran yang mengurus stok (SPEC 4.6)."""
    response = ProductResponse.model_validate(product)
    if payload.get("role") not in STOCK_ROLES:
        response.cost_price = None
        response.supplier = None
        response.pack_size = None
    return response


@router.get("/products", response_model=List[ProductResponse])
def list_products(
    family: Optional[str] = Query(None, description="Filter by ML family: GROCERY I, BEVERAGES, dll"),
    category: Optional[str] = Query(None, description="Filter by UI category: Sembako, Minuman, dll"),
    is_active: Optional[bool] = Query(None, description="Filter produk aktif/nonaktif"),
    search: Optional[str] = Query(None, description="Cari nama atau SKU"),
    updated_since: Optional[datetime] = Query(
        None,
        description=(
            "ISO-8601 timestamp. Hanya return produk yang di-update setelah waktu ini. "
            "Untuk incremental sync di PWA offline cache."
        ),
    ),
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=500),
    db: Session = DB_SESSION,
    payload: dict = Depends(get_current_user_payload),
):
    """List semua produk dengan filter opsional.
    
    **Offline PWA support**: Gunakan `updated_since` untuk incremental sync —
    cuma download produk yang berubah sejak sync terakhir, hemat bandwidth.
    """
    products = inv_service.get_products(db, family, category, is_active, search, skip, limit, updated_since)
    return [_product_for(product, payload) for product in products]


@router.get("/products/export", response_class=Response, dependencies=DOWNLOAD)
@limiter.limit("10/minute", key_func=account_rate_limit_key)
def export_products(
    request: Request,
    store_nbr: Optional[int] = Query(None, description="Satu cabang (admin/owner); manajer stok selalu cabangnya"),
    db: Session = DB_SESSION,
    payload: dict = Depends(require_roles(STOCK_ROLES)),
):
    """Daftar barang aktif dan stoknya sebagai Excel."""
    store_nbr = resolve_store_scope(store_nbr, payload)
    return send(product_export.export_products(db, store_nbr), "daftar-barang.xlsx")


@router.get("/products/{product_id}", response_model=ProductResponse)
def get_product(
    product_id: str, db: Session = DB_SESSION, payload: dict = Depends(get_current_user_payload)
):
    """Detail 1 produk berdasarkan ID."""
    try:
        return _product_for(inv_service.get_product_by_id(db, product_id), payload)
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))


@router.post("/products", response_model=ProductResponse, status_code=201)
@limiter.limit("60/minute", key_func=account_rate_limit_key)
def create_product(
    request: Request,
    product: ProductCreate,
    db: Session = DB_SESSION,
    payload: dict = Depends(require_roles(STOCK_ROLES)),
    user: User = Depends(get_current_user),
):
    """Tambah barang beserta stok awal per cabang. Manajer stok hanya mengisi stok cabangnya."""
    for stock in product.initial_stocks:
        require_store_access(stock.store_nbr, payload)
    try:
        return inv_service.create_product(db, product, performed_by=user.id)
    except InventoryError as e:
        raise HTTPException(status_code=e.status_code, detail=e.to_detail())


@router.get("/products/import/template", response_class=Response, dependencies=DOWNLOAD)
@limiter.limit("10/minute", key_func=account_rate_limit_key)
def download_import_template(
    request: Request, db: Session = DB_SESSION, payload: dict = Depends(require_roles(STOCK_ROLES))
):
    """Template Excel dengan kolom stok untuk cabang akun ini."""
    return send(product_import.template(db, resolve_store_scope(None, payload)), "template-barang.xlsx")


@router.get("/products/import/{job_id}/failed", response_class=Response, dependencies=DOWNLOAD)
@limiter.limit("10/minute", key_func=account_rate_limit_key)
def download_failed_import_rows(
    request: Request,
    job_id: UUID,
    db: Session = DB_SESSION,
    payload: dict = Depends(require_roles(STOCK_ROLES)),
):
    """Baris yang gagal dari satu impor, dengan kolom Masalah."""
    try:
        return send(product_import.failed_rows(db, job_id), "barang-gagal.xlsx")
    except InventoryError as e:
        raise HTTPException(status_code=e.status_code, detail=e.to_detail())


@router.post(
    "/products/import",
    response_model=ProductImportResponse,
    max_body_size=product_import.MAX_BYTES + 100_000,  # berkasnya ditambah bungkus formulirnya
    dependencies=[HEAVY_WORK],
)
@limiter.limit("10/minute", key_func=account_rate_limit_key)
def import_products(
    request: Request,
    file: UploadFile,
    save: bool = Query(False, description="false hanya memeriksa; true menyimpan baris yang benar"),
    db: Session = DB_SESSION,
    payload: dict = Depends(require_roles(STOCK_ROLES)),
    user: User = Depends(get_current_user),
):
    """Tambah barang baru dari Excel. Manajer stok hanya mengisi stok cabangnya."""
    try:
        product_import.check_pause(user.id)
        sheet = product_import.read_products(
            db, file.file.read(product_import.MAX_BYTES + 1), resolve_store_scope(None, payload), user.id
        )
        job_id = product_import.save_products(db, sheet, performed_by=user.id) if save else None
    except InventoryError as e:
        raise HTTPException(status_code=e.status_code, detail=e.to_detail())
    return product_import.report(sheet, job_id)


@router.put("/products/{product_id}", response_model=ProductResponse)
@limiter.limit("60/minute", key_func=account_rate_limit_key)
def update_product(
    request: Request,
    product_id: str,
    update_data: ProductUpdate,
    db: Session = DB_SESSION,
    payload: dict = Depends(require_roles(STOCK_ROLES)),
    user: User = Depends(get_current_user),
):
    """Ubah barang. Nama dan harga berlaku di semua cabang; minimum dan batas pesan di cabang yang boleh diubah."""
    if update_data.is_active is not None:
        require_owner_or_admin(payload)
    for stock in update_data.initial_stocks:
        require_store_access(stock.store_nbr, payload)
    store_nbr = resolve_store_scope(None, payload)
    try:
        return inv_service.update_product(db, product_id, update_data, performed_by=user.id, store_nbr=store_nbr)
    except InventoryError as e:
        raise HTTPException(status_code=e.status_code, detail=e.to_detail())


@router.delete("/products/{product_id}", dependencies=[Depends(require_owner_or_admin)])
@limiter.limit("60/minute", key_func=account_rate_limit_key)
def delete_product(
    request: Request, product_id: str, db: Session = DB_SESSION, user: User = Depends(get_current_user)
):
    """Soft delete produk (nonaktifkan)."""
    try:
        return inv_service.delete_product(db, product_id, actor_id=user.id)
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))


# ========================
# STOCK ENDPOINTS
# ========================

@router.get("/stock", response_model=List[InventoryResponse])
def list_stock(
    store_nbr: Optional[int] = Query(None, description="Filter cabang"),
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=500),
    db: Session = DB_SESSION,
    payload: dict = Depends(get_current_user_payload)
):
    """List stok semua produk beserta status otomatis (SAFE/LOW/CRITICAL/OVERSTOCK)."""
    # Jika role cabang tidak memberikan store_nbr di filter, paksakan ke cabangnya
    # sebelum validasi akses agar default request tidak ditolak.
    if payload.get("role") in STORE_SCOPED_ROLES and store_nbr is None:
        store_nbr = payload.get("store_nbr")

    require_store_access(store_nbr, payload)
        
    return inv_service.get_stock_list(db, store_nbr, skip, limit)


@router.get("/stock/summary", response_model=StockSummaryResponse)
def get_stock_summary(
    store_nbr: Optional[int] = Query(None, description="Filter cabang"),
    db: Session = DB_SESSION,
    payload: dict = Depends(get_current_user_payload)
):
    """Ringkasan stok: total produk, aman, menipis, kritis, dan nilai stok (tidak dikirim ke kasir)."""
    if payload.get("role") in STORE_SCOPED_ROLES and store_nbr is None:
        store_nbr = payload.get("store_nbr")

    require_store_access(store_nbr, payload)
        
    summary = inv_service.get_stock_summary(db, store_nbr)
    if payload.get("role") not in STOCK_ROLES:
        summary.total_inventory_value = None
    return summary


@router.get("/stock/matrix", response_model=StockMatrixResponse, dependencies=[HEAVY_WORK])
@limiter.limit("60/minute", key_func=account_rate_limit_key)
def get_stock_matrix(
    request: Request,
    store_nbr: Optional[int] = Query(None, description="Satu cabang (admin/owner); manajer stok selalu cabangnya"),
    db: Session = DB_SESSION,
    payload: dict = Depends(require_roles(STOCK_ROLES)),
):
    """Barang aktif × cabang aktif untuk tabel Inventaris.

    Membawa harga modal dan supplier, jadi hanya untuk admin, pemilik, dan manajer
    stok (halaman Inventaris). Manajer stok hanya melihat cabangnya.
    """
    store_nbr = resolve_store_scope(store_nbr, payload)
    # Sudah berbentuk JSON; memeriksanya lagi lewat skema menggandakan memorinya.
    return JSONResponse(inv_service.get_stock_matrix(db, store_nbr))


@router.post("/stock/movement", response_model=StockMovementResponse, status_code=201)
@limiter.limit("60/minute", key_func=account_rate_limit_key)
def record_stock_movement(
    request: Request,
    movement: StockMovementCreate,
    db: Session = DB_SESSION,
    payload: dict = Depends(require_roles(STOCK_ROLES)),
    user: User = Depends(get_current_user),
):
    """Catat barang masuk, dipakai, rusak, atau hasil hitung. Pencatatnya akun yang login."""
    require_store_access(movement.store_nbr, payload)
    try:
        return inv_service.record_stock_movement(db, movement, performed_by=user.id)
    except InventoryError as e:
        raise HTTPException(status_code=e.status_code, detail=e.to_detail())


@router.post("/stock/transfer", response_model=StockMovementResponse, status_code=201)
@limiter.limit("60/minute", key_func=account_rate_limit_key)
def record_stock_transfer(
    request: Request,
    transfer: StockTransferCreate,
    db: Session = DB_SESSION,
    payload: dict = Depends(require_roles(STOCK_ROLES)),
    user: User = Depends(get_current_user),
):
    """Kirim stok ke cabang lain. Manajer stok hanya mengirim dari cabangnya sendiri."""
    require_store_access(transfer.from_store, payload)
    try:
        return inv_service.record_stock_transfer(db, transfer, performed_by=user.id)
    except InventoryError as e:
        raise HTTPException(status_code=e.status_code, detail=e.to_detail())


@router.get("/stock/transfer/destinations", response_model=List[TransferDestination])
def list_transfer_destinations(
    product_id: UUID,
    from_store: int,
    db: Session = DB_SESSION,
    payload: dict = Depends(require_roles(STOCK_ROLES)),
):
    """Cabang tujuan untuk satu barang, dengan stok barang itu saja."""
    require_store_access(from_store, payload)
    try:
        return inv_service.list_transfer_destinations(db, product_id, from_store)
    except InventoryError as e:
        raise HTTPException(status_code=e.status_code, detail=e.to_detail())


@router.post("/stock/count", response_model=StockCountResponse, status_code=201)
@limiter.limit("10/minute", key_func=account_rate_limit_key)
def record_stock_count(
    request: Request,
    sheet: StockCountCreate,
    db: Session = DB_SESSION,
    payload: dict = Depends(require_roles(STOCK_ROLES)),
    user: User = Depends(get_current_user),
):
    """Simpan lembar hitung opname. Barang yang stoknya berubah selama dihitung kembali di `changed`."""
    require_store_access(sheet.store_nbr, payload)
    try:
        return inv_service.record_stock_count(db, sheet, performed_by=user.id)
    except InventoryError as e:
        raise HTTPException(status_code=e.status_code, detail=e.to_detail())


@router.get("/stock/movements", response_model=StockMovementListResponse)
def list_stock_movements(
    day: Optional[date] = Query(None, ge=FIRST_DAY, le=LAST_DAY, description="Tanggal WIB; kosong = semua tanggal"),
    store_nbr: Optional[int] = Query(None, description="Satu cabang (admin/owner); manajer stok selalu cabangnya"),
    movement_type: Optional[ListedMovementType] = Query(None),
    source: Optional[MovementSource] = Query(None, description="staff = dicatat orang, cashier = penjualan"),
    product_id: Optional[UUID] = Query(None),
    search: Optional[str] = Query(None, max_length=100, description="Bagian dari nama barang atau SKU"),
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=500),
    db: Session = DB_SESSION,
    payload: dict = Depends(require_roles(STOCK_ROLES)),
):
    """Pergerakan stok, terbaru di atas, dengan jumlah dan nilai modal per jenis."""
    return inv_service.list_stock_movements(
        db,
        day=day,
        store_nbr=resolve_store_scope(store_nbr, payload),
        movement_type=movement_type,
        source=source,
        product_id=product_id,
        search=search.strip() if search else None,
        skip=skip,
        limit=limit,
        hide_uncounted=payload.get("role") not in ADMIN_OWNER_ROLES,
    )
