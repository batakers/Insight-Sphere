"""
Domain Sales — Transaction, Transaction Items, refund, dan persetujuan diskon.
Kernel POS: mencatat setiap keranjang belanja beserta detail item-nya.
"""
from datetime import date as DateValue, timedelta
from typing import Optional

from sqlalchemy import Boolean, Column, Computed, DateTime, Integer, String, Float, Date, Time, ForeignKey
from sqlalchemy.orm import relationship
from sqlalchemy.dialects.postgresql import JSONB, UUID
from core import clock
from core.base_model import AbstractBase
from domains.branches.models import Branch
from domains.identity.models import User
from domains.identity.names import printed_name, shown_name
from domains.inventory.models import Product
from domains.promos.models import Promo

REFUND_DAYS = 7  # SPEC 4.4



class Transaction(AbstractBase):
    __tablename__ = "transactions"
    
    store_nbr = Column(
        Integer,
        ForeignKey("branches.store_nbr", name="fk_transactions_store_nbr_branches"),
        nullable=False,
        index=True,
    )
    date = Column(Date, nullable=False, index=True)
    time = Column(Time, nullable=False)

    # Uang (SPEC 4.1). Subtotal sebelum promo dan diskon dihitung database, jadi selalu cocok
    # dengan total, promo, dan diskonnya, dan tidak bisa diisi dari kode.
    subtotal_amount = Column(
        Float, Computed("total_amount + discount_amount + promo_amount", persisted=True), nullable=False
    )
    promo_amount = Column(Float, default=0, server_default="0", nullable=False)  # semua potongan promo
    discount_pct = Column(Float, default=0, server_default="0", nullable=False)  # persen diskon transaksi
    discount_amount = Column(Float, default=0, server_default="0", nullable=False)  # semua diskon: barang + transaksi
    total_amount = Column(Float, nullable=False)  # yang dibayar; dipakai laporan omzet dan hitungan kas
    # Pemberi atau penyetuju diskon; NULL kalau tanpa diskon.
    discount_approved_by = Column(
        UUID(as_uuid=True),
        ForeignKey("users.id", name="fk_transactions_discount_approved_by_users"),
        nullable=True,
        index=True,
    )

    payment_method = Column(String, nullable=False)  # "CASH" atau "QRIS"; baris lama bisa berisi teks lain
    # Uang tunai dari pelanggan; NULL untuk QRIS dan penjualan yang uangnya tidak dicatat.
    # Kembaliannya dihitung database; minus berarti kurang bayar.
    cash_received = Column(Float, nullable=True)
    change_amount = Column(Float, Computed("cash_received - total_amount", persisted=True), nullable=True)
    cashier_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=True, index=True)
    cash_session_id = Column(UUID(as_uuid=True), ForeignKey("cash_sessions.id"), nullable=True, index=True)
    client_txn_id = Column(String(64), unique=True, nullable=True, index=True)
    # Kode acak di tautan struk digital (SPEC 4.9); NULL untuk penjualan sebelum kolom ini ada.
    receipt_code = Column(String(32), unique=True, nullable=True, index=True)
    
    # Tax details (Inclusive/Exclusive structure)
    tax_rate = Column(Float, default=0, nullable=False)
    tax_amount = Column(Float, default=0, nullable=False)
    
    items = relationship("TransactionItem", back_populates="transaction")
    discount_approver = relationship(User, foreign_keys=[discount_approved_by])
    cashier = relationship(User, foreign_keys=[cashier_id])
    branch = relationship(Branch)
    refunds = relationship("Refund", back_populates="transaction", order_by="Refund.created_at")

    @property
    def discount_approved_by_name(self) -> Optional[str]:
        return shown_name(self.discount_approver)

    @property
    def cashier_name(self) -> Optional[str]:
        return shown_name(self.cashier)

    @property
    def printed_name(self) -> Optional[str]:
        return printed_name(self.cashier)

    @property
    def branch_name(self) -> Optional[str]:
        return self.branch.name if self.branch else None

    @property
    def queue_code(self) -> Optional[str]:
        """Nomor antrian; `queue` ditambahkan `domains/queue/models.py`."""
        return self.queue.code if self.queue else None

    @property
    def refunded_amount(self) -> float:
        return sum(refund.total_amount for refund in self.refunds)

    @property
    def refund_until(self) -> DateValue:
        return self.date + timedelta(days=REFUND_DAYS)

    @property
    def refund_state(self) -> str:
        """'done': semua barang sudah kembali; 'expired': lewat batas waktu; selain itu 'open'."""
        if all(item.refunded_quantity >= item.quantity for item in self.items):
            return "done"
        return "expired" if clock.today_wib() > self.refund_until else "open"


