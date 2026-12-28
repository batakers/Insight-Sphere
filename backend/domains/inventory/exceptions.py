"""Error barang dan pergerakan stok dengan kode stabil untuk UI (`detail.code`)."""
from typing import Any


class InventoryError(ValueError):
    status_code = 400
    code = "STOK_TIDAK_VALID"

    def __init__(self, message: str, **extra: Any) -> None:
        super().__init__(message)
        self.message = message
        self.extra = extra

    def to_detail(self) -> dict:
        return {"code": self.code, "message": self.message, **self.extra}


class StockMovementError(InventoryError):
    code = "PERGERAKAN_TIDAK_VALID"


class ProductError(InventoryError):
    code = "BARANG_TIDAK_VALID"


class ProductNotFoundError(ProductError):
    """Barang tidak ada, nonaktif, atau sudah dihapus."""

    status_code = 404
    code = "BARANG_TIDAK_DITEMUKAN"


class TooManyProductsError(ProductError):
    """Barang aktif sudah mencapai batasnya; hapus yang tidak dijual lagi dulu."""

    status_code = 409
    code = "BARANG_TERLALU_BANYAK"


class CountLimitError(InventoryError):
    """Hasil hitung akun ini hari ini sudah mencapai batasnya. Catatannya tidak pernah dihapus."""

    status_code = 409
    code = "OPNAME_HARI_INI_PENUH"


class SkuTakenError(ProductError):
    """SKU dipakai barang lain, termasuk barang yang sudah dihapus."""

    status_code = 409
    code = "SKU_SUDAH_DIPAKAI"


class BarcodeTakenError(ProductError):
    """Barcode dipakai barang lain yang tidak dihapus."""

    status_code = 409
    code = "BARCODE_SUDAH_DIPAKAI"


class BranchNotFoundError(ProductError):
    """Stok awal diisi untuk cabang yang tidak ada atau tidak aktif."""

    status_code = 404
    code = "CABANG_TIDAK_DITEMUKAN"


class StockExistsError(ProductError):
    """Barang sudah punya stok di cabang itu; jumlahnya hanya berubah lewat pergerakan stok."""

    status_code = 409
    code = "STOK_SUDAH_ADA"


class ImportFileError(InventoryError):
    """Berkas impor tidak bisa dipakai sama sekali, jadi tidak ada baris yang diperiksa."""

    def __init__(self, code: str, message: str, **extra: Any) -> None:
        super().__init__(message, **extra)
        self.code = code


class ImportPausedError(InventoryError):
    """Berkas terakhir akun ini terlalu lama dibaca; berkas ini belum diperiksa sama sekali."""

    status_code = 429
    code = "IMPOR_DIJEDA"


class ImportChangedError(InventoryError):
    """Data barang berubah di antara pemeriksaan dan penyimpanan; tidak ada yang tersimpan."""

    status_code = 409
    code = "BARANG_BERUBAH"


class ImportJobNotFoundError(InventoryError):
    status_code = 404
    code = "IMPOR_TIDAK_DITEMUKAN"


class StockNotFoundError(StockMovementError):
    """Barang tidak punya baris stok di cabang itu, atau barang/cabangnya tidak aktif."""

    status_code = 404
    code = "STOK_TIDAK_DITEMUKAN"


class NotEnoughStockError(StockMovementError):
    """Jumlah yang keluar melebihi stok; stok tidak pernah dibuat minus."""

    status_code = 409
    code = "STOK_TIDAK_CUKUP"


class MovementIdReusedError(StockMovementError):
    """`client_id` sudah dipakai catatan lain, jadi kiriman ini tidak dicatat."""

    status_code = 409
    code = "CATATAN_SUDAH_DIPAKAI"
