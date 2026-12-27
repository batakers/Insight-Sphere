"""
Inventory Domain Schemas — Kontrak validasi untuk Product, Stock, dan Movement.
"""
from pydantic import AfterValidator, BaseModel, ConfigDict, Field, StringConstraints, model_validator
from typing import Annotated, Literal, Optional
from datetime import date, datetime
from uuid import UUID

from core.images import allowed_image_url


# ========================
# PRODUCT SCHEMAS
# ========================

# Karakter kendali tidak terlihat di layar, tetapi membuat unduhan Excel gagal.
_PRINTABLE = r"^[^\x00-\x1f\x7f\x{FFFE}\x{FFFF}]*$"  # dua yang terakhir merusak berkas Excel


def _text(max_length: int):
    return StringConstraints(strip_whitespace=True, min_length=1, max_length=max_length, pattern=_PRINTABLE)


MAX_MONEY = 1_000_000_000
Image = Annotated[Optional[str], AfterValidator(allowed_image_url)]


class StockStart(BaseModel):
    """Stok awal satu barang di satu cabang. Jumlah di atas 0 dicatat sebagai barang masuk."""

    store_nbr: int
    quantity: int = Field(default=0, ge=0, le=1_000_000)
    min_stock: int = Field(default=10, ge=0, le=1_000_000)
    reorder_point: int = Field(default=20, ge=0, le=1_000_000)

    @model_validator(mode="after")
    def check_limits(self):
        if self.reorder_point < self.min_stock:
            raise ValueError("reorder_point must not be below min_stock")
        return self


def _one_per_branch(stocks: list[StockStart]) -> list[StockStart]:
    if len({stock.store_nbr for stock in stocks}) != len(stocks):
        raise ValueError("each branch may appear once")
    return stocks


StockStarts = Annotated[list[StockStart], Field(max_length=500), AfterValidator(_one_per_branch)]


# Isi barcode kemasan: tanpa spasi, karena scanner mengetiknya persis.
Barcode = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=50, pattern=r"^\S+$")]


PackSize = Annotated[int, Field(ge=1, le=10_000)]


class ProductCreate(BaseModel):
    sku: Annotated[str, _text(50)]
    barcode: Optional[Barcode] = Field(default=None, description="Barcode kemasan; tidak boleh kembar")
    name: Annotated[str, _text(200)]
    family: Optional[Annotated[str, _text(100)]] = Field(
        default=None, description="Family data latih AI, mis. BEVERAGES. Kosong = ikut barang lain di kategori itu"
    )
    category: Annotated[str, _text(100)] = Field(description="Label UI. Contoh: Sembako, Minuman")
    unit: Annotated[str, _text(20)] = "pcs"
    base_price: float = Field(..., gt=0, le=MAX_MONEY, allow_inf_nan=False)
    default_price: Optional[float] = Field(
        default=None, gt=0, le=MAX_MONEY, allow_inf_nan=False, description="Harga default untuk POS"
    )
    cost_price: float = Field(
        default=0.0, ge=0, le=MAX_MONEY, allow_inf_nan=False, description="Harga modal; 0 berarti belum diisi"
    )
    supplier: Optional[Annotated[str, _text(200)]] = None
    pack_size: Optional[PackSize] = Field(default=None, description="Isi per dus saat membeli; kosong = satuan")
    image_url: Image = Field(default=None, description="Alamat https di host `IMAGE_HOSTS`")
    initial_stocks: StockStarts = Field(default_factory=list, description="Cabang yang tidak disebut tidak punya stok")

    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "sku": "SKU-001",
                "name": "Beras Premium 5kg",
                "category": "Sembako",
                "unit": "pcs",
                "base_price": 75000,
                "cost_price": 62000,
                "supplier": "PT Beras Nusantara",
                "initial_stocks": [{"store_nbr": 1, "quantity": 20, "min_stock": 10, "reorder_point": 20}],
            }
        }
    )


