"""Domain Branches - operational branch master data."""

from sqlalchemy import Boolean, Column, ForeignKey, Index, Integer, String, Text, Time, UniqueConstraint

from core.base_model import AbstractBase


class Branch(AbstractBase):
    """Operational branch managed by InsightSphere users.

    Master data cabang operasional. `store_nbr` adalah kunci bisnis cabang: stok,
    transaksi, dan sesi kas merujuk `branches.store_nbr` (lihat
    docs/superpowers/specs/2026-12-17-satu-identitas-cabang-design.md, Opsi A).
    `stores` tetap data Kaggle untuk ML; `ml_store_nbr` memetakan cabang ke toko
    Kaggle yang polanya dipakai untuk prediksi.
    """

    __tablename__ = "branches"

    store_nbr = Column(Integer, nullable=False, index=True)
    branch_code = Column(String(50), nullable=False, index=True)
    name = Column(String(150), nullable=False, index=True)
    address = Column(Text, nullable=False)
    phone = Column(String(50), nullable=True)
    email = Column(String(255), nullable=True)
    opening_time = Column(Time, nullable=True)
    closing_time = Column(Time, nullable=True)
    is_active = Column(Boolean, nullable=False, default=True, index=True)
    ml_store_nbr = Column(
        Integer,
        ForeignKey("stores.store_nbr", name="fk_branches_ml_store_nbr_stores", ondelete="SET NULL"),
        nullable=True,
    )

    __table_args__ = (
        UniqueConstraint("store_nbr", name="uq_branches_store_nbr"),
        UniqueConstraint("branch_code", name="uq_branches_branch_code"),
        Index("ix_branches_active_store", "is_active", "store_nbr"),
    )
