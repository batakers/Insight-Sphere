"""Domain Services: harga bertingkat dan cabang yang mematikan sebuah layanan (SPEC 4.8).

Layanannya sendiri adalah baris `products` dengan `is_service`, tanpa baris stok.
"""
from sqlalchemy import Column, Float, ForeignKey, Integer, UniqueConstraint
from sqlalchemy.dialects.postgresql import UUID

from core.base_model import AbstractBase


class ServicePriceTier(AbstractBase):
    """Harga per satuan mulai dari `min_quantity`. Di bawah tingkat pertama berlaku `products.base_price`."""

    __tablename__ = "service_price_tiers"

    product_id = Column(UUID(as_uuid=True), ForeignKey("products.id"), nullable=False)
    min_quantity = Column(Integer, nullable=False)
    price = Column(Float, nullable=False)

    __table_args__ = (UniqueConstraint("product_id", "min_quantity", name="uq_service_price_tiers_quantity"),)


class ServiceOffBranch(AbstractBase):
    """Layanan ini sedang tidak dijual di cabang itu. Tanpa baris berarti dijual."""

    __tablename__ = "service_off_branches"

    product_id = Column(UUID(as_uuid=True), ForeignKey("products.id"), nullable=False)
    store_nbr = Column(Integer, ForeignKey("branches.store_nbr"), nullable=False)

    __table_args__ = (UniqueConstraint("product_id", "store_nbr", name="uq_service_off_branches_branch"),)