class ProductUpdate(BaseModel):
    """Hanya field yang dikirim yang berubah. Jumlah stok yang sudah ada tidak bisa diubah dari sini."""

    name: Optional[Annotated[str, _text(200)]] = None
    barcode: Optional[Barcode] = Field(default=None, description="null mengosongkan barcode")
    family: Optional[Annotated[str, _text(100)]] = None
    category: Optional[Annotated[str, _text(100)]] = None
    unit: Optional[Annotated[str, _text(20)]] = None
    base_price: Optional[float] = Field(default=None, gt=0, le=MAX_MONEY, allow_inf_nan=False)
    cost_price: Optional[float] = Field(default=None, ge=0, le=MAX_MONEY, allow_inf_nan=False)
    supplier: Optional[Annotated[str, _text(200)]] = Field(default=None, description="null mengosongkan supplier")
    pack_size: Optional[PackSize] = Field(default=None, description="null mengosongkan isi per dus")
    is_active: Optional[bool] = Field(default=None, description="Hanya admin dan pemilik")
    image_url: Image = Field(default=None, description="Alamat https di host `IMAGE_HOSTS`")
    min_stock: Optional[int] = Field(default=None, ge=0, le=1_000_000, description="Untuk semua cabang dalam cakupan")
    reorder_point: Optional[int] = Field(default=None, ge=0, le=1_000_000)
    initial_stocks: StockStarts = Field(default_factory=list, description="Cabang yang belum punya stok barang ini")

    @model_validator(mode="after")
    def check_limits(self):
        if (self.min_stock is None) != (self.reorder_point is None):
            raise ValueError("min_stock and reorder_point must be sent together")
        if self.min_stock is not None and self.reorder_point < self.min_stock:
            raise ValueError("reorder_point must not be below min_stock")
        return self


class ProductResponse(BaseModel):
    id: UUID
    sku: str
    barcode: Optional[str] = None
    name: str
    family: Optional[str] = None
    category: Optional[str] = None
    unit: Optional[str] = None
    base_price: float
    cost_price: Optional[float] = None
    supplier: Optional[str] = None
    pack_size: Optional[int] = None
    is_active: bool
    image_url: Optional[str] = None
    created_at: datetime
    updated_at: datetime
    
    model_config = ConfigDict(from_attributes=True)


class ImportProblem(BaseModel):
    column: str = Field(description="Judul kolom di berkas")
    code: Literal["required", "invalid", "below_min", "repeated", "taken"]
    detail: Optional[str] = Field(description="Nomor baris yang sama, atau nama barang yang memakai barcode-nya")


class ImportedRow(BaseModel):
    row: int = Field(description="Nomor baris di Excel")
    sku: Optional[str]
    name: Optional[str]
    price: Optional[float] = Field(description="Hanya untuk baris baru")
    stock: Optional[int] = Field(description="Jumlah stok awal semua cabang; hanya untuk baris baru")
    status: Literal["new", "exists", "error"]
    problems: list[ImportProblem]


class ProductImportResponse(BaseModel):
    job_id: Optional[UUID] = Field(description="Ada setelah disimpan; dipakai untuk mengunduh baris yang gagal")
    saved: int
    unknown_columns: list[str] = Field(description="Judul kolom yang tidak dikenal, jadi isinya tidak ikut")
    rows: list[ImportedRow]


# ========================
# INVENTORY SCHEMAS
# ========================

class InventoryCreate(BaseModel):
    product_id: UUID
    store_nbr: int
    current_stock: int = Field(default=0, ge=0)
    min_stock: int = Field(default=10, ge=0)
    max_stock: int = Field(default=100, ge=1)
    reorder_point: int = Field(default=20, ge=0)
    location: Optional[str] = None


