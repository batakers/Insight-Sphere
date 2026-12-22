"""Error pergerakan stok dengan kode stabil untuk UI (`detail.code`)."""
from typing import Any


class StockMovementError(ValueError):
    status_code = 400
    code = "PERGERAKAN_TIDAK_VALID"

    def __init__(self, message: str, **extra: Any) -> None:
        super().__init__(message)
        self.message = message
        self.extra = extra

    def to_detail(self) -> dict:
        return {"code": self.code, "message": self.message, **self.extra}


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
