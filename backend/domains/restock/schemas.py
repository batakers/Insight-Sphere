from datetime import date
from typing import Literal, Optional
from uuid import UUID

from pydantic import BaseModel, Field


class RestockItem(BaseModel):
    """Satu barang di satu cabang yang perlu dibeli."""

    product_id: UUID
    sku: str
    name: str
    category: str
    unit: str
    supplier: Optional[str] = None
    store_nbr: int
    branch_name: str
    state: Literal["out", "critical", "reorder"]
    current_stock: int
    min_stock: int
    pack_size: Optional[int] = Field(None, description="Isi per dus; null = dibeli satuan")
    weeks: list[int] = Field(description="Terjual per minggu setelah refund, dari yang paling lama")
    weekly_average: float
    two_weeks: int = Field(description="Penjualan 2 minggu, dibulatkan ke atas")
    needed: int = Field(description="two_weeks + min_stock - current_stock")
    quantity: int = Field(description="Saran beli: needed dibulatkan ke atas per dus")
    days_left: Optional[int] = Field(None, description="Perkiraan hari sampai habis; null = tidak terjual")
    cost_price: Optional[float] = Field(None, description="Harga modal; null = belum diisi")
    cost: Optional[float] = None


class RestockResponse(BaseModel):
    date_from: date
    date_to: date
    items: list[RestockItem] = Field(description="Yang paling cepat habis lebih dulu")
