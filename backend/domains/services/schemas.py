from typing import Annotated, Optional
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

MAX_WORK_MINUTES = 14 * 24 * 60


def _text(max_length: int):
    return Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=max_length)]


class PriceTier(BaseModel):
    min_quantity: int = Field(ge=2, le=1_000_000, description="Harga ini berlaku mulai jumlah ini, untuk semuanya")
    price: float = Field(gt=0, le=1_000_000_000)

    model_config = ConfigDict(from_attributes=True)


class ServiceUpdate(BaseModel):
    name: _text(200)
    category: _text(100) = Field(description="Contoh: Fotokopi, Print, Jilid, Cetak foto")
    unit: _text(20) = Field(description="Contoh: lembar, buku, foto, set")
    price: float = Field(gt=0, le=1_000_000_000)
    cost_price: float = Field(default=0, ge=0, le=1_000_000_000, description="Harga modal; 0 berarti belum diisi")
    needs_waiting: bool = Field(description="Bawaan: pekerjaan ini masuk antrian")
    work_minutes: Optional[int] = Field(default=None, ge=1, le=MAX_WORK_MINUTES, description="Lama kerja bawaan")
    tiers: list[PriceTier] = Field(default_factory=list, max_length=10)

    @model_validator(mode="after")
    def check_prices(self):
        self.tiers.sort(key=lambda tier: tier.min_quantity)
        steps = [(1, self.price), *((tier.min_quantity, tier.price) for tier in self.tiers)]
        for (quantity, price), (next_quantity, next_price) in zip(steps, steps[1:]):
            if next_quantity == quantity:
                raise ValueError("each quantity may have one price")
            if next_price >= price:
                raise ValueError("a larger quantity must have a lower price")
        if self.needs_waiting and self.work_minutes is None:
            raise ValueError("work_minutes is required when the customer waits")
        return self


class ServiceCreate(ServiceUpdate):
    sku: _text(50)


class ServiceResponse(BaseModel):
    id: UUID
    sku: str
    name: str
    category: str
    unit: str
    price: float
    cost_price: Optional[float] = Field(description="null untuk kasir, dan kalau belum diisi")
    needs_waiting: bool
    work_minutes: Optional[int]
    tiers: list[PriceTier]
    off_branches: list[int] = Field(description="Cabang yang mematikannya; peran cabang hanya melihat cabangnya")


class ServiceSwitch(BaseModel):
    enabled: bool
