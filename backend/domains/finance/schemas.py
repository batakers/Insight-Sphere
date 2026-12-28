"""
Finance Domain Schemas — Kontrak validasi data shift dan kas.
"""
from datetime import datetime
from typing import Annotated, Literal, Optional
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

# Uang selalu rupiah bulat; di atas batas ini pasti salah ketik.
MAX_RUPIAH = 1_000_000_000
Rupiah = Annotated[int, Field(ge=0, le=MAX_RUPIAH)]
ShortText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]


class CashSessionCreate(BaseModel):
    cashier_id: UUID | None = Field(
        None, description="Diabaikan: kasir selalu user yang login (dari JWT)."
    )
    store_nbr: int | None = Field(
        None,
        description="Cabang shift. Kasir/inventory manager: tokonya sendiri (boleh kosong); admin/owner wajib.",
    )
    opening_balance: Rupiah


class CashSessionCount(BaseModel):
    actual_closing_balance: Rupiah = Field(..., description="Uang fisik di laci, dihitung tanpa melihat saldo.")


class CashSessionClose(BaseModel):
    note: Optional[Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)]] = Field(
        None, description="Wajib kalau hitungannya selisih."
    )


class CashSessionResponse(BaseModel):
    """
    Satu shift. Rincian uang dan saldo seharusnya bernilai null selama shift masih buka dan
    belum dihitung, kecuali untuk admin dan pemilik (hitung buta, SPEC 4.3).
    """

    id: UUID
    cashier_id: UUID
    cashier_name: str | None = None
    store_nbr: int
    branch_name: str | None = None
    start_time: datetime
    end_time: datetime | None = None
    opening_balance: float
    cash_sales: float | None = None
    petty_income: float | None = None
    petty_expense: float | None = None
    cash_refunds: float | None = None
    qris_sales: float | None = Field(None, description="Tidak masuk laci, jadi tidak ikut hitungan.")
    expected_closing_balance: float | None = None
    actual_closing_balance: float | None = None
    difference: float | None = None
    counted_at: datetime | None = None
    count_attempts: int = 0
    first_difference: float | None = Field(None, description="Selisih terbesar sebelum saldonya terlihat.")
    last_blind_difference: float | None = Field(None, description="Selisih terakhir sebelum saldonya terlihat.")
    first_counted_balance: float | None = Field(None, description="Uang fisik di hitungan pertama shift ini.")
    first_counted_difference: float | None = Field(None, description="Selisih di hitungan pertama shift ini.")
    difference_to_explain: float | None = Field(
        None, description="Yang wajib bercatatan: kekurangan terbesar, atau kelebihan terbesar kalau tidak ada."
    )
    earlier_differences: list[float] = Field(
        default_factory=list,
        description="Kekurangan dan kelebihan terbesar sebelum saldonya terlihat, yang tidak ada di hitungan terakhir.",
    )
    difference_note: str | None = None
    status: str
    checked_by_name: str | None = None
    checked_at: datetime | None = None


class CashSessionListResponse(BaseModel):
    items: list[CashSessionResponse]
    total: int


class PettyCashCreate(BaseModel):
    cash_session_id: UUID
    amount: Annotated[int, Field(gt=0, le=MAX_RUPIAH)]
    description: ShortText
    type: Literal["expense", "income"] = "expense"
    client_id: UUID | None = Field(
        None, description="Id dari browser, supaya kiriman ulang tidak tercatat dua kali."
    )


class PettyCashResponse(BaseModel):
    id: UUID
    cash_session_id: UUID
    amount: float
    description: str
    type: str
    created_at: datetime
    recorded_by_name: str | None = None
    store_nbr: int
    branch_name: str | None = None

    model_config = ConfigDict(from_attributes=True)


class PettyCashListResponse(BaseModel):
    items: list[PettyCashResponse]
    total: int
