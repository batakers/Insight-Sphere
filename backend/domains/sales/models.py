"""
Domain Sales — Transaction, Transaction Items, dan persetujuan diskon.
Kernel POS: mencatat setiap keranjang belanja beserta detail item-nya.
"""
from typing import Optional

from sqlalchemy import Column, Computed, DateTime, Integer, String, Float, Date, Time, ForeignKey
from sqlalchemy.orm import relationship
from sqlalchemy.dialects.postgresql import JSONB, UUID
from core.base_model import AbstractBase
from domains.branches.models import Branch
from domains.identity.models import User
from domains.inventory.models import Product


def _name(user: Optional[User]) -> Optional[str]:
    return None if user is None else user.full_name or user.username


class Transaction(AbstractBase):
    __tablename__ = "transactions"
    
    branch_id = Column(UUID(as_uuid=True), nullable=True, index=True)  # stores.id (lama), dihapus di PR 2d
    store_nbr = Column(
        Integer,
        ForeignKey("branches.store_nbr", name="fk_transactions_store_nbr_branches"),
        nullable=False,
        index=True,
    )
    date = Column(Date, nullable=False, index=True)
    time = Column(Time, nullable=False)

    # Uang (SPEC 4.1). Subtotal sebelum diskon dihitung database, jadi selalu cocok dengan
    # total dan diskonnya, dan tidak bisa diisi dari kode.
    subtotal_amount = Column(Float, Computed("total_amount + discount_amount", persisted=True), nullable=False)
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
    
    # Tax details (Inclusive/Exclusive structure)
    tax_rate = Column(Float, default=0, nullable=False)
    tax_amount = Column(Float, default=0, nullable=False)
    
    items = relationship("TransactionItem", back_populates="transaction")
    discount_approver = relationship(User, foreign_keys=[discount_approved_by])
    cashier = relationship(User, foreign_keys=[cashier_id])
    branch = relationship(Branch)

    @property
    def discount_approved_by_name(self) -> Optional[str]:
        return _name(self.discount_approver)

    @property
    def cashier_name(self) -> Optional[str]:
        return _name(self.cashier)

    @property
    def branch_name(self) -> Optional[str]:
        return self.branch.name if self.branch else None


class TransactionItem(AbstractBase):
    """
    quantity x unit_price_at_time - discount_amount - transaction_discount_amount = subtotal.
    `subtotal` adalah uang yang dibayar untuk baris ini, jadi jumlah semua baris sama
    dengan `transactions.total_amount` (dipakai laporan terlaris, dan nanti refund).
    """
    __tablename__ = "transaction_items"
    
    transaction_id = Column(UUID(as_uuid=True), ForeignKey("transactions.id"), nullable=False, index=True)
    product_id = Column(UUID(as_uuid=True), ForeignKey("products.id"), nullable=False, index=True)
    quantity = Column(Integer, nullable=False)
    unit_price_at_time = Column(Float, nullable=False)
    discount_pct = Column(Float, default=0, server_default="0", nullable=False)  # persen diskon barang ini
    discount_amount = Column(Float, default=0, server_default="0", nullable=False)  # nilai diskon barang ini
    # Bagian baris ini dari diskon transaksi.
    transaction_discount_amount = Column(Float, default=0, server_default="0", nullable=False)
    subtotal = Column(Float, nullable=False)

    product = relationship(Product)

    @property
    def product_name(self) -> str:
        return self.product.name

    @property
    def sku(self) -> str:
        return self.product.sku

    transaction = relationship("Transaction", back_populates="items")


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
