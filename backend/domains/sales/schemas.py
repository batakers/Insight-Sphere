"""
Sales Domain Schemas — Kontrak validasi data transaksi.
"""
from pydantic import (
    AfterValidator, BaseModel, ConfigDict, Field, StringConstraints, field_validator, model_validator,
)
from typing import Annotated, List, Literal, Optional
from datetime import date, datetime, time
from datetime import date as DateValue, time as TimeValue
from uuid import UUID

from domains.queue.schemas import QueueRequest, QueueTicket, UtcDatetime


def _at_most_two_decimals(value: float) -> float:
    if round(value, 2) != value:
        raise ValueError("percent can have at most 2 decimals")
    return value


# Penulisan metode bayar yang disimpan (SPEC 4.2).
PAYMENT_CASH = "CASH"
PAYMENT_QRIS = "QRIS"
PAYMENT_METHODS = (PAYMENT_CASH, PAYMENT_QRIS)
MAX_LINES = 200  # baris per penjualan

PRINTED_NAME = "Nama petugas untuk struk pembeli; kosong kalau yang ada hanya username."

# Uang diterima paling banyak total + batas ini (SPEC 4.2).
MAX_CHANGE = 1_000_000

# Batas wajar satu baris penjualan; di atasnya pasti salah ketik (dan melebihi kolom Integer).
MAX_QUANTITY = 1_000_000

DiscountPct = Annotated[
    float, Field(ge=0, le=100, allow_inf_nan=False), AfterValidator(_at_most_two_decimals)
]


class DiscountedItem(BaseModel):
    """Barang, jumlah, dan persen diskonnya: bagian keranjang yang disetujui atasan."""

    product_id: UUID
    quantity: int = Field(..., le=MAX_QUANTITY)
    discount_pct: DiscountPct = Field(0, description="Persen diskon barang ini (0-100, paling banyak 2 desimal).")

    @field_validator('quantity')
    @classmethod
    def validate_quantity(cls, v: int) -> int:
        if v <= 0:
            raise ValueError('quantity must be greater than 0')
        return v


class TransactionItemCreate(DiscountedItem):
    unit_price_at_time: float = Field(
        ...,
        description="Harga yang dilihat kasir. Hanya informasi: server memakai harga dari tabel products.",
    )
    version_at_transaction: int = Field(..., description="Versi stok yang dilihat kasir; 0 untuk layanan.")
    queued: bool = Field(False, description="Layanan yang ditunggu pelanggan; masuk antrian (SPEC 4.8).")

    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "product_id": "123e4567-e89b-12d3-a456-426614174000",
                "quantity": 2,
                "unit_price_at_time": 25.50
            }
        }
    )

    @field_validator('unit_price_at_time')
    @classmethod
    def validate_unit_price(cls, v: float) -> float:
        if v <= 0:
            raise ValueError('unit_price_at_time must be greater than 0')
        return v


