"""
Domain Finance — Cash Session & Petty Cash.
Shift kasir (SPEC 4.3): saldo awal, kas kecil, hitungan uang, dan selisihnya.
"""
from sqlalchemy import Column, Integer, String, Float, DateTime, ForeignKey
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import relationship

from core.base_model import AbstractBase, get_utc_now
from domains.branches.models import Branch
from domains.identity.models import User


class CashSession(AbstractBase):
    __tablename__ = "cash_sessions"
    
    cashier_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False, index=True)
    store_nbr = Column(
        Integer,
        ForeignKey("branches.store_nbr", name="fk_cash_sessions_store_nbr_branches"),
        nullable=False,
        index=True,
    )
    start_time = Column(DateTime(timezone=True), default=get_utc_now, nullable=False)
    end_time = Column(DateTime(timezone=True), nullable=True)
    opening_balance = Column(Float, nullable=False)

    # Hitungan terakhir. Tiga angka ini kosong lagi kalau ada uang masuk atau keluar setelah dihitung.
    expected_closing_balance = Column(Float, nullable=True)
    actual_closing_balance = Column(Float, nullable=True)
    difference = Column(Float, nullable=True)
    counted_at = Column(DateTime(timezone=True), nullable=True)
    # Hitung ulang setelah melihat selisih tetap terlihat oleh pemilik.
    count_attempts = Column(Integer, default=0, server_default="0", nullable=False)
    first_difference = Column(Float, nullable=True)  # yang terbesar dari semua hitungan buta
    last_blind_difference = Column(Float, nullable=True)
    # Kekurangan (≤ 0) dan kelebihan (≥ 0) terbesar dari semua hitungan buta. Terpisah, supaya yang satu tidak
    # bisa dipakai menutupi yang lain.
    blind_shortage = Column(Float, nullable=True)
    blind_overage = Column(Float, nullable=True)
    # Hitungan paling pertama di shift ini, supaya salah ketik bisa dibedakan dari uang kurang.
    first_counted_balance = Column(Float, nullable=True)
    first_counted_difference = Column(Float, nullable=True)
    difference_note = Column(String, nullable=True)

    status = Column(String, nullable=False, default="open")  # 'open', 'closed'
    checked_by = Column(
        UUID(as_uuid=True), ForeignKey("users.id", name="fk_cash_sessions_checked_by_users"), nullable=True
    )
    checked_at = Column(DateTime(timezone=True), nullable=True)

    cashier = relationship(User, foreign_keys=[cashier_id])
    checker = relationship(User, foreign_keys=[checked_by])
    branch = relationship(Branch, foreign_keys=[store_nbr])


class PettyCashTransaction(AbstractBase):
    __tablename__ = "petty_cash_transactions"
    
    cash_session_id = Column(UUID(as_uuid=True), ForeignKey("cash_sessions.id"), nullable=False, index=True)
    amount = Column(Float, nullable=False)
    description = Column(String, nullable=False)
    type = Column(String, nullable=False, default="expense")  # 'expense', 'income'
    # NULL untuk catatan sebelum kolom ini ada.
    recorded_by = Column(
        UUID(as_uuid=True), ForeignKey("users.id", name="fk_petty_cash_recorded_by_users"), nullable=True
    )

    cash_session = relationship(CashSession)
    recorder = relationship(User, foreign_keys=[recorded_by])
