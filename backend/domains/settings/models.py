"""Domain Settings: pengaturan toko yang berlaku untuk semua cabang (SPEC 4.15)."""
from uuid import UUID as PyUUID

from sqlalchemy import Boolean, Column, ForeignKey, String
from sqlalchemy.dialects.postgresql import UUID

from core.base_model import AbstractBase

# Hanya ada satu baris, dan id-nya selalu ini.
SETTINGS_ID = PyUUID(int=1)


class StoreSettings(AbstractBase):
    __tablename__ = "store_settings"

    store_name = Column(String, nullable=False, default="", server_default="")
    receipt_name = Column(String, nullable=False, default="", server_default="")      # kosong = store_name
    receipt_thanks = Column(String, nullable=False, default="", server_default="")    # kosong = kalimat bawaan
    receipt_show_cashier = Column(Boolean, nullable=False, default=True, server_default="true")
    receipt_auto_print = Column(Boolean, nullable=False, default=False, server_default="false")
    updated_by = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=True)
    # Database demo (SPEC 4.14). Tidak ada di API; hanya `scripts.demo_data --mark-demo` yang menyalakannya.
    is_demo = Column(Boolean, nullable=False, default=False, server_default="false")