class TransactionCreate(BaseModel):
    store_nbr: Optional[int] = Field(None, description="Cabang penjualan. Role cabang boleh kosong (tokonya sendiri).")
    date: Optional[DateValue] = Field(
        default=None,
        description="Diabaikan: server yang mengisi (WIB).",
    )
    time: Optional[TimeValue] = Field(default=None, description="Lihat `date`.")
    payment_method: str = Field(
        ..., min_length=1, description="`CASH` atau `QRIS`; selain itu 400 `METODE_BAYAR_TIDAK_DIKENAL`."
    )
    cash_received: Optional[float] = Field(
        default=None,
        ge=0,
        allow_inf_nan=False,
        description="Uang tunai dari pelanggan. Diabaikan untuk QRIS; kosong berarti tidak tercatat.",
    )
    cashier_id: UUID | None = None
    cash_session_id: UUID | None = Field(
        default=None, description="Diabaikan: server memakai shift terbuka milik yang login."
    )
    client_txn_id: Optional[str] = Field(
        default=None,
        min_length=1,
        max_length=64,
        description="Id dari browser, supaya kiriman ulang tidak tercatat dua kali.",
    )
    discount_pct: DiscountPct = Field(
        0, description="Persen diskon transaksi, dihitung dari sisa setelah diskon per barang."
    )
    discount_approval_code: Optional[str] = Field(
        default=None,
        max_length=128,
        description="Kode dari POST /transactions/discount-approvals. Wajib kalau kasir mengirim diskon.",
    )
    promo_amount: Optional[float] = Field(
        default=None,
        ge=0,
        allow_inf_nan=False,
        description="Potongan promo yang dilihat kasir; beda dengan hitungan server berarti 409 `PROMO_BERUBAH`.",
    )
    queue: Optional[QueueRequest] = Field(None, description="Wajib kalau ada `items[].queued`.")
    items: List[TransactionItemCreate] = Field(..., min_length=1, max_length=MAX_LINES)

    @field_validator("items")
    @classmethod
    def _one_line_per_product(cls, items):
        """Kasir selalu menggabungkannya. Baris kembar melipatgandakan pekerjaan server tanpa mengubah penjualannya."""
        if len({item.product_id for item in items}) != len(items):
            raise ValueError("Each product appears once per sale")
        return items

    @model_validator(mode="after")
    def check_queue(self):
        if (self.queue is not None) != any(item.queued for item in self.items):
            raise ValueError("queue and queued items belong together")
        return self

    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "store_nbr": 1,
                "date": "2026-04-16",
                "time": "14:30:00",
                "payment_method": "CASH",
                "client_txn_id": "offline-uuid-v4-from-browser",
                "items": [
                    {
                        "product_id": "123e4567-e89b-12d3-a456-426614174000",
                        "quantity": 2,
                        "unit_price_at_time": 25.50
                    }
                ]
            }
        }
    )


class TransactionResponse(BaseModel):
    id: UUID
    store_nbr: int
    date: date
    time: time
    subtotal_amount: float = Field(description="Sebelum promo dan diskon.")
    promo_amount: float = Field(description="Semua potongan promo.")
    discount_pct: float = Field(description="Persen diskon transaksi.")
    discount_amount: float = Field(description="Semua diskon: per barang + transaksi.")
    total_amount: float = Field(description="Yang dibayar: subtotal_amount - promo_amount - discount_amount.")
    discount_approved_by: UUID | None = None
    discount_approved_by_name: str | None = None
    payment_method: str
    cash_received: float | None = Field(None, description="Kosong untuk QRIS dan kalau tidak dicatat.")
    change_amount: float | None = Field(None, description="cash_received - total_amount; minus berarti kurang bayar.")
    cashier_id: UUID | None
    cash_session_id: UUID | None
    client_txn_id: Optional[str] = None
    
    model_config = ConfigDict(from_attributes=True)


class TransactionItemResponse(BaseModel):
    product_id: UUID
    quantity: int
    unit_price_at_time: float
    promo_amount: float = Field(description="Potongan promo baris ini.")
    discount_pct: float = Field(description="Persen diskon barang ini.")
    discount_amount: float = Field(description="Nilai diskon barang ini.")
    transaction_discount_amount: float = Field(description="Bagian baris ini dari diskon transaksi.")
    subtotal: float = Field(description="Yang dibayar untuk baris ini, setelah promo dan kedua diskon.")

    model_config = ConfigDict(from_attributes=True)


class CheckoutResponse(TransactionResponse):
    """Respons POST /transactions/: transaksi + barang yang tercatat (harga dari server)."""
    items: List[TransactionItemResponse]
    queue: Optional[QueueTicket] = None
    receipt_code: str | None = Field(None, description="Kode di tautan struk digital.")
    printed_name: str | None = Field(None, description=PRINTED_NAME)