class InventoryResponse(BaseModel):
    id: UUID
    product_id: UUID
    store_nbr: int
    current_stock: int
    min_stock: int
    max_stock: int
    reorder_point: int
    location: Optional[str]
    last_restock_date: Optional[date]
    version: int
    created_at: datetime
    updated_at: datetime
    
    # Computed fields (diisi oleh service layer)
    status: Optional[str] = None          # "SAFE", "LOW", "CRITICAL", "OVERSTOCK", "OUT_OF_STOCK"
    days_remaining: Optional[float] = None
    product_name: Optional[str] = None
    product_sku: Optional[str] = None
    product_barcode: Optional[str] = None
    product_category: Optional[str] = None
    product_family: Optional[str] = None
    product_unit: Optional[str] = None
    product_price: Optional[float] = None
    product_image_url: Optional[str] = None
    
    model_config = ConfigDict(from_attributes=True)


class StockSummaryResponse(BaseModel):
    total_products: int
    safe: int
    low: int
    critical: int
    overstock: int
    out_of_stock: int
    total_inventory_value: Optional[float] = Field(description="null untuk kasir (SPEC 4.6)")


# ========================
# STOCK MATRIX (Inventaris, R8)
# ========================

class StockMatrixBranch(BaseModel):
    store_nbr: int
    name: str


class StockMatrixCell(BaseModel):
    """Stok satu barang di satu cabang. Status sel dihitung di tampilan (SPEC R8)."""
    store_nbr: int
    current_stock: int
    min_stock: int
    reorder_point: int
    version: int = Field(description="Naik setiap stok berubah; dikirim balik oleh lembar hitung opname")


class StockMatrixProduct(BaseModel):
    product_id: UUID
    sku: str
    barcode: Optional[str] = None
    name: str
    category: Optional[str] = None
    unit: Optional[str] = None
    price: float = Field(description="Harga jual di kasir: default_price kalau diisi, selain itu base_price")
    cost_price: float = Field(description="Harga modal; 0 berarti belum diisi")
    supplier: Optional[str] = None
    pack_size: Optional[int] = None
    image_url: Optional[str] = None
    stocks: list[StockMatrixCell] = Field(
        description="Baris stok di cabang dalam cakupan, urut store_nbr. Cabang tanpa baris tidak ikut."
    )


class StockMatrixResponse(BaseModel):
    branches: list[StockMatrixBranch] = Field(description="Cabang aktif dalam cakupan, urut store_nbr")
    products: list[StockMatrixProduct] = Field(description="Barang aktif, urut nama")


# ========================
# STOCK MOVEMENT SCHEMAS
# ========================

MovementType = Literal["IN", "OUT", "ADJUSTMENT", "WASTE"]
# Jenis di daftar: transfer tersimpan sebagai OUT dan IN, tetapi tampil sebagai satu jenis sendiri.
ListedMovementType = Literal["IN", "OUT", "ADJUSTMENT", "WASTE", "TRANSFER"]
MovementSource = Literal["staff", "cashier"]


class StockMovementCreate(BaseModel):
    """Catatan stok dari orang. Pencatat dan tanda tambah/kurang ditentukan server (SPEC 4.6)."""

    product_id: UUID
    store_nbr: int
    movement_type: MovementType
    quantity: int = Field(
        ...,
        ge=0,
        le=1_000_000,
        description="Selalu positif. ADJUSTMENT: jumlah hasil hitung (boleh 0); jenis lain: banyaknya barang.",
    )
    reason: Annotated[str, _text(200)]
    client_id: Optional[UUID] = Field(
        None, description="Dibuat client per catatan; kiriman ulang dengan id yang sama hanya dihitung sekali"
    )

    @model_validator(mode="after")
    def check_quantity(self):
        if self.movement_type != "ADJUSTMENT" and self.quantity == 0:
            raise ValueError("quantity must be at least 1")
        return self

    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "product_id": "3a25ed1a-7203-4581-9f28-410f918d579f",
                "store_nbr": 1,
                "movement_type": "IN",
                "quantity": 50,
                "reason": "PT Sinar Kertas · SJ-2218",
            }
        }
    )


