import re
from datetime import datetime, timezone
from typing import Annotated, Literal, Optional
from uuid import UUID

from pydantic import AfterValidator, AwareDatetime, BaseModel, ConfigDict, Field, StringConstraints

Status = Literal["waiting", "working", "ready", "taken", "cancelled"]


def _with_zone(value: datetime) -> datetime:
    """SQLite mengembalikan waktu tanpa zona; yang tersimpan selalu UTC."""
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value


UtcDatetime = Annotated[datetime, AfterValidator(_with_zone)]


def normalize_phone(value: Optional[str]) -> Optional[str]:
    """Nomor HP Indonesia menjadi "62812..."; teks kosong berarti tanpa nomor."""
    if value is None or not value.strip():
        return None
    digits = re.sub(r"[\s().+-]", "", value)
    if digits.startswith("0"):
        digits = "62" + digits[1:]
    if not re.fullmatch(r"628\d{7,11}", digits):
        raise ValueError("phone must be an Indonesian mobile number")
    return digits


def _one_line(value: str) -> str:
    return " ".join(re.sub(r"[\x00-\x1f\x7f]", " ", value).split())


class QueueRequest(BaseModel):
    """Untuk pesanan yang ditunggu. Tanpa `due_at`, janji selesainya dihitung dari lama kerja layanannya."""

    customer_name: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100), AfterValidator(_one_line)
    ]
    customer_phone: Annotated[Optional[str], AfterValidator(normalize_phone)] = Field(default=None, max_length=30)
    due_at: Optional[AwareDatetime] = None


class QueueEventResponse(BaseModel):
    status: Status
    at: UtcDatetime
    by: Optional[str]

    model_config = ConfigDict(from_attributes=True)


class QueueMessageResponse(BaseModel):
    kind: Literal["created", "ready"]
    status: Literal["pending", "sent", "failed", "noted", "manual"] = Field(
        description="`noted`: token Fonnte belum diisi atau batas hariannya tercapai, jadi belum dikirim."
    )
    at: UtcDatetime

    model_config = ConfigDict(from_attributes=True)


class ManualMessage(BaseModel):
    kind: Literal["created", "ready"]
    text: str


class WhatsappState(BaseModel):
    enabled: bool = Field(description="Pesan dikirim otomatis. Token Fonnte-nya sendiri tidak pernah dikirim.")
    demo: bool = Field(description="Database demo: pesan tidak pernah dikirim otomatis, walau tokennya sudah diisi.")
    sent: int = Field(description="Pesan otomatis yang terkirim dalam 7 hari terakhir.")
    failed: int
    last_failure: Optional[str]
    examples: list[str]


class QueueTicket(BaseModel):
    id: UUID
    transaction_id: UUID
    code: str = Field(description='Nomor yang disebut ke pelanggan, misalnya "A-001".')
    status: Status
    customer_name: str
    customer_phone: Optional[str] = Field(validation_alias="shown_phone")
    due_at: UtcDatetime
    events: list[QueueEventResponse]
    messages: list[QueueMessageResponse]

    model_config = ConfigDict(from_attributes=True, populate_by_name=True)


class QueueJobResponse(BaseModel):
    name: str
    quantity: int = Field(description="Sudah dikurangi yang di-refund.")
    unit: str

    model_config = ConfigDict(from_attributes=True)


class QueueOrderResponse(QueueTicket):
    day: str
    store_nbr: int
    branch_name: str
    jobs: list[QueueJobResponse]
    transaction_id: Optional[UUID] = Field(None, description="Tiga ini kosong untuk pesanan yang dilayani orang lain.")
    total_amount: Optional[float] = None
    payment_method: Optional[str] = None
    manual_message: Optional[ManualMessage] = Field(description="Teks untuk tombol Kabari; kosong tanpa nomor HP.")


class QueueBoardResponse(BaseModel):
    items: list[QueueOrderResponse] = Field(
        description="Yang masih terbuka dari hari apa pun, dan yang diambil hari ini."
    )
    hidden_count: int = Field(description="Pesanan yang tidak ikut, karena tiap status paling banyak 200.")
    today_count: int = Field(description="Nomor yang keluar hari ini, tanpa yang batal.")
    average_minutes: Optional[int] = Field(description="Rata-rata dari masuk sampai selesai, untuk antrian hari ini.")


class QueueMove(BaseModel):
    current: Status = Field(description="Status yang dilihat di layar; kalau sudah berbeda dijawab 409.")
    status: Status
