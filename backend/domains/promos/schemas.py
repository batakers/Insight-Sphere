from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, Field, StringConstraints, model_validator

MAX_TARGETS = 200

Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]


class PromoUpsert(BaseModel):
    """Potongan rupiah berlaku per satuan. `store_nbrs` kosong berarti semua cabang."""

    name: Text
    kind: Literal["percent", "amount"]
    value: float = Field(..., gt=0, le=1_000_000_000, allow_inf_nan=False)
    target: Literal["product", "category", "service"]
    product_ids: list[UUID] = Field(default_factory=list, max_length=MAX_TARGETS)
    categories: list[Text] = Field(default_factory=list, max_length=MAX_TARGETS)
    store_nbrs: list[int] = Field(default_factory=list, max_length=MAX_TARGETS)
    starts_at: AwareDatetime
    ends_at: AwareDatetime

    @model_validator(mode="after")
    def check_content(self):
        if self.kind == "percent" and (self.value > 100 or round(self.value, 2) != self.value):
            raise ValueError("percent must be at most 100 with at most 2 decimals")
        if self.kind == "amount" and self.value != int(self.value):
            raise ValueError("amount must be whole rupiah")
        if self.ends_at <= self.starts_at:
            raise ValueError("ends_at must be after starts_at")
        self.product_ids = [] if self.target == "category" else list(dict.fromkeys(self.product_ids))
        self.categories = list(dict.fromkeys(self.categories)) if self.target == "category" else []
        self.store_nbrs = sorted(set(self.store_nbrs))
        if not self.product_ids and not self.categories:
            raise ValueError("choose at least one item, category, or service")
        return self


class PromoProduct(BaseModel):
    id: UUID
    name: str
    unit: str


class PromoResponse(BaseModel):
    id: UUID
    name: str
    kind: str
    value: float
    target: str
    products: list[PromoProduct] = Field(description="Di daftar hanya yang pertama; lihat `target_count`.")
    categories: list[str] = Field(description="Di daftar hanya yang pertama; lihat `target_count`.")
    target_count: int = Field(description="Jumlah semua barang, layanan, atau kategorinya.")
    store_nbrs: list[int] = Field(description="Kosong berarti semua cabang.")
    starts_at: datetime
    ends_at: datetime
    status: Literal["scheduled", "running", "finished"]
    sold_quantity: int = Field(description="Jumlah yang terjual dengan promo ini, sebelum refund.")
    promo_amount: float = Field(description="Semua potongan promo ini.")


class PromoListResponse(BaseModel):
    items: list[PromoResponse]
    month_amount: float = Field(description="Potongan semua promo sejak tanggal 1 bulan ini (WIB).")


class ActivePromoResponse(BaseModel):
    """Promo yang berjalan sekarang di satu cabang, secukupnya untuk menghitung harga di kasir."""

    id: UUID
    name: str
    kind: str
    value: float
    product_ids: list[UUID]
    categories: list[str]
