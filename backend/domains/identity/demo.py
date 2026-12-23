"""Akun demo (SPEC 4.14). Hanya ada di database yang ditandai demo (`store_settings.is_demo`)."""
from domains.identity.constants import ROLE_CASHIER, ROLE_INVENTORY_MANAGER, ROLE_OWNER

DEMO_ACCOUNTS = {
    ROLE_OWNER: "demo_pemilik",
    ROLE_CASHIER: "demo_kasir",
    ROLE_INVENTORY_MANAGER: "demo_stok",
}
# Bukan rahasia: akun ini memang terbuka untuk pengunjung. Dipakai untuk mencoba persetujuan atasan.
DEMO_PIN = "2468"