class TransactionItem(AbstractBase):
    """
    quantity x unit_price_at_time - promo_amount - discount_amount - transaction_discount_amount = subtotal.
    `subtotal` adalah uang yang dibayar untuk baris ini, jadi jumlah semua baris sama
    dengan `transactions.total_amount` (dipakai laporan terlaris dan refund).
    """
    __tablename__ = "transaction_items"
    
    transaction_id = Column(UUID(as_uuid=True), ForeignKey("transactions.id"), nullable=False, index=True)
    product_id = Column(UUID(as_uuid=True), ForeignKey("products.id"), nullable=False, index=True)
    quantity = Column(Integer, nullable=False)
    unit_price_at_time = Column(Float, nullable=False)
    promo_id = Column(
        UUID(as_uuid=True), ForeignKey(Promo.id, name="fk_transaction_items_promo_id"), nullable=True, index=True
    )
    promo_amount = Column(Float, default=0, server_default="0", nullable=False)  # potongan promo seluruh baris
    discount_pct = Column(Float, default=0, server_default="0", nullable=False)  # persen diskon barang ini
    discount_amount = Column(Float, default=0, server_default="0", nullable=False)  # nilai diskon barang ini
    # Bagian baris ini dari diskon transaksi.
    transaction_discount_amount = Column(Float, default=0, server_default="0", nullable=False)
    subtotal = Column(Float, nullable=False)
    # Harga modal barang saat terjual; NULL = belum diisi saat itu, atau penjualan sebelum kolom ini ada.
    unit_cost_at_time = Column(Float, nullable=True)

    product = relationship(Product)
    refund_items = relationship("RefundItem", back_populates="transaction_item")

    @property
    def refunded_quantity(self) -> int:
        return sum(item.quantity for item in self.refund_items)

    @property
    def product_name(self) -> str:
        return self.product.name

    @property
    def sku(self) -> str:
        return self.product.sku

    @property
    def is_service(self) -> bool:
        return self.product.is_service

    transaction = relationship("Transaction", back_populates="items")


class Refund(AbstractBase):
    """Uang dan barang yang kembali dari satu penjualan (SPEC 4.4). Penjualan asalnya tidak diubah."""
    __tablename__ = "refunds"

    transaction_id = Column(
        UUID(as_uuid=True), ForeignKey("transactions.id", name="fk_refunds_transaction_id_transactions"),
        nullable=False, index=True,
    )
    store_nbr = Column(
        Integer, ForeignKey("branches.store_nbr", name="fk_refunds_store_nbr_branches"), nullable=False, index=True
    )
    date = Column(Date, nullable=False, index=True)  # WIB; omzet berkurang di hari ini
    time = Column(Time, nullable=False)
    total_amount = Column(Float, nullable=False)
    payment_method = Column(String, nullable=False)  # sama dengan penjualan asalnya
    reason = Column(String, nullable=False)  # 'damaged', 'wrong_item', 'changed_mind', 'other'
    note = Column(String, nullable=True)
    processed_by = Column(
        UUID(as_uuid=True), ForeignKey("users.id", name="fk_refunds_processed_by_users"), nullable=False, index=True
    )
    approved_by = Column(
        UUID(as_uuid=True), ForeignKey("users.id", name="fk_refunds_approved_by_users"), nullable=False
    )
    # Laci tempat uangnya diambil; NULL untuk QRIS.
    cash_session_id = Column(
        UUID(as_uuid=True), ForeignKey("cash_sessions.id", name="fk_refunds_cash_session_id_cash_sessions"),
        nullable=True, index=True,
    )
    client_refund_id = Column(String(64), unique=True, nullable=True, index=True)

    transaction = relationship("Transaction", back_populates="refunds")
    items = relationship("RefundItem", back_populates="refund")
    processor = relationship(User, foreign_keys=[processed_by])
    approver = relationship(User, foreign_keys=[approved_by])

    @property
    def processed_by_name(self) -> Optional[str]:
        return shown_name(self.processor)

    @property
    def approved_by_name(self) -> Optional[str]:
        return shown_name(self.approver)

    @property
    def printed_name(self) -> Optional[str]:
        return printed_name(self.processor)


class RefundItem(AbstractBase):
    __tablename__ = "refund_items"

    refund_id = Column(
        UUID(as_uuid=True), ForeignKey("refunds.id", name="fk_refund_items_refund_id_refunds"),
        nullable=False, index=True,
    )
    transaction_item_id = Column(
        UUID(as_uuid=True),
        ForeignKey("transaction_items.id", name="fk_refund_items_transaction_item_id_transaction_items"),
        nullable=False, index=True,
    )
    quantity = Column(Integer, nullable=False)
    amount = Column(Float, nullable=False)
    damaged = Column(Boolean, nullable=False, default=False)  # barang rusak tidak kembali ke stok

    refund = relationship("Refund", back_populates="items")
    transaction_item = relationship("TransactionItem", back_populates="refund_items")

    @property
    def product_name(self) -> str:
        return self.transaction_item.product_name

    @property
    def sku(self) -> str:
        return self.transaction_item.sku


class DiscountApproval(AbstractBase):
    """
    Persetujuan diskon dari atasan di layar kasir (SPEC 4.1): sekali pakai, 5 menit,
    hanya untuk kasir, cabang, dan isi keranjang itu. Kodenya disimpan sebagai SHA-256.
    """
    __tablename__ = "discount_approvals"

    code_hash = Column(String(64), nullable=False, unique=True, index=True)
    store_nbr = Column(
        Integer,
        ForeignKey("branches.store_nbr", name="fk_discount_approvals_store_nbr_branches"),
        nullable=False,
    )
    cashier_id = Column(
        UUID(as_uuid=True), ForeignKey("users.id", name="fk_discount_approvals_cashier_id_users"),
        nullable=False, index=True,
    )
    approved_by = Column(
        UUID(as_uuid=True), ForeignKey("users.id", name="fk_discount_approvals_approved_by_users"),
        nullable=False, index=True,
    )
    cart = Column(JSONB, nullable=False)  # barang, jumlah, dan persen diskon yang disetujui
    total_amount = Column(Float, nullable=False)  # total setelah diskon yang dilihat atasan
    expires_at = Column(DateTime(timezone=True), nullable=False)
    used_at = Column(DateTime(timezone=True), nullable=True)
    transaction_id = Column(
        UUID(as_uuid=True), ForeignKey("transactions.id", name="fk_discount_approvals_transaction_id_transactions"),
        nullable=True, index=True,
    )