class TransactionHistoryItem(TransactionResponse):
    cashier_name: str | None = None
    branch_name: str | None = None
    refunded_amount: float = Field(0, description="Semua refund penjualan ini, di hari apa pun.")
    queue_code: str | None = Field(None, description="Nomor antrian, kalau ada pekerjaan yang ditunggu.")


class TransactionHistoryRow(TransactionHistoryItem):
    """Baris riwayat. Uangnya kosong selama lacinya belum dihitung; rinciannya tetap bisa dibuka (SPEC 4.3)."""

    subtotal_amount: float | None
    promo_amount: float | None
    discount_amount: float | None
    total_amount: float | None
    refunded_amount: float | None = None
    amounts_hidden: bool = False


class HistoryCounts(BaseModel):
    all: int
    cash: int
    qris: int
    discount: int
    refund: int = Field(description="Penjualan yang di-refund di hari (atau shift) itu.")


class HistorySummary(BaseModel):
    count: int
    branches: int
    revenue: float | None = Field(description="Penjualan dikurangi refund. Tiga ini kosong kalau `amounts_hidden`.")
    discount: float | None
    refund: float | None


class CashierChoice(BaseModel):
    id: UUID
    name: str


class BranchChoice(BaseModel):
    store_nbr: int
    name: str


HistoryTab = Literal["all", "cash", "qris", "discount", "refund"]


class TransactionHistoryResponse(BaseModel):
    """
    Satu halaman riwayat. `total` mengikuti semua filter; `counts` dan `summary` selalu untuk
    seluruh hari (atau shift) itu, supaya angkanya tidak berubah saat daftarnya disaring.
    """

    items: List[TransactionHistoryRow]
    amounts_hidden: bool = Field(description="Ada penjualan di laci sendiri yang belum dihitung.")
    total: int
    counts: HistoryCounts
    summary: HistorySummary
    cashiers: List[CashierChoice]
    branches: List[BranchChoice]


class TransactionDetailItem(TransactionItemResponse):
    id: UUID
    product_name: str
    sku: str
    is_service: bool
    refunded_quantity: int


# --- Refund (SPEC 4.4) ---


class RefundItemCreate(BaseModel):
    item_id: UUID = Field(..., description="`items[].id` dari rincian transaksi.")
    quantity: int = Field(..., gt=0, le=MAX_QUANTITY)
    damaged: bool = Field(False, description="Barang rusak tidak kembali ke stok.")


class RefundCreate(BaseModel):
    """Selain admin dan pemilik wajib membawa username dan PIN atasan. PIN dicek sekali dan tidak disimpan."""

    items: List[RefundItemCreate] = Field(..., min_length=1, max_length=MAX_LINES)
    reason: Literal["damaged", "wrong_item", "changed_mind", "other"]
    note: Optional[Annotated[str, StringConstraints(strip_whitespace=True, max_length=200)]] = Field(
        None, description="Wajib untuk alasan `other`."
    )
    total_amount: int = Field(..., ge=0, description="Total yang dilihat atasan; ditolak kalau hitungan server beda.")
    client_refund_id: Optional[str] = Field(
        None, max_length=64, description="Id dari browser, supaya kiriman ulang tidak tercatat dua kali."
    )
    username: Optional[str] = Field(None, max_length=150)
    pin: Optional[str] = Field(None, max_length=64)

    @model_validator(mode="after")
    def check_content(self):
        if len({item.item_id for item in self.items}) != len(self.items):
            raise ValueError("each item can appear only once")
        if self.reason == "other" and not self.note:
            raise ValueError("a note is required for this reason")
        return self


class RefundItemResponse(BaseModel):
    product_name: str
    sku: str
    quantity: int
    amount: float
    damaged: bool

    model_config = ConfigDict(from_attributes=True)


