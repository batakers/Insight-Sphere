"""Antrian pekerjaan yang ditunggu (SPEC 4.8): satu penjualan satu nomor, dengan jejak setiap perubahannya."""
from sqlalchemy import Column, Date, DateTime, ForeignKey, Integer, String, UniqueConstraint
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import backref, object_session, relationship

from core.base_model import AbstractBase
from domains.branches.models import Branch
from domains.identity.models import User
from domains.identity.names import shown_name, viewer_is_demo
from domains.sales.models import Transaction, TransactionItem

WAITING, WORKING, READY, TAKEN, CANCELLED = "waiting", "working", "ready", "taken", "cancelled"
STEPS = (WAITING, WORKING, READY, TAKEN)
OPEN = (WAITING, WORKING, READY)

# Pesan WhatsApp: saat pesanan dibuat dan saat selesai (jenis `READY`).
CREATED = "created"
PENDING, SENT, FAILED, NOTED, MANUAL = "pending", "sent", "failed", "noted", "manual"


class QueueOrder(AbstractBase):
    __tablename__ = "queue_orders"
    __table_args__ = (UniqueConstraint("store_nbr", "day", "number", name="uq_queue_orders_number"),)

    transaction_id = Column(UUID(as_uuid=True), ForeignKey("transactions.id"), nullable=False, unique=True)
    store_nbr = Column(Integer, ForeignKey("branches.store_nbr"), nullable=False)
    day = Column(Date, nullable=False)  # hari masuk (WIB); nomornya mulai lagi setiap hari
    number = Column(Integer, nullable=False)
    status = Column(String(10), nullable=False, index=True)
    customer_name = Column(String(100), nullable=False)
    customer_phone = Column(String(20), nullable=True)  # "62812..."; kosong kalau tidak diberikan
    due_at = Column(DateTime(timezone=True), nullable=False)

    transaction = relationship(Transaction, backref=backref("queue", uselist=False))
    branch = relationship(Branch)
    jobs = relationship("QueueJob", back_populates="order")
    events = relationship("QueueEvent", order_by="QueueEvent.at", back_populates="order")
    messages = relationship("QueueMessage", order_by="QueueMessage.created_at", back_populates="order")

    @property
    def code(self) -> str:
        return f"A-{self.number:03d}"

    @property
    def branch_name(self) -> str:
        return self.branch.name

    @property
    def shown_phone(self) -> str | None:
        """Nomor yang diketik admin di database demo tidak dikirim ke pengunjung (SPEC 4.14)."""
        return None if viewer_is_demo(object_session(self)) else self.customer_phone

    @property
    def total_amount(self) -> float:
        return self.transaction.total_amount

    @property
    def payment_method(self) -> str:
        return self.transaction.payment_method


class QueueJob(AbstractBase):
    """Baris penjualan yang harus dikerjakan. Yang sudah di-refund tidak dikerjakan lagi."""

    __tablename__ = "queue_jobs"

    order_id = Column(UUID(as_uuid=True), ForeignKey("queue_orders.id"), nullable=False, index=True)
    transaction_item_id = Column(UUID(as_uuid=True), ForeignKey("transaction_items.id"), nullable=False, unique=True)

    order = relationship(QueueOrder, back_populates="jobs")
    item = relationship(TransactionItem)

    @property
    def quantity(self) -> int:
        return self.item.quantity - self.item.refunded_quantity

    @property
    def name(self) -> str:
        return self.item.product.name

    @property
    def unit(self) -> str:
        return self.item.product.unit


class QueueEvent(AbstractBase):
    __tablename__ = "queue_events"

    order_id = Column(UUID(as_uuid=True), ForeignKey("queue_orders.id"), nullable=False, index=True)
    status = Column(String(10), nullable=False)
    at = Column(DateTime(timezone=True), nullable=False)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=True)

    order = relationship(QueueOrder, back_populates="events")
    user = relationship(User)

    @property
    def by(self) -> str | None:
        return shown_name(self.user)


class QueueMessage(AbstractBase):
    """Satu pesan WhatsApp per jenis. Nomor HP dan isinya tidak disimpan di sini (SPEC 4.8)."""

    __tablename__ = "queue_messages"
    __table_args__ = (UniqueConstraint("order_id", "kind", name="uq_queue_messages_kind"),)

    order_id = Column(UUID(as_uuid=True), ForeignKey("queue_orders.id"), nullable=False)
    kind = Column(String(10), nullable=False)  # CREATED atau READY
    status = Column(String(10), nullable=False, index=True)
    reason = Column(String(200), nullable=True)  # alasan gagal dari Fonnte
    at = Column(DateTime(timezone=True), nullable=False)  # dicatat, lalu waktu status terakhirnya
    # Saat diserahkan ke Fonnte, berhasil atau tidak. Tidak pernah dikosongkan: batas harian memakainya.
    sent_at = Column(DateTime(timezone=True), nullable=True, index=True)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=True)  # yang mengirim manual

    order = relationship(QueueOrder, back_populates="messages")
