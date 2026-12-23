"""Promo otomatis di kasir (SPEC 4.1): potongan per satuan, sasarannya, cabangnya, dan jadwalnya."""
from sqlalchemy import Column, DateTime, Float, ForeignKey, Integer, String, UniqueConstraint
from sqlalchemy.dialects.postgresql import UUID

from core.base_model import AbstractBase


class Promo(AbstractBase):
    """Berlaku dari `starts_at` sampai sebelum `ends_at`. Tanpa baris `promo_branches` berarti semua cabang."""

    __tablename__ = "promos"

    name = Column(String(120), nullable=False)
    kind = Column(String(10), nullable=False)  # "percent" atau "amount" (rupiah per satuan)
    value = Column(Float, nullable=False)
    target = Column(String(10), nullable=False)  # "product", "category", atau "service"
    starts_at = Column(DateTime(timezone=True), nullable=False, index=True)
    ends_at = Column(DateTime(timezone=True), nullable=False, index=True)
    created_by = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)


class PromoTarget(AbstractBase):
    """Satu barang atau layanan, atau satu kategori."""

    __tablename__ = "promo_targets"

    promo_id = Column(UUID(as_uuid=True), ForeignKey("promos.id"), nullable=False, index=True)
    product_id = Column(UUID(as_uuid=True), ForeignKey("products.id"), nullable=True)
    category = Column(String, nullable=True)


class PromoBranch(AbstractBase):
    __tablename__ = "promo_branches"
    __table_args__ = (UniqueConstraint("promo_id", "store_nbr", name="uq_promo_branches_branch"),)

    promo_id = Column(UUID(as_uuid=True), ForeignKey("promos.id"), nullable=False)
    store_nbr = Column(Integer, ForeignKey("branches.store_nbr"), nullable=False)
