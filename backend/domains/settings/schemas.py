from datetime import datetime
from typing import Annotated, Optional

from pydantic import BaseModel, ConfigDict, Field, StringConstraints


def _text(max_length: int):
    return Annotated[str, StringConstraints(strip_whitespace=True, max_length=max_length)]


class StoreSettingsUpdate(BaseModel):
    store_name: _text(80)
    receipt_name: _text(24) = Field(description="Kosong = memakai nama toko. 24 huruf muat satu baris di kertas 58 mm")
    receipt_thanks: _text(60) = Field(description="Kalimat penutup struk. Kosong = kalimat bawaan")
    receipt_show_cashier: bool
    receipt_auto_print: bool = Field(description="Buka jendela cetak setelah bayar")


class StoreSettingsResponse(BaseModel):
    store_name: str
    receipt_name: str
    receipt_thanks: str
    receipt_show_cashier: bool
    receipt_auto_print: bool
    updated_at: Optional[datetime] = Field(description="null sampai pernah disimpan")
    updated_by_name: Optional[str]

    model_config = ConfigDict(from_attributes=True)


class PublicSettingsResponse(BaseModel):
    """Yang boleh dilihat sebelum masuk."""

    store_name: str
    is_demo: bool = False