class StockTransferCreate(BaseModel):
    """Kirim stok satu barang ke cabang lain; stok kedua cabang berubah saat disimpan (SPEC 4.6)."""

    product_id: UUID
    from_store: int
    to_store: int
    quantity: int = Field(ge=1, le=1_000_000)
    reason: Annotated[str, _text(200)]
    client_id: Optional[UUID] = Field(
        None, description="Dibuat client per kiriman; kiriman ulang dengan id yang sama hanya dihitung sekali"
    )

    @model_validator(mode="after")
    def check_branches(self):
        if self.from_store == self.to_store:
            raise ValueError("a transfer needs two different branches")
        return self


class TransferDestination(BaseModel):
    store_nbr: int
    name: str
    current_stock: int = Field(description="Stok barang yang dikirim di cabang ini")

    model_config = ConfigDict(from_attributes=True)


class StockCountItem(BaseModel):
    product_id: UUID
    quantity: int = Field(ge=0, le=1_000_000, description="Jumlah hasil hitung")
    version: int = Field(description="`version` stok saat lembar dibuka")


class StockCountCreate(BaseModel):
    """Lembar hitung opname: barang yang sudah dihitung di satu cabang (SPEC 4.6)."""

    client_id: UUID = Field(description="Dibuat client per kiriman; kiriman ulang yang sama hanya dihitung sekali")
    store_nbr: int
    note: Annotated[str, StringConstraints(strip_whitespace=True, max_length=200, pattern=_PRINTABLE)] = ""
    items: list[StockCountItem] = Field(min_length=1, max_length=5000)

    @model_validator(mode="after")
    def check_items(self):
        if len({item.product_id for item in self.items}) != len(self.items):
            raise ValueError("a product can only be counted once per sheet")
        return self


class StockCountChanged(BaseModel):
    product_id: UUID
    current_stock: int
    version: int


class StockCountResponse(BaseModel):
    saved: int
    changed: list[StockCountChanged] = Field(
        description="Tidak disimpan: stoknya berubah sejak lembar dibuka, jadi harus dihitung ulang"
    )


class StockMovementResponse(BaseModel):
    """Satu baris daftar pergerakan. `quantity` bertanda: positif menambah, negatif mengurangi."""

    id: UUID
    movement_type: str
    source: str
    quantity: int
    stock_after: Optional[int] = Field(description="Sisa stok setelah catatan ini; null untuk catatan lama")
    reason: str
    reference_id: Optional[UUID] = Field(
        description="Id transaksi kalau dari penjualan kasir; kosong selama lacinya belum dihitung (SPEC 4.3)"
    )
    created_at: datetime
    product_id: UUID
    product_name: str
    product_sku: str
    product_unit: Optional[str]
    store_nbr: int
    branch_name: str
    performed_by: Optional[UUID]
    performed_by_name: Optional[str]
    other_branch_name: Optional[str] = Field(None, description="Cabang lawan pada transfer: tujuan kalau minus")
    other_stock_after: Optional[int] = Field(
        None, description="Sisa stok cabang lawan; di daftar hanya kalau semua cabang ditampilkan"
    )

    model_config = ConfigDict(from_attributes=True)


class StockMovementTypeSummary(BaseModel):
    movement_type: str
    count: int
    value: float = Field(description="Jumlah barang × harga modal sekarang, tanpa tanda minus")
    without_cost: int = Field(description="Catatan yang barangnya belum punya harga modal, jadi tidak ikut di value")


class StockMovementListResponse(BaseModel):
    items: list[StockMovementResponse]
    total: int = Field(description="Semua baris yang cocok, sebelum dibagi halaman")
    summary: list[StockMovementTypeSummary] = Field(description="Per jenis; tidak terpengaruh filter jenis")