class RefundResponse(BaseModel):
    id: UUID
    date: date
    time: time
    total_amount: float
    payment_method: str
    reason: str
    note: str | None = None
    processed_by_name: str | None = None
    printed_name: str | None = Field(None, description=PRINTED_NAME)
    approved_by_name: str | None = None
    items: List[RefundItemResponse]

    model_config = ConfigDict(from_attributes=True)


class TransactionDetailResponse(TransactionHistoryItem):
    items: List[TransactionDetailItem]
    refunds: List[RefundResponse]
    refund_state: Literal["open", "expired", "done"]
    refund_until: DateValue
    queue: Optional[QueueTicket] = None
    receipt_code: str | None = Field(None, description="Kode struk digital; kosong untuk penjualan lama.")
    printed_name: str | None = Field(None, description=PRINTED_NAME)


class DiscountApprovalRequest(BaseModel):
    """Atasan menyetujui diskon di layar kasir. PIN dicek sekali dan tidak disimpan."""

    username: str = Field(..., min_length=1, max_length=150, description="Username atasan.")
    pin: str = Field(..., min_length=1, max_length=64, description="PIN persetujuan atasan, bukan PIN masuknya.")
    store_nbr: Optional[int] = Field(None, description="Cabang penjualan. Kosong = cabang pengguna yang login.")
    discount_pct: DiscountPct = Field(0, description="Persen diskon transaksi.")
    items: List[DiscountedItem] = Field(
        ..., min_length=1, max_length=MAX_LINES, description="Seluruh isi keranjang."
    )

    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "username": "pemilik",
                "pin": "<PIN atasan>",
                "store_nbr": 1,
                "discount_pct": 5,
                "items": [
                    {"product_id": "123e4567-e89b-12d3-a456-426614174000", "quantity": 2, "discount_pct": 10}
                ],
            }
        }
    )


class DiscountApprover(BaseModel):
    id: UUID
    name: str
    role: str


class DiscountApprovalResponse(BaseModel):
    """Kode persetujuan, beserta angka yang akan dicatat server kalau keranjangnya tidak berubah."""

    approval_code: str
    expires_at: datetime
    expires_in_seconds: int
    approved_by: DiscountApprover
    subtotal_amount: float
    promo_amount: float
    discount_pct: float
    discount_amount: float
    total_amount: float
    items: List[TransactionItemResponse]


class TransactionSummarySeriesItem(BaseModel):
    date: str
    revenue: float = 0
    transactions: int = 0


class TransactionPaymentMethodSummary(BaseModel):
    method: str
    count: int = 0
    total: float = 0


class TransactionSummaryResponse(BaseModel):
    total_revenue: float = 0
    total_transactions: int = 0
    total_items: int = 0
    payment_methods: list[TransactionPaymentMethodSummary] = Field(default_factory=list)
    payment_methods_hidden: bool = Field(False, description="Menunggu semua laci cabang ini dihitung (SPEC 4.3).")
    series: list[TransactionSummarySeriesItem] = Field(default_factory=list)


# --- Struk digital (SPEC 4.9) ---


class PublicReceiptLine(BaseModel):
    name: str
    quantity: int
    unit: str
    price: float
    amount: float = Field(description="Jumlah x harga, sebelum promo dan diskon.")
    discount_pct: float
    discount_amount: float


class PublicReceiptQueue(BaseModel):
    code: str
    due_at: UtcDatetime


class PublicReceipt(BaseModel):
    """Yang dibaca siapa pun yang punya tautannya. Jangan menambah nama atau nomor pembeli."""

    store_name: str
    thanks: str
    branch_name: str | None
    cashier_name: str | None = Field(description="Mengikuti pengaturan struk toko.")
    number: str
    date: DateValue
    time: TimeValue
    lines: List[PublicReceiptLine]
    promo_amount: float
    order_discount_pct: float
    order_discount_amount: float
    total_amount: float
    payment_method: str
    cash_received: float | None
    change_amount: float | None
    queue: PublicReceiptQueue | None
    valid_until: DateValue
