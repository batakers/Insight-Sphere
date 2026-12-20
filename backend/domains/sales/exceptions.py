"""
Sales Domain Exceptions — error checkout dengan kode stabil untuk UI.

Turunan ValueError supaya penangan lama yang menangkap ValueError tetap jalan.
`code` dipakai frontend untuk memilih pesan; `message` untuk log dan klien API.
"""
from typing import Any, Optional


class CheckoutError(ValueError):
    status_code = 400
    code = "CHECKOUT_INVALID"

    def __init__(self, message: str, *, product_id: Optional[str] = None, **extra: Any) -> None:
        super().__init__(message)
        self.message = message
        self.product_id = product_id
        self.extra = extra

    def to_detail(self) -> dict:
        detail = {"code": self.code, "message": self.message}
        if self.product_id is not None:
            detail["product_id"] = self.product_id
        detail.update(self.extra)
        return detail


class ProductUnavailableError(CheckoutError):
    """Produk tidak ada, sudah dihapus, atau tidak aktif."""

    code = "PRODUK_TIDAK_TERSEDIA"


class BranchInactiveError(CheckoutError):
    """Cabang sudah dinonaktifkan, jadi tidak boleh berjualan."""

    code = "CABANG_TIDAK_AKTIF"


class InsufficientStockError(CheckoutError):
    """Jumlah yang dibeli melebihi stok toko."""

    status_code = 409
    code = "STOK_TIDAK_CUKUP"


class StockVersionConflictError(CheckoutError):
    """Versi stok di keranjang sudah usang karena transaksi lain (optimistic locking)."""

    status_code = 409
    code = "STOK_CONFLICT"


class StoreAccessDeniedError(CheckoutError):
    """Pengguna toko (bukan admin/owner) mencatat transaksi untuk toko lain."""

    status_code = 403
    code = "AKSES_TOKO_DITOLAK"


class BranchMismatchError(CheckoutError):
    """`branch_id` kiriman client bukan cabang milik `store_nbr` transaksi."""

    code = "CABANG_TIDAK_SESUAI"


class ClientTxnIdReusedError(CheckoutError):
    """
    `client_txn_id` sudah tercatat untuk penjualan lain (barang, jumlah, cabang,
    atau metode bayar berbeda). Penjualan baru tidak dicatat; detail berisi id
    dan total transaksi yang tersimpan kalau transaksinya di cabang yang sama.
    """

    status_code = 409
    code = "TRANSAKSI_SUDAH_TERCATAT"
