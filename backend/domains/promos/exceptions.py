from domains.inventory.exceptions import InventoryError


class PromoNotFoundError(InventoryError):
    status_code = 404
    code = "PROMO_TIDAK_ADA"


class PromoFinishedError(InventoryError):
    """Promo yang sudah selesai tidak diubah lagi, supaya catatannya tetap benar."""

    status_code = 409
    code = "PROMO_SUDAH_SELESAI"


class PromoLimitError(InventoryError):
    """Promo yang berjalan dan terjadwal sudah terlalu banyak; hentikan salah satunya dulu."""

    status_code = 409
    code = "PROMO_TERLALU_BANYAK"


class PromoDailyLimitError(InventoryError):
    """Promo baru hari ini sudah terlalu banyak."""

    status_code = 409
    code = "PROMO_HARI_INI_PENUH"


class PromoPastError(InventoryError):
    """Jam selesainya sudah lewat."""

    code = "PROMO_SUDAH_LEWAT"


class PromoTargetError(InventoryError):
    """Barang, layanan, atau kategorinya tidak ada."""

    code = "PROMO_BARANG_TIDAK_ADA"


class PromoBranchError(InventoryError):
    code = "CABANG_TIDAK_ADA"
